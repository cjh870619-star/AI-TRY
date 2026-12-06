import { describe, it, expect } from 'vitest';
import { runSwitchClip } from '../bench/tuner-switch.ts';
import { createTuner } from '../../src/dsp/tuner.ts';
import { karplusStrong } from '../gen/index.ts';

describe('string switch while the previous string still rings', () => {
  const cases = [
    ['standard', 'C4', 'E4'], ['standard', 'E4', 'A4'], ['standard', 'G4', 'C4'], ['standard', 'A4', 'E4'], ['lowG', 'G3', 'C4'],
  ] as const;
  for (const [tuning, a, b] of cases) {
    it(`${tuning} ${a}->${b} with previous string at -6 dB: response <= 0.3 s, correct string >= 95 %`, () => {
      const r = runSwitchClip(tuning, a, b, -6, null, 101, 48000);
      expect(r.responseSec).not.toBeNull();
      expect(r.responseSec!).toBeLessThanOrEqual(0.3);
      expect(r.correctFrames / r.frames).toBeGreaterThanOrEqual(0.95);
    });
  }

  it('C -> E -> C again (re-pluck of the ringing background string) shows C', () => {
    const sr = 48000;
    const t = createTuner({ sampleRate: sr, tuning: 'standard', a4: 440 });
    const c1 = karplusStrong({ f0: 261.63, sampleRate: sr, duration: 3, seed: 1, decay: 0.999, peak: 0.3 });
    const e = karplusStrong({ f0: 329.63, sampleRate: sr, duration: 2, seed: 2, decay: 0.999, peak: 0.5 });
    const c2 = karplusStrong({ f0: 261.63, sampleRate: sr, duration: 1, seed: 3, decay: 0.999, peak: 0.6 });
    const x = new Float32Array(sr * 3);
    for (let i = 0; i < x.length; i++) {
      x[i] = c1[i] + (i >= sr ? e[i - sr] : 0) + (i >= 2 * sr ? c2[i - 2 * sr] : 0);
    }
    const names: [number, string][] = [];
    for (let i = 0; i < x.length; i += 128) {
      const r = t.push(x.subarray(i, i + 128));
      if (r) names.push([r.time, r.string?.name ?? '-']);
    }
    const at = (a: number, b: number) => names.filter(([tt]) => tt > a && tt < b).map(([, n]) => n);
    expect(at(0.5, 0.95).every((n) => n === 'C')).toBe(true);
    expect(at(1.3, 1.95).every((n) => n === 'E')).toBe(true);
    expect(at(2.3, 2.95).every((n) => n === 'C')).toBe(true);
  });

  it('re-plucking the same string does not create a phantom switch', () => {
    const sr = 48000;
    const t = createTuner({ sampleRate: sr, tuning: 'standard', a4: 440 });
    const a1 = karplusStrong({ f0: 440, sampleRate: sr, duration: 2, seed: 1, decay: 0.999, peak: 0.3 });
    const a2 = karplusStrong({ f0: 440 * Math.pow(2, 4 / 1200), sampleRate: sr, duration: 1, seed: 2, decay: 0.999, peak: 0.5 });
    const x = new Float32Array(sr * 2);
    for (let i = 0; i < x.length; i++) x[i] = a1[i] + (i >= sr ? a2[i - sr] : 0);
    const shown = new Set<string>();
    for (let i = 0; i < x.length; i += 128) {
      const r = t.push(x.subarray(i, i + 128));
      if (r && r.time > 0.3 && r.string) shown.add(r.string.name);
    }
    expect([...shown]).toEqual(['A']);
  });
});
