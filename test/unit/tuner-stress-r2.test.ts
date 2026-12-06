// Regression clips from the round-2 evaluation runs (seeds 31-33 and 41-43, 14_dev_A 7장).
// Those seeds are retired from evaluation; the clips below are kept as tuning (development) data.
import { describe, it, expect } from 'vitest';
import { runScenario, type Scenario } from '../bench/tuner-stress.ts';

const S = (o: Omit<Scenario, 'id'> & { id?: string }, id: string): Scenario => ({ ...o, id }) as Scenario;
const P = (s: string, cents: number, t: number, gainDb: number) => ({ s, cents, t, gainDb }) as Scenario['plucks'][number];

const cases: Scenario[] = [
  // P1: the strum left no display; the new pluck was shown, then the still-armed onset 'switched' to a strum leftover (C4)
  S({ set: 'strum', tuning: 'standard', snr: null, seed: 32, sr: 48000, target: 4,
    plucks: [P('G4', 6, 0, -12), P('C4', -11, 0.010991208355873824, -12), P('E4', 4, 0.021982416711747648, -12), P('A4', 14, 0.03297362506762147, -12), P('E4', 30, 0.8780190675519406, 0)] }, 'P1 strum(-12) > E4+30 (s32)'),
  S({ set: 'strum', tuning: 'standard', snr: 20, seed: 32, sr: 44100, target: 4,
    plucks: [P('G4', 17, 0, -6), P('C4', -14, 0.01724980107974261, -6), P('E4', -20, 0.03449960215948522, -6), P('A4', -5, 0.05174940323922783, -6), P('E4', 25, 0.9048517273738981, 0)] }, 'P1 strum(-6) > E4+25 SNR20 (s32)'),
  // P1b: a new pluck (G4, a fifth above the ringing C4) was taken for a re-pluck of C4
  S({ set: 'seq3', tuning: 'standard', snr: null, seed: 33, sr: 44100, target: 2,
    plucks: [P('C4', -6, 0, 2.43876571347937), P('E4', 14, 0.6, -0.5028797588311136), P('G4', 28, 1.2, 2.7413628017529845)] }, 'P1b C4>E4>G4+28 0.6 s (s33)'),
  // P2: octave-up candidate (A5) after cancelling the ringing notes
  S({ set: 'seq3', tuning: 'standard', snr: null, seed: 33, sr: 48000, target: 2,
    plucks: [P('C4', 9, 0, -1.344739865977317), P('G4', 0, 0.35, 2.803013219498098), P('A4', -9, 0.7, 2.0797251407057047)] }, 'P2 C4>G4>A4-9 0.35 s (s33)'),
  S({ set: 'seq3', tuning: 'lowG', snr: null, seed: 33, sr: 48000, target: 2,
    plucks: [P('C4', -1, 0, -0.4995901524089277), P('G3', -6, 0.35, -2.6944181104190648), P('A4', -25, 0.7, 2.3571260939352214)] }, 'P2 lowG C4>G3>A4-25 0.35 s (s33)'),
  // P2 (second run, seeds 41-43): C5 candidate (an octave above the new C4, below the first octave limit) shown as 'A +291 c'
  S({ set: 'seq3', tuning: 'standard', snr: 20, seed: 42, sr: 44100, target: 2,
    plucks: [P('G4', -13, 0, -0.716958537697792), P('A4', -11, 0.6, 2.360002648551017), P('C4', -7, 1.2, -2.0706818159669638)] }, 'P2b G4>A4>C4-7 0.6 s SNR20 (s42)'),
  S({ set: 'seq3', tuning: 'standard', snr: 20, seed: 42, sr: 44100, target: 2,
    plucks: [P('A4', -8, 0, 1.0185024943202734), P('G4', -14, 0.6, 1.740013289730996), P('C4', 13, 1.2, -1.4991708090528846)] }, 'P2b A4>G4>C4+13 0.6 s SNR20 (s42)'),
  // P3: an older string that never was the plucked one appears once the plucked string fades
  S({ set: 'strum', tuning: 'standard', snr: null, seed: 33, sr: 44100, target: 4,
    plucks: [P('G4', -10, 0, -6), P('C4', -17, 0.009024081469513476, -6), P('E4', 19, 0.018048162939026953, -6), P('A4', -4, 0.02707224440854043, -6), P('A4', -22, 0.8219511559233069, 0)] }, 'P3 strum(-6) > A4-22 (s33)'),
  S({ set: 'loud', tuning: 'standard', snr: 20, seed: 32, sr: 48000, target: 1, prevRelDb: 6,
    plucks: [P('G4', 12, 0, 0), P('A4', -16, 0.6762227156199515, 0)] }, 'P3 G4 +6 dB > A4-16 SNR20 (s32)'),
];

describe('auto mode: no wrong string after the target pluck (round-2 evaluation failures)', () => {
  for (const sc of cases) {
    it(sc.id, () => {
      const r = runScenario(sc).auto;
      expect(r.wrongShown).toEqual([]);
      expect(r.wrong + r.far).toBe(0);
    });
  }
});

describe('single pluck after an early octave-up "settling" candidate (regression of the first fix attempt)', () => {
  it('E4 +21 c, 48 kHz, train seed 1: value shown for the whole 0.3-1.5 s window', async () => {
    const { createTuner } = await import('../../src/dsp/tuner.ts');
    const { karplusStrong, mulberry32, openStringHz } = await import('../gen/index.ts');
    const sr = 48000, seed = 1, f0 = openStringHz('E4', 440) * Math.pow(2, 21 / 1200);
    const rng = mulberry32(seed * 7919 + Math.round(f0 * 100) + sr);
    const decay = 0.996 + rng() * 0.003, pickPos = 0.1 + rng() * 0.2;
    const tone = karplusStrong({ f0, sampleRate: sr, duration: 1.6, seed: seed * 1000 + Math.round(f0), decay, pickPos, B: 1e-5 });
    const lead = Math.round(0.3 * sr), x = new Float32Array(lead + tone.length);
    x.set(tone, lead);
    const t = createTuner({ sampleRate: sr, tuning: 'standard', a4: 440 });
    let missing = 0, frames = 0;
    for (let i = 0; i < x.length; i += 128) {
      const r = t.push(x.subarray(i, i + 128));
      if (!r || r.time - 0.3 < 0.3 || r.time - 0.3 > 1.5) continue;
      frames++;
      if (r.string?.label !== 'E4' || r.cents === null || Math.abs(r.cents - 21) > 3) missing++;
    }
    expect(frames).toBeGreaterThan(50);
    expect(missing).toBe(0);
  });
});
