import { describe, it, expect } from 'vitest';
import {
  measureNoiseFloor, measureStringPlucks, measureLatencyLoopback, measureLatencyTap, buildCalibration, defaultCalibration,
} from '../../src/dsp/eval/calibration.ts';
import { karplusStrong, addNoise, micFilter } from '../gen/index.ts';
import { loopbackRecording, midiHz } from '../gen/strum.ts';

const cents = (a: number, b: number) => 1200 * Math.log2(a / b);

function twoPlucks(f0: number, sr: number, seed: number, snr = 30): Float32Array {
  const lead = Math.round(0.4 * sr);
  const a = karplusStrong({ f0, sampleRate: sr, duration: 1.4, seed, decay: 0.997, pickPos: 0.17 });
  const b = karplusStrong({ f0, sampleRate: sr, duration: 1.4, seed: seed + 1, decay: 0.998, pickPos: 0.23 });
  const x = new Float32Array(lead + a.length + Math.round(0.3 * sr) + b.length);
  x.set(a, lead);
  const off = lead + a.length + Math.round(0.3 * sr);
  for (let i = 0; i < b.length; i++) x[off + i] += 0.7 * b[i];
  return micFilter(addNoise(x, { snrDb: snr, kind: 'pink', seed: seed + 5, refRange: [lead, lead + a.length] }).mixed, sr);
}

describe('P3-1 보정', () => {
  it('줄별 f0 ±1센트 (표준·로우G, 44.1/48k, 디튠 -13~+9센트)', () => {
    const cases: [number, number, number][] = [
      [67, 7, 48000], [60, -13, 44100], [64, 3, 48000], [69, 9, 44100], [55, -4, 48000],
    ];
    for (const [m, dc, sr] of cases) {
      const truth = midiHz(m) * Math.pow(2, dc / 1200);
      const res = measureStringPlucks(twoPlucks(truth, sr, m * 10 + sr / 1000), sr, midiHz(m));
      expect(res.plucks.length).toBe(2);
      expect(Math.abs(cents(res.string.f0, truth))).toBeLessThan(1);
      expect(res.string.harmonicRatios.length).toBe(6);
      expect(res.string.harmonicRatios[0]).toBe(1);
      expect(Math.abs(res.centsFromNominal - dc)).toBeLessThan(1);
    }
  });

  it('잡음 바닥: 백색 잡음 PSD가 평평하고 RMS가 맞다', () => {
    const sr = 48000;
    const x = new Float32Array(2 * sr);
    let s = 1;
    for (let i = 0; i < x.length; i++) { s = (s * 16807) % 2147483647; x[i] = ((s / 2147483647) * 2 - 1) * 0.01; }
    const nf = measureNoiseFloor(x, sr);
    expect(nf.noiseFftSize).toBe(8192);
    expect(Math.abs(nf.noiseRmsDb - 20 * Math.log10(0.01 / Math.sqrt(3)))).toBeLessThan(0.5);
    const a = nf.noiseFloorDb[200], b = nf.noiseFloorDb[2000];
    expect(Math.abs(a - b)).toBeLessThan(2);
  });

  it('루프백 지연 120ms → 120±5ms (44.1/48k, 시드 3)', () => {
    for (const sr of [44100, 48000]) for (const seed of [1, 2, 3]) {
      const clicks = Array.from({ length: 8 }, (_, i) => 0.5 + i * 0.5);
      const { input, template } = loopbackRecording(sr, clicks, 0.12, 5, seed);
      const r = measureLatencyLoopback(input, template, clicks, sr);
      expect(r.ok).toBe(true);
      expect(Math.abs(r.latencyMs - 120)).toBeLessThanOrEqual(5);
    }
  });

  it('루프백 실패: 클릭이 안 들어오면 ok=false', () => {
    const sr = 48000;
    const clicks = Array.from({ length: 8 }, (_, i) => 0.5 + i * 0.5);
    const x = new Float32Array(5 * sr);
    let s = 3;
    for (let i = 0; i < x.length; i++) { s = (s * 16807) % 2147483647; x[i] = ((s / 2147483647) * 2 - 1) * 0.01; }
    const { template } = loopbackRecording(sr, clicks, 0.12, 5, 1);
    expect(measureLatencyLoopback(x, template, clicks, sr).ok).toBe(false);
  });

  it('탭 지연: 중앙값, 표준편차 >15ms면 실패', () => {
    const clicks = [1, 2, 3, 4, 5, 6, 7, 8];
    const taps = clicks.map((c, i) => c + 0.1 + (i % 2 ? 0.004 : -0.004));
    const r = measureLatencyTap(taps, clicks);
    expect(r.ok).toBe(true);
    expect(Math.abs(r.latencyMs - 100)).toBeLessThan(1);
    const bad = clicks.map((c, i) => c + 0.1 + (i % 2 ? 0.04 : -0.04));
    expect(measureLatencyTap(bad, clicks).ok).toBe(false);
  });

  it('buildCalibration / defaultCalibration 형식', () => {
    const d = defaultCalibration(48000, 'standard');
    expect(d.isDefault).toBe(true);
    expect(d.strings.map((s) => Math.round(s.f0))).toEqual([392, 262, 330, 440]);
    const c = buildCalibration({ sampleRate: 48000, tuning: 'lowG', a4: 440, noise: measureNoiseFloor(new Float32Array(48000), 48000), strings: d.strings, latency: { latencyMs: 80, method: 'tap' } });
    expect(c.latencyMs).toBe(80);
    expect(c.isDefault).toBeFalsy();
  });
});
