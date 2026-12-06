// 스펙트럼 공용 함수: Hann 창 구간 스펙트럼, 대역 최대값·전력, 예측(템플릿) 스펙트럼 합성.
import { fft } from '../fft.ts';

const hannCache = new Map<number, Float64Array>();
export function hann(n: number): Float64Array {
  let w = hannCache.get(n);
  if (!w) {
    w = new Float64Array(n);
    for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
    hannCache.set(n, w);
  }
  return w;
}

export interface Spectrum {
  /** 전력 |X|^2, 길이 fftSize/2+1 */
  power: Float64Array;
  fftSize: number;
  sampleRate: number;
  /** 창 길이(샘플) */
  winLen: number;
  /** Σw² (PSD 환산용) */
  winEnergy: number;
}

/** x[start, start+len)에 Hann 창을 씌워 fftSize로 0 패딩한 전력 스펙트럼. 범위 밖은 0. */
export function segmentSpectrum(x: ArrayLike<number>, start: number, len: number, fftSize: number, sampleRate: number): Spectrum {
  const n = Math.min(len, fftSize);
  const re = new Float64Array(fftSize), im = new Float64Array(fftSize);
  const w = hann(n);
  let we = 0;
  for (let i = 0; i < n; i++) {
    const j = start + i;
    const v = j >= 0 && j < x.length ? x[j] : 0;
    re[i] = v * w[i];
    we += w[i] * w[i];
  }
  fft(re, im);
  const half = fftSize / 2;
  const power = new Float64Array(half + 1);
  for (let k = 0; k <= half; k++) power[k] = re[k] * re[k] + im[k] * im[k];
  return { power, fftSize, sampleRate, winLen: n, winEnergy: we };
}

export const binOf = (s: Pick<Spectrum, 'fftSize' | 'sampleRate'>, f: number) => (f * s.fftSize) / s.sampleRate;

/** 잡음 PSD(dB, 창 에너지 정규화)를 이 스펙트럼 조건의 bin 전력으로 환산해 뺀다(음수는 0). factor배 과차감. */
export function subtractNoise(s: Spectrum, noisePsdDb: Float32Array | null, noiseFftSize: number, factor = 2): Float64Array {
  const out = Float64Array.from(s.power);
  if (!noisePsdDb) return out;
  for (let k = 0; k < out.length; k++) {
    const f = (k * s.sampleRate) / s.fftSize;
    const kn = Math.min(noisePsdDb.length - 1, Math.round((f * noiseFftSize) / s.sampleRate));
    const np = Math.pow(10, noisePsdDb[kn] / 10) * s.winEnergy;
    out[k] = Math.max(0, out[k] - factor * np);
  }
  return out;
}

/** f를 중심으로 ±tolCents 안의 bin 중 최대 전력 */
export function bandMax(power: Float64Array, s: Pick<Spectrum, 'fftSize' | 'sampleRate'>, f: number, tolCents: number): number {
  const r = Math.pow(2, tolCents / 1200);
  const lo = Math.max(1, Math.floor(binOf(s, f / r)));
  const hi = Math.min(power.length - 1, Math.ceil(binOf(s, f * r)));
  let m = 0;
  for (let k = lo; k <= hi; k++) if (power[k] > m) m = power[k];
  return m;
}

/** f를 중심으로 ±tolCents 안의 bin 전력 합 */
export function bandSum(power: Float64Array, s: Pick<Spectrum, 'fftSize' | 'sampleRate'>, f: number, tolCents: number): number {
  const r = Math.pow(2, tolCents / 1200);
  const lo = Math.max(1, Math.ceil(binOf(s, f / r)));
  const hi = Math.min(power.length - 1, Math.floor(binOf(s, f * r)));
  let m = 0;
  for (let k = lo; k <= hi; k++) m += power[k];
  return m;
}

/** Hann 창 진폭 응답(주엽 중심 1), d = 해상도 단위(1/창길이) 오프셋 */
function hannKernel(d: number): number {
  const ad = Math.abs(d);
  if (ad < 1e-9) return 1;
  if (Math.abs(ad - 1) < 1e-9) return 0.5;
  const sinc = Math.sin(Math.PI * ad) / (Math.PI * ad);
  return Math.abs(sinc / (1 - ad * ad));
}

export interface Partial { f: number; amp: number }

/**
 * 부분음 목록으로 예측 전력 스펙트럼을 만든다(관측과 같은 창 길이·FFT 크기).
 * 서로 다른 부분음은 위상이 무관하다고 보고 전력을 더한다.
 */
export function synthPower(partials: Partial[], like: Pick<Spectrum, 'fftSize' | 'sampleRate' | 'winLen'>): Float64Array {
  const half = like.fftSize / 2;
  const p = new Float64Array(half + 1);
  const res = like.sampleRate / like.winLen; // 해상도(Hz)
  const scale = like.winLen / 4; // Hann 창 사인 진폭 a → |X| = a·N/4
  for (const q of partials) {
    if (q.f <= 0 || q.f >= like.sampleRate / 2) continue;
    const c = binOf(like, q.f);
    const span = Math.ceil((3 * res * like.fftSize) / like.sampleRate);
    const lo = Math.max(0, Math.floor(c) - span), hi = Math.min(half, Math.ceil(c) + span);
    for (let k = lo; k <= hi; k++) {
      const d = ((k - c) * like.sampleRate) / like.fftSize / res;
      const a = q.amp * scale * hannKernel(d);
      p[k] += a * a;
    }
  }
  return p;
}

export const db = (p: number) => 10 * Math.log10(p + 1e-30);
export const median = (a: number[]) => {
  if (a.length === 0) return NaN;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : 0.5 * (s[m - 1] + s[m]);
};
export const percentile = (a: number[], q: number) => {
  if (a.length === 0) return NaN;
  const s = [...a].sort((x, y) => x - y);
  const i = Math.min(s.length - 1, Math.max(0, Math.ceil(q * s.length) - 1));
  return s[i];
};
