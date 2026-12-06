// Reference (offline, high-resolution) measurements used to validate generated signals.
import { fft } from '../../src/dsp/fft.ts';

const N_REF = 1 << 18;

function spectrum(x: ArrayLike<number>, n: number, window = true) {
  const re = new Float64Array(n), im = new Float64Array(n);
  const len = Math.min(x.length, n);
  for (let i = 0; i < len; i++) {
    const w = window ? 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (len - 1)) : 1;
    re[i] = x[i] * w;
  }
  fft(re, im);
  return { re, im };
}

/**
 * f0 estimate: 2^18-point FFT (Hann, zero padded), strongest bin within ±60 cents of
 * `approx`, refined by parabolic interpolation on log magnitude.
 */
export function estimateF0Fft(x: ArrayLike<number>, sr: number, approx: number): number {
  const { re, im } = spectrum(x, N_REF);
  const mag = (k: number) => Math.log(Math.hypot(re[k], im[k]) + 1e-30);
  const lo = Math.floor((approx * Math.pow(2, -60 / 1200) * N_REF) / sr);
  const hi = Math.ceil((approx * Math.pow(2, 60 / 1200) * N_REF) / sr);
  let best = lo, bv = -Infinity;
  for (let k = lo; k <= hi; k++) {
    const v = mag(k);
    if (v > bv) { bv = v; best = k; }
  }
  const a = mag(best - 1), b = mag(best), c = mag(best + 1);
  const p = (0.5 * (a - c)) / (a - 2 * b + c);
  return ((best + p) * sr) / N_REF;
}

/** Total power (dB) in [f1, f2) Hz. */
export function bandPowerDb(x: ArrayLike<number>, sr: number, f1: number, f2: number): number {
  let n = 1;
  while (n < x.length) n <<= 1;
  const { re, im } = spectrum(x, n, false);
  let s = 0;
  for (let k = Math.ceil((f1 * n) / sr); k < (f2 * n) / sr; k++) s += re[k] * re[k] + im[k] * im[k];
  return 10 * Math.log10(s + 1e-30);
}
