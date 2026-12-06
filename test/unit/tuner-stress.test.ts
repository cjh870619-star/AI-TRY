import { describe, it, expect } from 'vitest';
import { runScenario, type Scenario } from '../bench/tuner-stress.ts';
import { createTuner } from '../../src/dsp/tuner.ts';

const base = { snr: null, sr: 48000, seed: 101 } as const;
const qaSeq: Scenario = { ...base, id: 'qa G4+6>C4-9>E4+11 0.6s', set: 'seq3', tuning: 'standard', target: 2,
  plucks: [{ s: 'G4', cents: 6, t: 0, gainDb: 0 }, { s: 'C4', cents: -9, t: 0.6, gainDb: 0 }, { s: 'E4', cents: 11, t: 1.2, gainDb: 0 }] };
const qaFast: Scenario = { ...qaSeq, id: 'qa 0.35s', plucks: [{ s: 'G4', cents: 6, t: 0, gainDb: 0 }, { s: 'C4', cents: -9, t: 0.35, gainDb: 0 }, { s: 'E4', cents: 11, t: 0.7, gainDb: 0 }] };
const qaCEA: Scenario = { ...base, id: 'qa C4+6>E4-9>A4+11 0.5s', set: 'seq3', tuning: 'standard', target: 2,
  plucks: [{ s: 'C4', cents: 6, t: 0, gainDb: 0 }, { s: 'E4', cents: -9, t: 0.5, gainDb: 0 }, { s: 'A4', cents: 11, t: 1.0, gainDb: 0 }] };
const strum: Scenario = { ...base, id: 'strum -12dB > E4-7', set: 'strum', tuning: 'standard', target: 4,
  plucks: [{ s: 'G4', cents: 0, t: 0, gainDb: -12 }, { s: 'C4', cents: 0, t: 0.012, gainDb: -12 }, { s: 'E4', cents: 0, t: 0.024, gainDb: -12 }, { s: 'A4', cents: 0, t: 0.036, gainDb: -12 }, { s: 'E4', cents: -7, t: 0.6, gainDb: 0 }] };
const loud: Scenario = { ...base, id: 'loud G4>C4 +6dB', set: 'loud', tuning: 'standard', target: 1, prevRelDb: 6,
  plucks: [{ s: 'G4', cents: 5, t: 0, gainDb: 0 }, { s: 'C4', cents: -12, t: 0.6, gainDb: 0 }] };
const loud0: Scenario = { ...loud, id: 'loud C4>E4 0dB', prevRelDb: 0, plucks: [{ s: 'C4', cents: 5, t: 0, gainDb: 0 }, { s: 'E4', cents: 14, t: 0.7, gainDb: 0 }] };
const lowG: Scenario = { ...base, id: 'lowG A4>E4>G3', set: 'seq3', tuning: 'lowG', target: 2,
  plucks: [{ s: 'A4', cents: 0, t: 0, gainDb: 0 }, { s: 'E4', cents: 10, t: 0.4, gainDb: 0 }, { s: 'G3', cents: -15, t: 0.8, gainDb: 0 }] };

describe('auto mode never shows a wrong string or a false "far" reading (QA r2 신1·신2)', () => {
  for (const sc of [qaSeq, qaFast, qaCEA, strum, loud, loud0, lowG]) {
    it(sc.id, () => {
      const r = runScenario(sc).auto;
      expect(r.wrongShown).toEqual([]);
      expect(r.wrong + r.far).toBe(0);
      // when the right string is shown it must be within ±3 cents (no "in tune" lie)
      for (const e of r.errs) expect(e).toBeLessThanOrEqual(3);
    });
  }
});

describe('locked-string mode finds the locked string regardless of the other strings', () => {
  for (const sc of [qaSeq, qaFast, qaCEA, strum, loud, loud0, lowG]) {
    it(sc.id, () => {
      const r = runScenario(sc).locked;
      expect(r.responseSec).not.toBeNull();
      expect(r.responseSec!).toBeLessThanOrEqual(0.3);
      expect(r.correct / r.frames).toBeGreaterThanOrEqual(0.95);
      for (const e of r.errs) expect(e).toBeLessThanOrEqual(3);
    });
  }
  it('API: setLockedString / getLockedString, null unlocks', () => {
    const t = createTuner({ sampleRate: 48000, tuning: 'standard' });
    t.setLockedString(2);
    expect(t.getLockedString()).toBe(2);
    t.setLockedString(null);
    expect(t.getLockedString()).toBeNull();
    expect(() => t.setLockedString(5)).toThrow();
  });
});
