import { describe, it, expect } from 'vitest';
import { combCancel } from '../../src/dsp/comb.ts';
import { yinFrame } from '../../src/dsp/pitch.ts';
import { karplusStrong } from '../gen/index.ts';

const db = (x: Float32Array, a: number) => { let s = 0; for (let i = a; i < x.length; i++) s += x[i] * x[i]; return 10 * Math.log10(s / (x.length - a)); };

describe('combCancel', () => {
  it('removes a harmonic tone by > 30 dB (unfiltered, B=1e-5) and keeps another note detectable at its exact pitch', () => {
    const sr = 48000;
    const c = karplusStrong({ f0: 261.63 * Math.pow(2, 7 / 1200), sampleRate: sr, duration: 0.3, seed: 1, decay: 0.998 });
    const e = karplusStrong({ f0: 329.63 * Math.pow(2, 12 / 1200), sampleRate: sr, duration: 0.3, seed: 2, decay: 0.998 });
    const L = 4096, off = 4000;
    const onlyC = c.slice(off, off + L);
    const y = new Float32Array(L);
    combCancel(onlyC, y, sr, 261.63 * Math.pow(2, 7 / 1200));
    expect(db(y, 400) - db(onlyC, 400)).toBeLessThan(-30);
    const mix = new Float32Array(L);
    for (let i = 0; i < L; i++) mix[i] = 2 * c[off + i] + 0.5 * e[off + i]; // E is 12 dB below C
    combCancel(mix, y, sr, 261.63 * Math.pow(2, 7 / 1200));
    const r = yinFrame(y.subarray(400), sr, { fMin: 140, fMax: 1100 });
    expect(Math.abs(1200 * Math.log2(r.frequency! / (329.63 * Math.pow(2, 12 / 1200))))).toBeLessThan(1);
  });
});
