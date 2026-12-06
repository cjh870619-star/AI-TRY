import { describe, it, expect } from 'vitest';
import { observedChroma, templateChroma, DEFAULT_CHROMA } from '../../src/dsp/eval/chroma.ts';
import { createChordMatcher, alternativesFor, dictionaryCandidates, cosine } from '../../src/dsp/eval/chordmatch.ts';
import { defaultCalibration } from '../../src/dsp/eval/calibration.ts';
import { strumNotes, renderNotes, augment } from '../gen/strum.ts';

const SR = 48000;
const ONSET = 0.3;
function strum(frets: number[], seed: number, snr: number | null = 25) {
  const x = renderNotes(strumNotes({ frets, tuning: 'standard', direction: 'down', gapMs: 15, levelsDb: [2, -3, 1, -1], detuneCents: [3, -2, 0, 4] }, ONSET, seed), SR, 0.8, seed);
  return augment(x, SR, { snrDb: snr, noiseKind: 'pink', rt60: null, mic: true, seed }, [Math.round(ONSET * SR), x.length]);
}

describe('P3-3 크로마', () => {
  it('C(0003) 관측 크로마의 상위 3개 음이름 = C, E, G', () => {
    const cal = defaultCalibration(SR, 'standard');
    const c = observedChroma(strum([0, 0, 0, 3], 1), Math.round(ONSET * SR), cal, undefined, { ...DEFAULT_CHROMA, fold: true }).chroma;
    expect(c.length).toBe(12);
    const top = [...c.keys()].sort((a, b) => c[b] - c[a]).slice(0, 3).sort((a, b) => a - b);
    expect(top).toEqual([0, 4, 7]);
  });
  it('기본 특징은 옥타브 구분 반음 프로파일(MIDI 52~100, 49차원)', () => {
    const cal = defaultCalibration(SR, 'standard');
    expect(observedChroma(strum([0, 0, 0, 3], 1), Math.round(ONSET * SR), cal).chroma.length).toBe(49);
  });
  it('템플릿과 관측의 코사인: 같은 코드 > 다른 코드', () => {
    const cal = defaultCalibration(SR, 'standard');
    const obs = observedChroma(strum([2, 0, 0, 0], 2), Math.round(ONSET * SR), cal);
    const tAm = templateChroma([2, 0, 0, 0], cal, obs.like);
    const tC = templateChroma([0, 0, 0, 3], cal, obs.like);
    expect(cosine(obs.chroma, tAm)).toBeGreaterThan(cosine(obs.chroma, tC));
  });
});

describe('P3-3 코드 일치', () => {
  it('대안 후보: 구성음을 하나 이상 공유하고 음이름 집합이 다른 코드만(C6 기대 → Am7 제외)', () => {
    const all = dictionaryCandidates('standard');
    expect(all.length).toBe(192);
    const alts = alternativesFor({ name: 'C6', frets: [0, 0, 0, 0] }, all).map((a) => a.name);
    expect(alts).not.toContain('Am7');
    expect(alts).not.toContain('C6');
    expect(alts).toContain('C');
    expect(alts).not.toContain('F#'); // F# A# C# — C6(C E G A)와 공유 음 없음
  });
  it('기대 C: C를 치면 일치, Am·C7을 치면 불일치 (SNR 25dB)', () => {
    const cal = defaultCalibration(SR, 'standard');
    const m = createChordMatcher({ calibration: cal });
    const exp = { name: 'C', frets: [0, 0, 0, 3] };
    for (const seed of [1, 2, 3]) {
      expect(m.evaluate(strum([0, 0, 0, 3], seed), Math.round(ONSET * SR), exp).verdict).toBe('match');
      expect(m.evaluate(strum([2, 0, 0, 0], seed), Math.round(ONSET * SR), exp).verdict).toBe('mismatch');
      expect(m.evaluate(strum([0, 0, 0, 1], seed), Math.round(ONSET * SR), exp).verdict).toBe('mismatch');
    }
  });
  it('분석 창이 짧으면(다음 스트로크까지 60ms 미만) 불확실', () => {
    const cal = defaultCalibration(SR, 'standard');
    const m = createChordMatcher({ calibration: cal });
    const r = m.evaluate(strum([0, 0, 0, 3], 4), Math.round(ONSET * SR), { name: 'C', frets: [0, 0, 0, 3] }, Math.round((ONSET + 0.08) * SR));
    expect(r.verdict).toBe('uncertain');
  });
});
