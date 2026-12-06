// P4-1 줄 음원 사전 렌더: 모든 버퍼 f0 = 기대값 ±1센트, 렌더 시간 측정
import { describe, it, expect } from 'vitest';
import { renderPluck, noteTable, midiToHz, NOTE_DURATION_S } from '../../src/accomp/synth.ts';
import { estimateF0Fft } from '../gen/analysis.ts';

const cents = (a: number, b: number) => 1200 * Math.log2(a / b);

describe('P4-1 synth: 줄 음원 사전 렌더', () => {
  it('노트 표: 4줄×0~12프렛(52) + 로우G 0~12(13) = 65개, 고유 MIDI 55~81', () => {
    const t = noteTable();
    expect(t.entries.length).toBe(65);
    expect(t.uniqueMidi[0]).toBe(55);
    expect(t.uniqueMidi[t.uniqueMidi.length - 1]).toBe(81);
    expect(t.uniqueMidi.length).toBe(27);
  });

  for (const sr of [44100, 48000]) {
    it(`모든 줄×프렛 버퍼 f0 ±1센트 (${sr} Hz)`, () => {
      const t = noteTable();
      const cache = new Map<number, Float32Array>();
      let worst = 0;
      const t0 = performance.now();
      for (const m of t.uniqueMidi) cache.set(m, renderPluck(m, sr));
      const ms = performance.now() - t0;
      for (const e of t.entries) {
        const buf = cache.get(e.midi)!;
        expect(buf.length).toBe(Math.round(NOTE_DURATION_S * sr));
        const f = estimateF0Fft(buf, sr, midiToHz(e.midi));
        const c = Math.abs(cents(f, midiToHz(e.midi)));
        worst = Math.max(worst, c);
        expect(c, `${e.string}${e.fret}`).toBeLessThanOrEqual(1);
      }
      console.log(`[accomp-synth] sr=${sr} 고유 ${t.uniqueMidi.length}음 렌더 ${ms.toFixed(1)}ms, 65개 최대 오차 ${worst.toFixed(4)}센트`);
    });
  }

  it('강약: velocity가 작을수록 작고 어둡다, 결정적(같은 입력 같은 출력)', () => {
    const loud = renderPluck(64, 48000, { velocity: 1 });
    const soft = renderPluck(64, 48000, { velocity: 0.4 });
    const peak = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    expect(peak(soft)).toBeLessThan(peak(loud) * 0.6);
    // 밝기: 1차 차분 에너지 / 에너지 (고역 비중)
    const bright = (x: Float32Array) => { let d = 0, e = 0; for (let i = 1; i < 4800; i++) { d += (x[i] - x[i - 1]) ** 2; e += x[i] ** 2; } return d / e; };
    expect(bright(soft)).toBeLessThan(bright(loud));
    expect(renderPluck(64, 48000)).toEqual(renderPluck(64, 48000));
  });

  it('클릭 없는 끝: 마지막 샘플 0, 처음 샘플 유한·|x|≤1', () => {
    const b = renderPluck(60, 48000);
    expect(b[b.length - 1]).toBe(0);
    for (let i = 0; i < b.length; i++) expect(Number.isFinite(b[i]) && Math.abs(b[i]) <= 1).toBe(true);
  });
});
