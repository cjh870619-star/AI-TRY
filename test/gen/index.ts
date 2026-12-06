// Synthetic test-signal generator (test-only). Deterministic given seeds.
// Karplus-Strong plucked string with exact loop phase-delay compensation so that
// the fundamental lands exactly on the requested f0.

export type Rng = () => number;

/** mulberry32 PRNG, uniform [0,1). */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gaussian(rng: Rng): number {
  let u = 0;
  while (u <= 1e-12) u = rng();
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const OPEN_SEMITONES_FROM_A4: Record<string, number> = { G3: -14, G4: -2, C4: -9, E4: -5, A4: 0 };
export type OpenString = 'G3' | 'G4' | 'C4' | 'E4' | 'A4';
export function openStringHz(name: OpenString, a4 = 440): number {
  return a4 * Math.pow(2, OPEN_SEMITONES_FROM_A4[name] / 12);
}

export function powerDb(x: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < x.length; i++) s += x[i] * x[i];
  return 10 * Math.log10(s / Math.max(1, x.length) + 1e-30);
}

// ---------- first-order allpass helpers ----------
/** Phase delay (samples) of H(z) = (a + z^-1)/(1 + a z^-1) at radian freq w. */
export function allpassPhaseDelay(a: number, w: number): number {
  const nr = a + Math.cos(w), ni = -Math.sin(w);
  const dr = 1 + a * Math.cos(w), di = -a * Math.sin(w);
  const ph = Math.atan2(ni, nr) - Math.atan2(di, dr);
  return -ph / w;
}

/** Solve allpass coefficient so that its phase delay at w equals d (monotonic in a). */
function solveAllpass(d: number, w: number): number {
  let lo = -0.999, hi = 0.999; // delay decreases as a increases
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (allpassPhaseDelay(mid, w) > d) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Dispersion allpass coefficient approximating inharmonicity B (partial 8 stretch). */
function solveDispersion(B: number, P: number, w0: number): number {
  if (B <= 0) return 0;
  const target = Math.sqrt((1 + 64 * B) / (1 + B)); // f8 / (8 f1)
  const stretch = (a: number) => {
    const base = P - allpassPhaseDelay(a, w0);
    let w = 8 * w0;
    for (let i = 0; i < 50; i++) w = (2 * Math.PI * 8) / (base + allpassPhaseDelay(a, w));
    return w / (8 * w0);
  };
  let lo = -0.9, hi = 0; // a<0 -> delay decreasing with freq -> stretched partials
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (stretch(mid) > target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

// ---------- biquad ----------
import { biquad, type BiquadCoefs as Biquad } from '../../src/dsp/biquad.ts';
export { biquad };
export function applyBiquad(x: Float32Array, f: Biquad): Float32Array {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = f.b0 * x[i] + f.b1 * x1 + f.b2 * x2 - f.a1 * y1 - f.a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}

// ---------- Karplus-Strong ----------
export interface KsOptions {
  f0: number;
  sampleRate: number;
  duration: number; // seconds
  seed: number;
  decay?: number; // loop gain per period, 0.996..0.999
  pickPos?: number; // pick position comb, 0.1..0.3
  B?: number; // inharmonicity coefficient (approximate), default 1e-5
  lowpassHz?: number; // 2-pole output lowpass (body/pickup), default 5000
  peak?: number; // output peak amplitude, default 0.5
}

export function karplusStrong(o: KsOptions): Float32Array {
  const sr = o.sampleRate;
  const decay = o.decay ?? 0.997;
  const pickPos = o.pickPos ?? 0.2;
  const B = o.B ?? 1e-5;
  const rng = mulberry32(o.seed);
  const n = Math.round(o.duration * sr);
  const P = sr / o.f0; // required loop delay (samples)
  const w0 = (2 * Math.PI * o.f0) / sr;
  // loop = z^-N * loss(0.5 delay, linear phase) * dispersion allpass * tuning allpass
  const aD = solveDispersion(B, P, w0);
  const dD = allpassPhaseDelay(aD, w0);
  const rem = P - 0.5 - dD;
  const N = Math.floor(rem - 0.5);
  const aT = solveAllpass(rem - N, w0);
  if (N < 2) throw new Error('f0 too high for KS model');

  // excitation: zero-mean noise burst, pick-position comb, one-pole smoothing
  const exc = new Float64Array(N);
  for (let i = 0; i < N; i++) exc[i] = rng() * 2 - 1;
  const lag = Math.max(1, Math.round(pickPos * N));
  const combed = new Float64Array(N);
  for (let i = 0; i < N; i++) combed[i] = exc[i] - (i >= lag ? exc[i - lag] : 0);
  let mean = 0;
  for (let i = 0; i < N; i++) mean += combed[i];
  mean /= N;
  let lp = 0;
  for (let i = 0; i < N; i++) { lp = 0.5 * lp + 0.5 * (combed[i] - mean); combed[i] = lp; }

  const y = new Float64Array(n);
  let lossPrev = 0; // loss filter state
  let d1x = 0, d1y = 0; // dispersion allpass state
  let t1x = 0, t1y = 0; // tuning allpass state
  for (let i = 0; i < n; i++) {
    const delayed = i >= N ? y[i - N] : 0;
    // tuning allpass
    const t = aT * delayed + t1x - aT * t1y;
    t1x = delayed; t1y = t;
    // dispersion allpass
    const d = aD * t + d1x - aD * d1y;
    d1x = t; d1y = d;
    // loss: g * (0.5 x[n] + 0.5 x[n-1])
    const l = decay * 0.5 * (d + lossPrev);
    lossPrev = d;
    y[i] = l + (i < N ? combed[i] : 0);
  }
  const out = applyBiquad(Float32Array.from(y), biquad('lowpass', o.lowpassHz ?? 5000, Math.SQRT1_2, sr));
  let pk = 0;
  for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(out[i]));
  const g = (o.peak ?? 0.5) / (pk || 1);
  for (let i = 0; i < n; i++) out[i] *= g;
  return out;
}

// ---------- noise ----------
export function whiteNoise(n: number, rng: Rng): Float32Array {
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = gaussian(rng);
  return x;
}

/** Pink noise (Paul Kellet refined filter on white gaussian noise). */
export function pinkNoise(n: number, rng: Rng): Float32Array {
  const x = new Float32Array(n);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < n; i++) {
    const w = gaussian(rng);
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.016898;
    x[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
    b6 = w * 0.115926;
  }
  return x;
}

export interface NoiseOptions {
  snrDb: number;
  kind: 'white' | 'pink';
  seed: number;
  /** sample range of `clean` used as the signal-power reference (default: whole array) */
  refRange?: [number, number];
}

/** Adds noise scaled so that P(clean[ref]) / P(noise[ref]) = snrDb exactly. */
export function addNoise(clean: Float32Array, o: NoiseOptions): { mixed: Float32Array; noise: Float32Array } {
  const rng = mulberry32(o.seed);
  const raw = o.kind === 'white' ? whiteNoise(clean.length, rng) : pinkNoise(clean.length, rng);
  const [s, e] = o.refRange ?? [0, clean.length];
  const ps = powerDb(clean.subarray(s, e));
  const pn = powerDb(raw.subarray(s, e));
  const g = Math.pow(10, (ps - o.snrDb - pn) / 20);
  const noise = new Float32Array(clean.length);
  const mixed = new Float32Array(clean.length);
  for (let i = 0; i < clean.length; i++) {
    noise[i] = raw[i] * g;
    mixed[i] = clean[i] + noise[i];
  }
  return { mixed, noise };
}

// ---------- reverb (Schroeder: 4 parallel combs + 2 series allpasses) ----------
export interface ReverbOptions { sampleRate: number; rt60: number; wet: number; seed?: number }
export function reverb(x: Float32Array, o: ReverbOptions): Float32Array {
  const sr = o.sampleRate;
  const combMs = [29.7, 37.1, 41.1, 43.7];
  const wetSig = new Float64Array(x.length);
  for (const ms of combMs) {
    const D = Math.round((ms / 1000) * sr);
    const g = Math.pow(10, (-3 * D) / (o.rt60 * sr)); // -60 dB after rt60
    const buf = new Float64Array(x.length);
    for (let i = 0; i < x.length; i++) {
      buf[i] = x[i] + (i >= D ? g * buf[i - D] : 0);
      wetSig[i] += buf[i] / combMs.length;
    }
  }
  for (const [ms, g] of [[5.0, 0.7], [1.7, 0.7]] as const) {
    const D = Math.round((ms / 1000) * sr);
    const inp = Float64Array.from(wetSig);
    for (let i = 0; i < x.length; i++) {
      const xd = i >= D ? inp[i - D] : 0;
      const yd = i >= D ? wetSig[i - D] : 0;
      wetSig[i] = -g * inp[i] + xd + g * yd;
    }
  }
  const y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) y[i] = (1 - o.wet) * x[i] + o.wet * wetSig[i];
  return y;
}

/** Rough phone-mic approximation: HPF 120 Hz, presence +3 dB @3 kHz, LPF 12 kHz. */
export function micFilter(x: Float32Array, sr: number): Float32Array {
  let y = applyBiquad(x, biquad('highpass', 120, Math.SQRT1_2, sr));
  y = applyBiquad(y, biquad('peaking', 3000, 1, sr, 3));
  y = applyBiquad(y, biquad('lowpass', Math.min(12000, sr * 0.45), Math.SQRT1_2, sr));
  return y;
}

/** Scale to a target RMS level in dBFS. */
export function scaleToDbfs(x: Float32Array, dbfs: number): Float32Array {
  const g = Math.pow(10, (dbfs - powerDb(x)) / 20);
  return x.map((v) => v * g);
}
