// P3-3 크로마(11_plan 3.2): 온셋 후 30~200ms 구간 스펙트럼 → 잡음 바닥 차감 → 반음별 크기(±35센트 최대)
// → 압축(γ)·고역 가중(배음 가중: 기준 주파수 위로 f_ref/f) → 12음이름 합 → L2 정규화.
// 템플릿은 보정값(줄별 f0·레벨·1~6배음 비율)으로 만든 예측 스펙트럼에 '같은' 함수를 적용해 만든다.
import { segmentSpectrum, subtractNoise, bandMax, synthPower, type Spectrum, type Partial } from './spectrum.ts';
import type { EvalCalibration } from './types.ts';
import { ANALYSIS_START_S, ANALYSIS_LEN_S } from './calibration.ts';

export interface ChromaOptions {
  /** 반음 대역 반폭(센트) */
  tolCents: number;
  /** 크기 압축 지수(크기^γ) */
  gamma: number;
  /** 이 주파수 위는 (fRef/f)로 가중 — 배음(h배) 영향을 대략 1/h로 줄임 */
  fRef: number;
  midiLo: number;
  midiHi: number;
  fftSize: number;
  /** 잡음 차감 배수 */
  noiseFactor: number;
  /** true = 12음이름으로 접기(크로마), false = 옥타브를 구분한 반음 프로파일(midiLo~midiHi) */
  fold: boolean;
}

export const DEFAULT_CHROMA: ChromaOptions = {
  tolCents: 35, gamma: 0.5, fRef: 1000, midiLo: 52, midiHi: 100, fftSize: 16384, noiseFactor: 2, fold: false,
};

/** 보정 줄들의 평균 어긋남(센트)을 반영한 기준 A4 — 사용자가 전체적으로 낮게/높게 맞춘 경우 대비 */
export function effectiveA4(cal: EvalCalibration): number {
  const nominalSemis = cal.tuning === 'lowG' ? [-14, -9, -5, 0] : [-2, -9, -5, 0];
  let c = 0;
  cal.strings.forEach((s, i) => { c += 1200 * Math.log2(s.f0 / (cal.a4 * Math.pow(2, nominalSemis[i] / 12))); });
  c /= cal.strings.length;
  return cal.a4 * Math.pow(2, c / 1200);
}

export function chromaFromPower(power: Float64Array, like: Pick<Spectrum, 'fftSize' | 'sampleRate'>, a4: number, o: ChromaOptions = DEFAULT_CHROMA): Float64Array {
  const c = new Float64Array(o.fold ? 12 : o.midiHi - o.midiLo + 1);
  for (let p = o.midiLo; p <= o.midiHi; p++) {
    const f = a4 * Math.pow(2, (p - 69) / 12);
    if (f >= like.sampleRate / 2) break;
    const mag = Math.sqrt(bandMax(power, like, f, o.tolCents));
    const w = f > o.fRef ? o.fRef / f : 1;
    c[o.fold ? ((p % 12) + 12) % 12 : p - o.midiLo] += w * Math.pow(mag, o.gamma);
  }
  let n = 0;
  for (let i = 0; i < c.length; i++) n += c[i] * c[i];
  n = Math.sqrt(n) || 1;
  for (let i = 0; i < c.length; i++) c[i] /= n;
  return c;
}

export interface Observed {
  chroma: Float64Array;
  /** 잡음 차감 후 전력 스펙트럼(줄 판정에 재사용) */
  power: Float64Array;
  like: Pick<Spectrum, 'fftSize' | 'sampleRate' | 'winLen'>;
  /** 분석 창 시작·길이(샘플) */
  start: number;
  len: number;
}

/**
 * x에서 온셋 onsetSample 기준 30ms 뒤부터 최대 170ms(또는 endSample 전 5ms까지) 분석.
 */
export function observedChroma(x: ArrayLike<number>, onsetSample: number, cal: EvalCalibration, endSample?: number, o: ChromaOptions = DEFAULT_CHROMA): Observed {
  const sr = cal.sampleRate;
  const start = onsetSample + Math.round(ANALYSIS_START_S * sr);
  let len = Math.round(ANALYSIS_LEN_S * sr);
  if (endSample !== undefined) len = Math.max(0, Math.min(len, endSample - Math.round(0.005 * sr) - start));
  len = Math.min(len, o.fftSize);
  const sp = segmentSpectrum(x, start, Math.max(len, 16), o.fftSize, sr);
  const power = subtractNoise(sp, cal.noiseFloorDb, cal.noiseFftSize, o.noiseFactor);
  return { chroma: chromaFromPower(power, sp, effectiveA4(cal), o), power, like: { fftSize: sp.fftSize, sampleRate: sr, winLen: sp.winLen }, start, len };
}

/** 운지(frets, −1 = 뮤트)의 예측 부분음(보정 f0·레벨·배음 비율) */
export function shapePartials(frets: readonly number[], cal: EvalCalibration, stringGainsDb?: readonly number[]): Partial[] {
  const out: Partial[] = [];
  frets.forEach((fr, s) => {
    if (fr < 0) return;
    const st = cal.strings[s];
    const f = st.f0 * Math.pow(2, fr / 12);
    const a = Math.pow(10, (st.levelDb + (stringGainsDb?.[s] ?? 0)) / 20);
    st.harmonicRatios.forEach((r, h) => out.push({ f: f * (h + 1), amp: a * r }));
  });
  return out;
}

export function templateChroma(frets: readonly number[], cal: EvalCalibration, like: Pick<Spectrum, 'fftSize' | 'sampleRate' | 'winLen'>, o: ChromaOptions = DEFAULT_CHROMA): Float64Array {
  return chromaFromPower(synthPower(shapePartials(frets, cal), like), like, effectiveA4(cal), o);
}
