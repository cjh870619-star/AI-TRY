import { describe, it, expect } from 'vitest';
import { createTuner, type TunerResult } from '../../src/dsp/tuner.ts';
import { yinFrame } from '../../src/dsp/pitch.ts';
import { karplusStrong, addNoise, mulberry32, whiteNoise, openStringHz } from '../gen/index.ts';

function sine(f: number, sr: number, sec: number, amp = 0.3): Float32Array {
  const x = new Float32Array(Math.round(sr * sec));
  for (let i = 0; i < x.length; i++) x[i] = amp * Math.sin((2 * Math.PI * f * i) / sr);
  return x;
}

function feed(tuner: ReturnType<typeof createTuner>, x: Float32Array, block = 128): TunerResult[] {
  const out: TunerResult[] = [];
  for (let i = 0; i < x.length; i += block) {
    const r = tuner.push(x.subarray(i, Math.min(x.length, i + block)));
    if (r) out.push(r);
  }
  return out;
}

const cents = (a: number, b: number) => 1200 * Math.log2(a / b);

describe('yinFrame (single frame estimator)', () => {
  it('estimates a pure sine within 0.5 cent', () => {
    for (const sr of [44100, 48000]) {
      for (const f of [196, 261.63, 392, 440, 523.25]) {
        const x = sine(f, sr, 0.1);
        const r = yinFrame(x.subarray(0, 2048), sr, { fMin: 80, fMax: 1100 });
        expect(r.frequency).not.toBeNull();
        expect(Math.abs(cents(r.frequency!, f))).toBeLessThan(0.5);
        expect(r.aperiodicity).toBeLessThan(0.05);
      }
    }
  });

  it('reports high aperiodicity for white noise', () => {
    const x = whiteNoise(2048, mulberry32(3));
    const r = yinFrame(x, 48000, { fMin: 80, fMax: 1100 });
    expect(r.aperiodicity).toBeGreaterThan(0.2);
  });
});

describe('createTuner streaming API', () => {
  it('returns null until a frame is ready, then results; arbitrary block sizes work', () => {
    const t = createTuner({ sampleRate: 48000, tuning: 'standard', a4: 440 });
    expect(t.push(new Float32Array(128))).toBeNull();
    const res = feed(t, sine(440, 48000, 1), 100);
    expect(res.length).toBeGreaterThan(10);
  });

  it('A4 +7 cents Karplus-Strong -> string A, +7 ±1 cents, status high', () => {
    const sr = 48000;
    const f = 440 * Math.pow(2, 7 / 1200);
    const t = createTuner({ sampleRate: sr, tuning: 'standard', a4: 440 });
    const res = feed(t, karplusStrong({ f0: f, sampleRate: sr, duration: 1.5, seed: 1 }));
    const late = res.filter((r) => r.time > 0.3 && r.time < 1.5);
    expect(late.length).toBeGreaterThan(5);
    for (const r of late) {
      expect(r.string?.name).toBe('A');
      expect(Math.abs((r.cents ?? 99) - 7)).toBeLessThanOrEqual(1);
      expect(r.status).toBe('high');
    }
  });

  it('low-G tuning identifies G3 and standard tuning maps 392 Hz to G4', () => {
    const sr = 44100;
    const tl = createTuner({ sampleRate: sr, tuning: 'lowG', a4: 440 });
    const rl = feed(tl, karplusStrong({ f0: openStringHz('G3'), sampleRate: sr, duration: 1, seed: 2 })).at(-1)!;
    expect(rl.string?.label).toBe('G3');
    expect(Math.abs(rl.cents!)).toBeLessThan(1);
    const ts = createTuner({ sampleRate: sr, tuning: 'standard', a4: 440 });
    const rs = feed(ts, karplusStrong({ f0: 392, sampleRate: sr, duration: 1, seed: 2 })).at(-1)!;
    expect(rs.string?.label).toBe('G4');
  });

  it('respects reference a4 (442 Hz)', () => {
    const sr = 48000;
    const t = createTuner({ sampleRate: sr, tuning: 'standard', a4: 442 });
    const r = feed(t, sine(442, sr, 0.8)).at(-1)!;
    expect(r.string?.name).toBe('A');
    expect(Math.abs(r.cents!)).toBeLessThan(0.5);
    expect(r.status).toBe('ok');
  });

  it('silence and noise -> status none, never a pitch', () => {
    const sr = 48000;
    const t = createTuner({ sampleRate: sr, tuning: 'standard', a4: 440 });
    const silent = feed(t, new Float32Array(sr * 2));
    expect(silent.every((r) => r.status === 'none' && r.frequency === null)).toBe(true);
    const noisy = feed(t, whiteNoise(sr * 3, mulberry32(5)).map((v) => v * 0.05));
    expect(noisy.every((r) => r.status === 'none')).toBe(true);
  });

  it('far from any string (> 50 cents) -> status far with semitone offset', () => {
    const sr = 48000;
    const t = createTuner({ sampleRate: sr, tuning: 'standard', a4: 440 });
    // D4 sits 200 cents from both C4 and E4
    const d4 = 440 * Math.pow(2, -7 / 12);
    const r = feed(t, sine(d4, sr, 0.8)).at(-1)!;
    expect(r.status).toBe('far');
    expect(Math.abs(r.semitones!)).toBe(2);
  });

  it('holds the last stable value for 0.8 s after the signal stops, then none', () => {
    const sr = 48000;
    const t = createTuner({ sampleRate: sr, tuning: 'standard', a4: 440 });
    feed(t, sine(440, sr, 0.6));
    const after = feed(t, new Float32Array(Math.round(sr * 1.2)));
    // after the analysis frame (~43 ms) no longer contains the tone, the value is held
    const held = after.filter((r) => r.time - 0.6 > 0.2 && r.time - 0.6 < 0.75);
    const gone = after.filter((r) => r.time - 0.6 > 0.95);
    expect(held.every((r) => r.held && r.string?.name === 'A')).toBe(true);
    expect(gone.length).toBeGreaterThan(0);
    expect(gone.every((r) => r.status === 'none' && !r.held)).toBe(true);
  });

  it('inTune becomes true only after staying within ±3 cents for 0.5 s', () => {
    const sr = 48000;
    const t = createTuner({ sampleRate: sr, tuning: 'standard', a4: 440 });
    const res = feed(t, sine(440 * Math.pow(2, 1 / 1200), sr, 1.2));
    const firstOk = res.find((r) => r.status === 'ok')!;
    const firstInTune = res.find((r) => r.inTune)!;
    expect(firstInTune.time - firstOk.time).toBeGreaterThanOrEqual(0.5 - 1e-6);
    expect(firstInTune.time - firstOk.time).toBeLessThan(0.56);
  });

  it('string change needs 2 consecutive frames (single-frame glitch ignored)', () => {
    const sr = 48000;
    const t = createTuner({ sampleRate: sr, tuning: 'standard', a4: 440 });
    feed(t, sine(440, sr, 0.5));
    const r1 = feed(t, sine(329.63, sr, 0.5));
    // switches eventually, never flips back and forth
    // frames without a reading ('unsure' while both tones are in the frame) are not string changes
    const names = r1.map((r) => r.string?.name).filter((n) => n !== undefined);
    expect(names.at(-1)).toBe('E');
    let changes = 0;
    for (let i = 1; i < names.length; i++) if (names[i] !== names[i - 1]) changes++;
    expect(changes).toBe(1);
  });

  it('SNR 20 dB white noise: A4 within ±3 cents after 0.3 s', () => {
    const sr = 44100;
    const clean = karplusStrong({ f0: 440, sampleRate: sr, duration: 1.5, seed: 4 });
    const { mixed } = addNoise(clean, { snrDb: 20, kind: 'white', seed: 4 });
    const t = createTuner({ sampleRate: sr, tuning: 'standard', a4: 440 });
    const late = feed(t, mixed).filter((r) => r.time > 0.3 && r.time < 1.5);
    for (const r of late) expect(Math.abs(r.cents!)).toBeLessThanOrEqual(3);
  });

  it('harmonic jump without a new pluck (octave error in a decaying tail) is not displayed', () => {
    const sr = 48000;
    const t = createTuner({ sampleRate: sr, tuning: 'standard', a4: 440 });
    // A4 at -26 dBFS, then (no onset, slightly quieter) the 2nd harmonic only.
    // 50 ms crossfade with continuous phase so that the change itself makes no click (no new pluck).
    const n = Math.round(sr * 1.6), xf = Math.round(sr * 0.05), t0 = Math.round(sr * 0.8);
    const x = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const w = Math.min(1, Math.max(0, (i - t0) / xf));
      x[i] = (1 - w) * 0.07 * Math.sin((2 * Math.PI * 440 * i) / sr) + w * 0.05 * Math.sin((2 * Math.PI * 880 * i) / sr);
    }
    feed(t, x.subarray(0, t0));
    const after = feed(t, x.subarray(t0));
    for (const r of after) {
      if (r.status !== 'none') expect(Math.abs(r.cents!)).toBeLessThan(5); // held A4 value only
      expect(r.status).not.toBe('far');
    }
  });

  it('a new pluck at a harmonic ratio (G4 -> C4, 2:3) switches string within 0.3 s', () => {
    const sr = 48000;
    const t = createTuner({ sampleRate: sr, tuning: 'standard', a4: 440 });
    const g = karplusStrong({ f0: 392, sampleRate: sr, duration: 1.0, seed: 3, peak: 0.5 });
    const c = karplusStrong({ f0: 261.63, sampleRate: sr, duration: 1.0, seed: 4, peak: 0.5 });
    feed(t, g);
    const res = feed(t, c);
    const firstC = res.find((r) => r.string?.name === 'C' && Math.abs(r.cents!) < 3);
    expect(firstC).toBeDefined();
    expect(firstC!.time - 1.0).toBeLessThan(0.3);
  });
});

