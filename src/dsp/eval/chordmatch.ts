// P3-3 코드 일치(11_plan 3.2): 기대 코드 템플릿 vs 혼동 후보(구성음 1개 이상 공유) 템플릿.
// s_exp = cos(c, T_exp), s_alt = max cos(c, T_alt).
//   s_exp ≥ θ 그리고 s_exp − s_alt ≥ m → 일치 / s_alt − s_exp ≥ m → 불일치 / 나머지 불확실.
// θ, m은 학습용 세트에서 오거부 ≤5%로 정했다(test/bench/chord.bench.ts, 16_dev_D.md).
import { dictionaryChordNames, parseChord, chordTones } from '../../music/chordname.ts';
import { bestShape } from '../../music/shapes.ts';
import { observedChroma, templateChroma, DEFAULT_CHROMA, type ChromaOptions, type Observed } from './chroma.ts';
import type { ChordVerdict, EvalCalibration, Tuning } from './types.ts';

export interface ChordCandidate {
  name: string;
  /** 4개(4번 줄 G → 1번 줄 A), −1 = 뮤트 */
  frets: readonly number[];
}

export interface ChordParams { theta: number; margin: number }
/** 학습용 세트(chord.bench.ts --fit)에서 고른 값 */
export const DEFAULT_CHORD_PARAMS: ChordParams = { theta: 0.5, margin: 0.01 };
/** 분석 창이 이보다 짧으면 불확실 */
export const MIN_WINDOW_S = 0.06;

export function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let d = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return d / (Math.sqrt(na * nb) || 1);
}

const pcsOfName = (name: string): Set<number> => {
  const c = parseChord(name);
  return new Set(c ? chordTones(c) : []);
};
/** 운지가 실제로 내는 음이름 집합 */
function soundingPcs(frets: readonly number[], tuning: Tuning): Set<number> {
  const open = tuning === 'lowG' ? [55, 60, 64, 69] : [67, 60, 64, 69];
  const s = new Set<number>();
  frets.forEach((f, i) => { if (f >= 0) s.add((open[i] + f) % 12); });
  return s;
}
const sameSet = (a: Set<number>, b: Set<number>) => a.size === b.size && [...a].every((v) => b.has(v));

/** 사전 192코드의 첫 운지(쉬운 운지) */
export function dictionaryCandidates(_tuning: Tuning = 'standard'): ChordCandidate[] {
  const out: ChordCandidate[] = [];
  for (const name of dictionaryChordNames()) {
    const s = bestShape(name);
    if (s) out.push({ name, frets: s.frets });
  }
  return out;
}

/**
 * 혼동 후보: 구성음을 하나 이상 공유하고, 실제로 울리는 음이름 집합이 기대 운지와 다른 코드.
 * (같은 음이름 집합 = 소리로 구분할 수 없는 같은 화음. 예: C6 0000 = Am7 0000)
 */
export function alternativesFor(expected: ChordCandidate, all: ChordCandidate[], tuning: Tuning = 'standard'): ChordCandidate[] {
  const expTones = pcsOfName(expected.name);
  const expSound = soundingPcs(expected.frets, tuning);
  return all.filter((c) => {
    if (c.name === expected.name) return false;
    const tones = pcsOfName(c.name);
    if (![...tones].some((t) => expTones.has(t))) return false;
    return !sameSet(soundingPcs(c.frets, tuning), expSound);
  });
}

export interface NoiseOverride { noiseFloorDb: Float32Array; noiseFftSize: number }

export interface ChordResult {
  verdict: ChordVerdict;
  sExp: number;
  sAlt: number;
  bestAlt: string | null;
  observed: Observed;
}

export interface ChordMatcherOptions {
  calibration: EvalCalibration;
  candidates?: ChordCandidate[];
  params?: ChordParams;
  chroma?: ChromaOptions;
}

export interface ChordMatcher {
  /** noise: 이번 분석에 쓸 잡음 바닥(없으면 보정값). 템플릿은 잡음과 무관하므로 캐시 공유 */
  evaluate(x: ArrayLike<number>, onsetSample: number, expected: ChordCandidate, endSample?: number, noise?: NoiseOverride): ChordResult;
  /** 관측 크로마가 이미 있을 때 */
  decide(obs: Observed, expected: ChordCandidate): ChordResult;
}

export function decideScores(sExp: number, sAlt: number, p: ChordParams): ChordVerdict {
  if (sExp >= p.theta && sExp - sAlt >= p.margin) return 'match';
  if (sAlt - sExp >= p.margin) return 'mismatch';
  return 'uncertain';
}

export function createChordMatcher(o: ChordMatcherOptions): ChordMatcher {
  const cal = o.calibration;
  const all = o.candidates ?? dictionaryCandidates(cal.tuning);
  const params = o.params ?? DEFAULT_CHORD_PARAMS;
  const copt = o.chroma ?? DEFAULT_CHROMA;
  const tcache = new Map<string, Float64Array>();
  const altCache = new Map<string, ChordCandidate[]>();
  const tmpl = (frets: readonly number[], like: Observed['like']) => {
    const k = `${frets.join(',')}|${like.winLen}|${like.fftSize}`;
    let t = tcache.get(k);
    if (!t) { t = templateChroma(frets, cal, like, copt); tcache.set(k, t); }
    return t;
  };
  function decide(obs: Observed, expected: ChordCandidate): ChordResult {
    if (obs.len < MIN_WINDOW_S * cal.sampleRate) return { verdict: 'uncertain', sExp: 0, sAlt: 0, bestAlt: null, observed: obs };
    const sExp = cosine(obs.chroma, tmpl(expected.frets, obs.like));
    const ak = `${expected.name}|${expected.frets.join(',')}`;
    let alts = altCache.get(ak);
    if (!alts) { alts = alternativesFor(expected, all, cal.tuning); altCache.set(ak, alts); }
    let sAlt = -1, bestAlt: string | null = null;
    for (const a of alts) {
      const s = cosine(obs.chroma, tmpl(a.frets, obs.like));
      if (s > sAlt) { sAlt = s; bestAlt = a.name; }
    }
    return { verdict: decideScores(sExp, sAlt, params), sExp, sAlt, bestAlt, observed: obs };
  }
  return {
    decide,
    evaluate(x, onsetSample, expected, endSample, noise) {
      const c = noise ? { ...cal, noiseFloorDb: noise.noiseFloorDb, noiseFftSize: noise.noiseFftSize } : cal;
      return decide(observedChroma(x, onsetSample, c, endSample, copt), expected);
    },
  };
}
