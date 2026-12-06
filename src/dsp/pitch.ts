// YIN pitch estimator (de Cheveigne & Kawahara 2002), FFT-based difference function,
// parabolic interpolation of the raw difference function. Pure TS, input Float32Array.
import { fft, nextPow2 } from './fft.ts';

export interface YinOptions {
  fMin: number; // Hz, lowest detectable f0
  fMax: number; // Hz, highest detectable f0
}

export interface YinResult {
  frequency: number | null; // Hz (null if no candidate in range)
  aperiodicity: number; // CMNDF value at the chosen lag (0 = perfectly periodic)
  rmsDb: number; // frame RMS in dBFS
}

interface Work { M: number; ar: Float64Array; ai: Float64Array; br: Float64Array; bi: Float64Array; d: Float64Array; cm: Float64Array; sq: Float64Array }
const works = new Map<string, Work>();
function work(L: number, tauMax: number): Work {
  const key = `${L}:${tauMax}`;
  let w = works.get(key);
  if (!w) {
    const M = nextPow2(2 * L);
    w = {
      M,
      ar: new Float64Array(M), ai: new Float64Array(M), br: new Float64Array(M), bi: new Float64Array(M),
      d: new Float64Array(tauMax + 2), cm: new Float64Array(tauMax + 2), sq: new Float64Array(L + 1),
    };
    works.set(key, w);
  }
  return w;
}

const SUBMULT_RATIO = 1.3;
const SUBMULT_ABS = 0.005;

export function yinFrame(frame: Float32Array, sampleRate: number, o: YinOptions): YinResult {
  const L = frame.length;
  const tauMin = Math.max(2, Math.floor(sampleRate / o.fMax));
  const tauMax = Math.min(Math.floor(L / 2), Math.ceil(sampleRate / o.fMin));
  const W = L - tauMax; // integration window
  const w = work(L, tauMax);
  const { M, ar, ai, br, bi, d, cm, sq } = w;

  // energy & rms (remove DC)
  let mean = 0;
  for (let i = 0; i < L; i++) mean += frame[i];
  mean /= L;
  sq[0] = 0;
  for (let i = 0; i < L; i++) {
    const v = frame[i] - mean;
    sq[i + 1] = sq[i] + v * v;
  }
  const rmsDb = 10 * Math.log10(sq[L] / L + 1e-20);
  if (sq[L] <= 1e-18) return { frequency: null, aperiodicity: 1, rmsDb };

  // cross-correlation r(tau) = sum_{j<W} x_j x_{j+tau} via one complex FFT:
  // z = a + i b, A = (Z_k + conj Z_{M-k})/2, B = (Z_k - conj Z_{M-k})/(2i), R = conj(A) B
  ar.fill(0); ai.fill(0);
  for (let i = 0; i < W; i++) ar[i] = frame[i] - mean;
  for (let i = 0; i < L; i++) ai[i] = frame[i] - mean;
  fft(ar, ai);
  for (let k = 0; k <= M / 2; k++) {
    const j = (M - k) & (M - 1);
    const zr = ar[k], zi = ai[k], wr = ar[j], wi = ai[j];
    const Ar = 0.5 * (zr + wr), Ai = 0.5 * (zi - wi);
    const Br = 0.5 * (zi + wi), Bi = 0.5 * (wr - zr);
    // conj(A) * B
    const re = Ar * Br + Ai * Bi;
    const im = Ar * Bi - Ai * Br;
    br[k] = re; bi[k] = im;
    br[j] = re; bi[j] = -im; // Hermitian symmetry (real result)
  }
  fft(br, bi, true);
  const rr = br;
  const e0 = sq[W];
  d[0] = 0;
  cm[0] = 1;
  let run = 0;
  for (let tau = 1; tau <= tauMax; tau++) {
    const r = rr[tau] / M;
    const et = sq[tau + W] - sq[tau];
    const v = Math.max(0, e0 + et - 2 * r);
    d[tau] = v;
    run += v;
    cm[tau] = run > 0 ? (v * tau) / run : 1;
  }

  const localMin = (t: number) => {
    while (t + 1 < tauMax && cm[t + 1] < cm[t]) t++;
    while (t - 1 > tauMin && cm[t - 1] < cm[t]) t--;
    return t;
  };
  // global minimum of the CMNDF = most periodic lag
  let best = tauMin;
  let bv = Infinity;
  for (let tau = tauMin; tau < tauMax; tau++) if (cm[tau] < bv) { bv = cm[tau]; best = tau; }
  // sub-multiple check: a dip at best/k nearly as deep as best means best is a multiple
  // of the true period (octave-down error). Repeat until no shorter period qualifies.
  for (let changed = true; changed; ) {
    changed = false;
    for (let k = 2; best / k > tauMin; k++) {
      const t2 = localMin(Math.round(best / k));
      if (Math.abs(t2 - best / k) <= 2 && cm[t2] <= SUBMULT_RATIO * cm[best] + SUBMULT_ABS) {
        best = t2; changed = true; break;
      }
    }
  }
  if (best <= tauMin || best >= tauMax - 1) return { frequency: null, aperiodicity: cm[best], rmsDb };
  // parabolic interpolation on raw difference function
  const a = d[best - 1], b = d[best], c = d[best + 1];
  const den = a - 2 * b + c;
  const shift = den > 0 ? (0.5 * (a - c)) / den : 0;
  const period = best + Math.max(-1, Math.min(1, shift));
  return { frequency: sampleRate / period, aperiodicity: cm[best], rmsDb };
}
