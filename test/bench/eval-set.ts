// 연습 평가 벤치 공용: 11_plan 4.1 코드 세트(합성, 시드 고정) 생성기와 환경별 보정.
// 세트: 30코드 × [정상, 1줄 뮤트×4, 2줄 뮤트×2, 혼동 코드×2] × 다운/업 × 시드 10.
// 시드 0~4 = 학습용(임계값·특징 선택), 5~9 = 평가용(보고). 시드마다 '기기·방' 환경이 다르다.
import { execSync } from 'node:child_process';
import { detectOnsets } from '../../src/dsp/eval/onset.ts';
import { bestShape } from '../../src/music/shapes.ts';
import { measureNoiseFloor, measureStringPlucks, buildCalibration, nominalOpenHz } from '../../src/dsp/eval/calibration.ts';
import { templateChroma, DEFAULT_CHROMA } from '../../src/dsp/eval/chroma.ts';
import { cosine, alternativesFor, type ChordCandidate } from '../../src/dsp/eval/chordmatch.ts';
import { defaultCalibration } from '../../src/dsp/eval/calibration.ts';
import type { EvalCalibration } from '../../src/dsp/eval/types.ts';
import { karplusStrong, addNoise, mulberry32 } from '../gen/index.ts';
import { strumNotes, renderNotes, augment, matchedNoise, uniform, type MuteKind, type Tuning } from '../gen/strum.ts';

export const CHORDS30 = [
  'C', 'Cm', 'C7', 'Cmaj7', 'D', 'Dm', 'D7', 'Dm7', 'E', 'Em', 'E7', 'Em7', 'F', 'Fm', 'F7', 'Fmaj7',
  'G', 'Gm', 'G7', 'Gmaj7', 'A', 'Am', 'A7', 'Am7', 'Bb', 'Bm', 'B7', 'Gsus4', 'Dsus2', 'Asus4',
];
export const SEEDS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
export const isTrain = (seed: number) => seed < 5;
export const LEAD = 0.3;
export const CLIP = 0.9;

export interface Env {
  seed: number; sr: number; tuning: Tuning; mic: boolean; rt60: number | null; noiseKind: 'white' | 'pink';
}
export function envFor(seed: number): Env {
  const r = mulberry32(1000 + seed);
  const rtPick = r();
  return {
    seed,
    sr: seed % 2 ? 44100 : 48000,
    tuning: seed === 3 || seed === 8 ? 'lowG' : 'standard',
    mic: r() < 0.6,
    rt60: rtPick < 0.34 ? null : rtPick < 0.67 ? 0.3 : 0.6,
    noiseKind: r() < 0.5 ? 'white' : 'pink',
  };
}

export function shapeOf(name: string): number[] {
  const s = bestShape(name);
  if (!s) throw new Error(`운지 없음: ${name}`);
  return [...s.frets];
}

/** 환경별 보정: 개방현 4줄 × 2회(명목 음높이, 같은 방·마이크, SNR 30dB) → 줄별 f0·배음·레벨 */
const calCache = new Map<string, EvalCalibration>();
/**
 * 환경별 보정 1회(실제 앱과 같음): 개방현 4줄 × 2회 + '조용히 2초' 잡음 바닥.
 * 보정 때 방 잡음 레벨 = 그 환경 기준 스트로크(C 다운) 전력 − 25dB로 고정. 연주 표본의 SNR(30/20dB)은 표본마다 달라
 * 보정 잡음 바닥과 실제 잡음이 최대 ±5dB 어긋난다(앱에서 보정 뒤 방 잡음이 바뀐 상황).
 */
export function stringsCalibration(env: Env): EvalCalibration {
  const key = `${env.seed}|${env.tuning}`;
  const c = calCache.get(key);
  if (c) return c;
  const sr = env.sr;
  const strings = nominalOpenHz(env.tuning).map((f0, s) => {
    const r = mulberry32(5000 + env.seed * 10 + s);
    const lead = Math.round(0.4 * sr);
    const a = karplusStrong({ f0, sampleRate: sr, duration: 1.3, seed: 7000 + env.seed * 10 + s, decay: uniform(r, 0.996, 0.999), pickPos: uniform(r, 0.1, 0.3) });
    const b = karplusStrong({ f0, sampleRate: sr, duration: 1.3, seed: 8000 + env.seed * 10 + s, decay: uniform(r, 0.996, 0.999), pickPos: uniform(r, 0.1, 0.3) });
    const x = new Float32Array(lead + a.length + Math.round(0.3 * sr) + b.length);
    x.set(a, lead);
    x.set(b, lead + a.length + Math.round(0.3 * sr));
    const y = augment(x, sr, { snrDb: 30, noiseKind: env.noiseKind, rt60: env.rt60, mic: env.mic, seed: 9000 + env.seed * 10 + s }, [lead, lead + a.length]);
    return measureStringPlucks(y, sr, f0).string;
  });
  // 기준 스트로크로 잡음 레벨을 정하고 그 잡음 2초로 잡음 바닥을 한 번 잰다
  const refNotes = strumNotes({ frets: shapeOf('C'), tuning: env.tuning, direction: 'down', gapMs: 15, velocityDb: -3 }, 0.3, 4242 + env.seed);
  const refClean = renderNotes(refNotes, sr, 0.9, 4243 + env.seed);
  const aug = { snrDb: 25, noiseKind: env.noiseKind, rt60: env.rt60, mic: env.mic, seed: 4244 + env.seed };
  const refPre = augment(refClean, sr, { ...aug, snrDb: null });
  const noise = measureNoiseFloor(matchedNoise(refPre, sr, aug, [Math.round(0.3 * sr), refPre.length], 2.0), sr);
  const cal = buildCalibration({
    sampleRate: sr, tuning: env.tuning, noise, strings, latency: { latencyMs: 0, method: 'none' },
  });
  calCache.set(key, cal);
  return cal;
}

export type Kind = 'normal' | 'mute1' | 'mute2' | 'confusion';
export interface Sample {
  id: string;
  seed: number;
  expected: string;
  played: string;
  kind: Kind;
  dir: 'down' | 'up';
  /** 정답: 줄별 뮤트 여부(운지상 울려야 하는 줄 기준) */
  muted: boolean[];
  snrDb: number;
}

/** 30코드 혼동 짝: 명목 보정 템플릿 유사도 상위 2개(같은 음이름 집합 제외, 구성음 공유) */
export function confusionPairs(tuning: Tuning): Map<string, string[]> {
  const cal = defaultCalibration(48000, tuning);
  const like = { fftSize: 16384, sampleRate: 48000, winLen: Math.round(0.17 * 48000) };
  const cands: ChordCandidate[] = CHORDS30.map((n) => ({ name: n, frets: shapeOf(n) }));
  const tm = new Map(cands.map((c) => [c.name, templateChroma(c.frets, cal, like, DEFAULT_CHROMA)]));
  const out = new Map<string, string[]>();
  for (const c of cands) {
    const alts = alternativesFor(c, cands, tuning);
    alts.sort((a, b) => cosine(tm.get(b.name)!, tm.get(c.name)!) - cosine(tm.get(a.name)!, tm.get(c.name)!));
    out.set(c.name, alts.slice(0, 2).map((a) => a.name));
  }
  return out;
}

/** 세트 목록. snrOverride가 있으면 모든 표본을 그 SNR로 */
export function buildSamples(opts: { seeds?: number[]; kinds?: Kind[]; snrOverride?: number; chords?: string[] } = {}): Sample[] {
  const out: Sample[] = [];
  const kinds = opts.kinds ?? ['normal', 'mute1', 'mute2', 'confusion'];
  const pairs = { standard: confusionPairs('standard'), lowG: confusionPairs('lowG') };
  for (const seed of opts.seeds ?? SEEDS) {
    const env = envFor(seed);
    for (const name of opts.chords ?? CHORDS30) for (const dir of ['down', 'up'] as const) {
      const r = mulberry32(seed * 100003 + CHORDS30.indexOf(name) * 31 + (dir === 'up' ? 7 : 0));
      const snr = () => opts.snrOverride ?? (r() < 0.5 ? 30 : 20);
      const none = [false, false, false, false];
      if (kinds.includes('normal')) out.push({ id: `${seed}-${name}-${dir}-n`, seed, expected: name, played: name, kind: 'normal', dir, muted: none, snrDb: snr() });
      if (kinds.includes('mute1')) for (let s = 0; s < 4; s++) {
        const m = [...none]; m[s] = true;
        out.push({ id: `${seed}-${name}-${dir}-m1-${s}`, seed, expected: name, played: name, kind: 'mute1', dir, muted: m, snrDb: snr() });
      }
      if (kinds.includes('mute2')) {
        const allPairs = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
        const a = Math.floor(r() * 6);
        let b = Math.floor(r() * 5); if (b >= a) b++;
        for (const k of [a, b]) {
          const m = [...none]; m[allPairs[k][0]] = true; m[allPairs[k][1]] = true;
          out.push({ id: `${seed}-${name}-${dir}-m2-${k}`, seed, expected: name, played: name, kind: 'mute2', dir, muted: m, snrDb: snr() });
        }
      }
      if (kinds.includes('confusion')) for (const alt of pairs[env.tuning].get(name)!) {
        out.push({ id: `${seed}-${name}-${dir}-c-${alt}`, seed, expected: name, played: alt, kind: 'confusion', dir, muted: none, snrDb: snr() });
      }
    }
  }
  return out;
}

export interface Rendered { x: Float32Array; onsetSample: number; cal: EvalCalibration; env: Env; frets: number[]; mute: MuteKind[]; gapMs: number }

/** 표본 → 오디오(줄 간격 8~40ms, 레벨 ±6dB, 디튠 ±5센트, 증강) + 그 방의 잡음 바닥이 든 보정 */
export function renderSample(s: Sample): Rendered {
  const env = envFor(s.seed);
  const sr = env.sr;
  let h = 2166136261;
  for (let i = 0; i < s.id.length; i++) h = Math.imul(h ^ s.id.charCodeAt(i), 16777619);
  const r = mulberry32(h >>> 0);
  const frets = shapeOf(s.played);
  const mute: MuteKind[] = s.muted.map((m) => (m ? (r() < 0.5 ? 'absent' : 'damped') : 'none'));
  const gapMs = uniform(r, 8, 40);
  const notes = strumNotes({
    frets, tuning: env.tuning, direction: s.dir, gapMs,
    levelsDb: [0, 1, 2, 3].map(() => uniform(r, -6, 6)), detuneCents: [0, 1, 2, 3].map(() => uniform(r, -5, 5)),
    velocityDb: uniform(r, -6, 0), mute,
  }, LEAD, h >>> 0);
  const clean = renderNotes(notes, sr, CLIP, (h >>> 0) + 1);
  const a = { snrDb: s.snrDb, noiseKind: env.noiseKind, rt60: env.rt60, mic: env.mic, seed: (h >>> 0) + 2 };
  const pre = augment(clean, sr, { ...a, snrDb: null });
  const ref: [number, number] = [Math.round(LEAD * sr), clean.length];
  const x = addNoise(pre, { snrDb: s.snrDb, kind: env.noiseKind, seed: a.seed, refRange: ref }).mixed;
  // 잡음 바닥은 표본마다 재지 않고 환경별 보정값 하나를 쓴다(실제 앱과 같은 조건)
  const cal = stringsCalibration(env);
  return { x, onsetSample: Math.round(LEAD * sr), cal, env, frets: shapeOf(s.expected), mute, gapMs };
}

export function gitHash(): string {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch { return 'no-git'; }
}

/** 온셋 검출기로 찾은 첫 온셋(정답 −30ms ~ +120ms). 없으면 null */
export function detectedOnset(x: Float32Array, cal: EvalCalibration, truth: number): number | null {
  const on = detectOnsets(x, { sampleRate: cal.sampleRate, noiseFloorDb: cal.noiseFloorDb, noiseFftSize: cal.noiseFftSize });
  const sr = cal.sampleRate;
  const o = on.find((v) => v.sample >= truth - 0.03 * sr && v.sample <= truth + 0.12 * sr);
  return o ? o.sample : null;
}

export const pct = (a: number, b: number) => (b ? Math.round((1000 * a) / b) / 10 : null);
