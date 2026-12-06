// 연습 평가(개발팀 D)용 합성 생성기 — 기존 test/gen/index.ts(Karplus-Strong 등)를 감싸기만 한다.
// 스트로크(4줄, 줄 간격·레벨·디튠·뮤트), 스트로크 연속(박자 세트), 메트로놈 클릭, 루프백 녹음 근사.
import {
  karplusStrong, mulberry32, addNoise, reverb, micFilter, gaussian, type Rng,
} from './index.ts';

export type Tuning = 'standard' | 'lowG';
/** 줄 인덱스 0 = 4번 줄(G) → 3 = 1번 줄(A). 운지 사전(src/music/shapes.ts)과 같은 순서 */
export const OPEN_MIDI: Record<Tuning, [number, number, number, number]> = {
  standard: [67, 60, 64, 69],
  lowG: [55, 60, 64, 69],
};
export const midiHz = (m: number, a4 = 440) => a4 * Math.pow(2, (m - 69) / 12);

/** none = 정상, absent = 아예 안 울림, damped = 손가락에 닿아 '툭' 하고 바로 죽음 */
export type MuteKind = 'none' | 'absent' | 'damped';

export interface StrumSpec {
  frets: number[]; // 4개, -1 = 운지상 뮤트
  tuning: Tuning;
  direction: 'down' | 'up';
  gapMs: number; // 인접 줄 사이 시간차
  levelsDb?: number[]; // 줄별 레벨(기본 0)
  detuneCents?: number[]; // 줄별 디튠(기본 0)
  mute?: MuteKind[]; // 줄별
  velocityDb?: number; // 스트로크 전체 레벨
  a4?: number;
}

export interface NoteEvent { stringIdx: number; time: number; f0: number; ampLin: number; damped: boolean; seed: number }

/** 스트로크 하나를 줄별 음표 이벤트로 펼친다(time = 스트로크 시작 기준 초). */
export function strumNotes(spec: StrumSpec, t0: number, seed: number): NoteEvent[] {
  const order = spec.direction === 'down' ? [0, 1, 2, 3] : [3, 2, 1, 0];
  const out: NoteEvent[] = [];
  const upDb = spec.direction === 'up' ? -3 : 0;
  let k = 0;
  for (const s of order) {
    const fret = spec.frets[s];
    if (fret < 0) continue;
    const m = spec.mute?.[s] ?? 'none';
    const time = t0 + (k * spec.gapMs) / 1000;
    k++;
    if (m === 'absent') continue;
    const midi = OPEN_MIDI[spec.tuning][s] + fret;
    const f0 = midiHz(midi, spec.a4 ?? 440) * Math.pow(2, (spec.detuneCents?.[s] ?? 0) / 1200);
    const db = (spec.levelsDb?.[s] ?? 0) + (spec.velocityDb ?? 0) + upDb;
    out.push({ stringIdx: s, time, f0, ampLin: Math.pow(10, db / 20), damped: m === 'damped', seed: seed * 31 + s });
  }
  return out;
}

/** 음표 이벤트를 렌더. 같은 줄을 다시 치면 이전 음은 5ms 동안 줄어들며 끊긴다(줄 재타현). */
export function renderNotes(notes: NoteEvent[], sr: number, totalSec: number, rngSeed: number): Float32Array {
  const out = new Float32Array(Math.round(totalSec * sr));
  const rng = mulberry32(rngSeed);
  const byString = new Map<number, NoteEvent[]>();
  for (const n of notes) {
    const a = byString.get(n.stringIdx) ?? [];
    a.push(n);
    byString.set(n.stringIdx, a);
  }
  for (const list of byString.values()) list.sort((a, b) => a.time - b.time);
  for (const list of byString.values()) {
    for (let i = 0; i < list.length; i++) {
      const n = list[i];
      const start = Math.round(n.time * sr);
      if (start >= out.length) continue;
      const nextT = i + 1 < list.length ? list[i + 1].time : Infinity;
      const dur = Math.min(totalSec - n.time, nextT - n.time + 0.006, n.damped ? 0.08 : 2.0);
      if (dur <= 0.005) continue;
      const decay = n.damped ? 0.80 + rng() * 0.08 : 0.996 + rng() * 0.003;
      const pickPos = 0.1 + rng() * 0.2;
      const tone = karplusStrong({ f0: n.f0, sampleRate: sr, duration: dur, seed: n.seed, decay, pickPos, B: 1e-5, peak: 0.5 });
      const fadeStart = Number.isFinite(nextT) ? Math.round((nextT - n.time) * sr) : Infinity;
      const fadeLen = Math.round(0.005 * sr);
      const g = n.ampLin * (n.damped ? 0.6 : 1);
      for (let j = 0; j < tone.length && start + j < out.length; j++) {
        let w = 1;
        if (j >= fadeStart) w = Math.max(0, 1 - (j - fadeStart) / fadeLen);
        out[start + j] += g * tone[j] * w;
      }
    }
  }
  return out;
}

export interface Augment {
  snrDb: number | null;
  noiseKind: 'white' | 'pink';
  rt60: number | null; // 0.3 / 0.6
  mic: boolean;
  seed: number;
}

/** 잔향 → 마이크 근사 → 잡음(신호 구간 기준 SNR). refRange는 SNR 기준 샘플 구간. */
export function augment(x: Float32Array, sr: number, a: Augment, refRange?: [number, number]): Float32Array {
  let y = x;
  if (a.rt60) y = reverb(y, { sampleRate: sr, rt60: a.rt60, wet: 0.25 });
  if (a.mic) y = micFilter(y, sr);
  if (a.snrDb !== null) y = addNoise(y, { snrDb: a.snrDb, kind: a.noiseKind, seed: a.seed, refRange }).mixed;
  return y;
}

/** 같은 종류·같은 절대 레벨의 잡음만(보정 '조용히 2초'용). 기준: 신호 x의 refRange 전력 − snrDb */
export function matchedNoise(x: Float32Array, sr: number, a: Augment, refRange: [number, number], seconds: number): Float32Array {
  const n = Math.round(seconds * sr);
  if (a.snrDb === null) return new Float32Array(n);
  const probe = new Float32Array(n + (refRange[1] - refRange[0]));
  probe.set(x.subarray(refRange[0], refRange[1]), n);
  const { noise } = addNoise(probe, { snrDb: a.snrDb, kind: a.noiseKind, seed: a.seed + 99991, refRange: [n, probe.length] });
  return noise.subarray(0, n);
}

/** 메트로놈 클릭(2 kHz 감쇠 사인 + 잡음, 약 15ms) */
export function clickWave(sr: number, seed = 7): Float32Array {
  const n = Math.round(0.015 * sr);
  const rng = mulberry32(seed);
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const env = Math.exp(-t / 0.003);
    y[i] = env * (0.8 * Math.sin(2 * Math.PI * 2000 * t) + 0.2 * gaussian(rng));
  }
  return y;
}

export function addAt(dst: Float32Array, src: Float32Array, at: number, gain = 1): void {
  for (let i = 0; i < src.length; i++) {
    const j = at + i;
    if (j >= 0 && j < dst.length) dst[j] += gain * src[i];
  }
}

/** 루프백 근사: 출력 클릭을 지연 latencySec만큼 늦춰 마이크 근사·잔향·잡음을 거친 입력 */
export function loopbackRecording(sr: number, clickTimes: number[], latencySec: number, totalSec: number, seed: number, snrDb = 20): { input: Float32Array; template: Float32Array } {
  const tpl = clickWave(sr, seed);
  const x = new Float32Array(Math.round(totalSec * sr));
  const rng = mulberry32(seed);
  for (const t of clickTimes) addAt(x, tpl, Math.round((t + latencySec) * sr), 0.3 * (0.8 + 0.4 * rng()));
  const y = augment(x, sr, { snrDb, noiseKind: 'pink', rt60: 0.3, mic: true, seed });
  return { input: y, template: tpl };
}

export function pick<T>(rng: Rng, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length) % arr.length];
}
export const uniform = (rng: Rng, a: number, b: number) => a + (b - a) * rng();
