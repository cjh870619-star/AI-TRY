import { describe, it, expect } from 'vitest';
import {
  mulberry32,
  karplusStrong,
  addNoise,
  pinkNoise,
  whiteNoise,
  reverb,
  micFilter,
  powerDb,
  openStringHz,
} from '../gen/index.ts';
import { estimateF0Fft, bandPowerDb } from '../gen/analysis.ts';

const cents = (a: number, b: number) => 1200 * Math.log2(a / b);

describe('PRNG', () => {
  it('is deterministic for a seed and differs across seeds', () => {
    const a = mulberry32(42), b = mulberry32(42), c = mulberry32(43);
    const va = [a(), a(), a()], vb = [b(), b(), b()], vc = [c(), c(), c()];
    expect(va).toEqual(vb);
    expect(va).not.toEqual(vc);
    for (const v of va) expect(v >= 0 && v < 1).toBe(true);
  });
});

describe('Karplus-Strong string model f0 accuracy (2^18 FFT + interpolation)', () => {
  const strings = ['G3', 'G4', 'C4', 'E4', 'A4'] as const;
  const offsets = [-50, -23, 0, 17, 50];
  for (const sr of [44100, 48000]) {
    for (const s of strings) {
      it(`${s} @${sr}: estimated f0 within ±0.5 cent`, () => {
        for (const off of offsets) {
          for (const seed of [1, 2]) {
            const f0 = openStringHz(s, 440) * Math.pow(2, off / 1200);
            const x = karplusStrong({ f0, sampleRate: sr, duration: 1.5, seed });
            const est = estimateF0Fft(x, sr, f0);
            expect(Math.abs(cents(est, f0))).toBeLessThanOrEqual(0.5);
          }
        }
      });
    }
  }

  it('parameters (decay, pick position, inharmonicity) keep f0 within ±0.5 cent', () => {
    const sr = 48000;
    const f0 = 329.63 * Math.pow(2, 33 / 1200);
    for (const decay of [0.996, 0.999]) {
      for (const pickPos of [0.1, 0.3]) {
        for (const B of [0, 1e-5]) {
          const x = karplusStrong({ f0, sampleRate: sr, duration: 1.5, seed: 7, decay, pickPos, B });
          expect(Math.abs(cents(estimateF0Fft(x, sr, f0), f0))).toBeLessThanOrEqual(0.5);
        }
      }
    }
  });

  it('produces a decaying, non-silent signal without NaN', () => {
    const x = karplusStrong({ f0: 440, sampleRate: 48000, duration: 1.5, seed: 3 });
    expect(x.every((v) => Number.isFinite(v))).toBe(true);
    const first = powerDb(x.subarray(0, 4800));
    const last = powerDb(x.subarray(x.length - 4800));
    expect(first).toBeGreaterThan(-40);
    expect(last).toBeLessThan(first - 3);
  });

  it('same seed gives identical output', () => {
    const a = karplusStrong({ f0: 392, sampleRate: 44100, duration: 0.5, seed: 11 });
    const b = karplusStrong({ f0: 392, sampleRate: 44100, duration: 0.5, seed: 11 });
    expect(Array.from(a)).toEqual(Array.from(b));
  });
});

describe('noise at specified SNR', () => {
  for (const kind of ['white', 'pink'] as const) {
    for (const snr of [30, 20, 10]) {
      it(`${kind} noise SNR ${snr} dB within ±0.5 dB`, () => {
        const sr = 48000;
        const clean = karplusStrong({ f0: 261.63, sampleRate: sr, duration: 1.5, seed: 5 });
        const { mixed, noise } = addNoise(clean, { snrDb: snr, kind, seed: 9 });
        // measured from the mixture: residual = mixed - clean
        const resid = new Float32Array(mixed.length);
        for (let i = 0; i < mixed.length; i++) resid[i] = mixed[i] - clean[i];
        const measured = powerDb(clean) - powerDb(resid);
        expect(Math.abs(measured - snr)).toBeLessThanOrEqual(0.5);
        expect(noise.length).toBe(clean.length);
      });
    }
  }

  it('pink noise has about -3 dB/octave slope, white is flat', () => {
    const sr = 48000;
    const n = 1 << 18;
    const p = pinkNoise(n, mulberry32(1));
    const w = whiteNoise(n, mulberry32(1));
    const pSlope = bandPowerDb(p, sr, 1000, 2000) - bandPowerDb(p, sr, 500, 1000);
    const wSlope = bandPowerDb(w, sr, 1000, 2000) - bandPowerDb(w, sr, 500, 1000);
    // band power over octave: pink = equal energy per octave (0 dB), white = +3 dB per octave
    expect(Math.abs(pSlope)).toBeLessThan(1);
    expect(Math.abs(wSlope - 3)).toBeLessThan(1);
  });
});

describe('reverb and mic filter', () => {
  it('reverb lengthens the tail and keeps f0', () => {
    const sr = 48000;
    const x = new Float32Array(sr * 2);
    x.set(karplusStrong({ f0: 440, sampleRate: sr, duration: 0.3, seed: 1, decay: 0.99 }));
    const y = reverb(x, { sampleRate: sr, rt60: 0.6, wet: 0.5, seed: 2 });
    const tailDry = powerDb(x.subarray(Math.round(sr * 0.5), Math.round(sr * 0.7)));
    const tailWet = powerDb(y.subarray(Math.round(sr * 0.5), Math.round(sr * 0.7)));
    expect(tailWet).toBeGreaterThan(tailDry + 10);
    expect(y.every((v) => Number.isFinite(v))).toBe(true);
  });

  it('mic filter attenuates low frequencies (<80 Hz) and keeps 1 kHz', () => {
    const sr = 48000;
    const n = sr;
    const lo = new Float32Array(n), mid = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      lo[i] = Math.sin((2 * Math.PI * 50 * i) / sr);
      mid[i] = Math.sin((2 * Math.PI * 1000 * i) / sr);
    }
    const lo2 = micFilter(lo, sr), mid2 = micFilter(mid, sr);
    expect(powerDb(lo2.subarray(sr / 2)) - powerDb(lo.subarray(sr / 2))).toBeLessThan(-6);
    expect(Math.abs(powerDb(mid2.subarray(sr / 2)) - powerDb(mid.subarray(sr / 2)))).toBeLessThan(3);
  });
});
