import { describe, it, expect } from 'vitest';
import { detectOnsets, createOnsetDetector } from '../../src/dsp/eval/onset.ts';
import { eventWindows, classifyOffset, assignOnsets, TIMING_TOL_MS } from '../../src/dsp/eval/timing.ts';
import { strumNotes, renderNotes, augment, type NoteEvent } from '../gen/strum.ts';
import { pinkNoise, mulberry32 } from '../gen/index.ts';

describe('P3-2 온셋', () => {
  it('스트로크 8개(120BPM, 줄 간격 15ms, 다운/업) → 8개, 첫 줄 기준 오차 ≤10ms (무잡음·SNR 20dB, 44.1/48k)', () => {
    for (const sr of [44100, 48000]) for (const snr of [null, 20]) {
      const truths: number[] = [];
      const notes: NoteEvent[] = [];
      for (let i = 0; i < 8; i++) {
        const t = 0.4 + i * 0.5;
        truths.push(t);
        notes.push(...strumNotes({ frets: i % 2 ? [0, 2, 3, 2] : [2, 0, 1, 0], tuning: 'standard', direction: i % 2 ? 'up' : 'down', gapMs: 15 }, t, i + 1));
      }
      let x = renderNotes(notes, sr, 4.6, 3);
      x = augment(x, sr, { snrDb: snr, noiseKind: 'pink', rt60: null, mic: false, seed: 5 }, [Math.round(0.4 * sr), x.length]);
      const on = detectOnsets(x, { sampleRate: sr });
      const near = truths.map((t) => on.filter((o) => Math.abs(o.sample / sr - t) <= 0.01).length);
      expect(near).toEqual([1, 1, 1, 1, 1, 1, 1, 1]);
    }
  });

  it('잡음만 3초(분홍, −40dBFS) → 온셋 0', () => {
    const sr = 48000;
    const x = pinkNoise(3 * sr, mulberry32(9)).map((v) => v * 0.003);
    expect(detectOnsets(x, { sampleRate: sr }).length).toBe(0);
  });

  it('블록 크기와 무관(128 vs 1000샘플)', () => {
    const sr = 48000;
    const x = renderNotes(strumNotes({ frets: [0, 0, 0, 3], tuning: 'standard', direction: 'down', gapMs: 10 }, 0.3, 1), sr, 1, 1);
    const a = detectOnsets(x, { sampleRate: sr }, 128).map((o) => o.sample);
    const b = detectOnsets(x, { sampleRate: sr }, 1000).map((o) => o.sample);
    expect(a).toEqual(b);
    expect(createOnsetDetector({ sampleRate: sr }).samples).toBe(0);
  });
});

describe('P3-2 박자 판정', () => {
  it('판정 창: 이웃 간격의 절반, 최대 반 박', () => {
    const w = eventWindows([1, 1.5, 2.5], 0.5);
    expect(w[0]).toEqual({ lo: 0.75, hi: 1.25 });
    expect(w[1]).toEqual({ lo: 1.25, hi: 1.75 });
    expect(w[2]).toEqual({ lo: 2.25, hi: 2.75 });
  });
  it('±80ms 규칙(12. 18. 50 → 80)', () => {
    expect(TIMING_TOL_MS).toBe(80);
    expect(classifyOffset(0)).toBe('ok');
    expect(classifyOffset(80)).toBe('ok');
    expect(classifyOffset(-80)).toBe('ok');
    expect(classifyOffset(-60)).toBe('ok');
    expect(classifyOffset(80.5)).toBe('late');
    expect(classifyOffset(-91)).toBe('early');
  });
  it('탐욕 배정: 창 안 가장 이른 온셋, 없으면 누락, 지연 보정', () => {
    const r = assignOnsets([1, 2, 3], [1.13, 1.2, 2.01, 3.7], 1, 0.1);
    expect(r.map((e) => e.verdict)).toEqual(['ok', 'early', 'missed']);
    expect(r[0].deltaMs).toBeCloseTo(30, 6);
    expect(r[1].deltaMs).toBeCloseTo(-90, 6);
    expect(r[2].deltaMs).toBeNull();
  });
});
