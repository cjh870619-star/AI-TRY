import { describe, expect, it } from 'vitest';
import { simplifyChord, chordDifficulty, recommendEasyKey, easyChordPro } from '../../src/music/easy';

describe('쉬운 코드 — 3단계 규칙', () => {
  it('1단계: 확장음 줄이기', () => {
    const cases: [string, string][] = [
      ['Cmaj7', 'C'], ['C6', 'C'], ['Cadd9', 'C'], ['G9', 'G7'], ['Am6', 'Am'], ['D7sus4', 'Dsus4'],
      ['Bm7b5', 'Bm'], ['Cdim7', 'Cdim'], ['G7', 'G7'], ['Am7', 'Am7'], ['Csus2', 'Csus2'], ['Caug', 'Caug'],
    ];
    for (const [a, b] of cases) expect(simplifyChord(a).name, a).toBe(b);
    expect(simplifyChord('Cmaj7').steps).toEqual(['extension']);
  });

  it('2단계: 분수 코드 베이스 제거', () => {
    expect(simplifyChord('C/E')).toEqual({ name: 'C', steps: ['bass'] });
    expect(simplifyChord('Fmaj7/A')).toEqual({ name: 'F', steps: ['extension', 'bass'] });
    expect(simplifyChord('N.C.')).toEqual({ name: 'N.C.', steps: [] });
  });

  it('난이도는 첫 운지 기준', () => {
    expect(chordDifficulty('C')).toBe(1);
    expect(chordDifficulty('E')).toBeGreaterThanOrEqual(4);
    expect(chordDifficulty('없음')).toBeUndefined();
  });
});

describe('3단계: 쉬운 조 추천 — 예시 5건', () => {
  it('예시 1: E조(E A B7 C#m) → -4반음(C조)', () => {
    const r = recommendEasyKey(['E', 'A', 'B7', 'C#m', 'E', 'A']);
    expect(r.needed).toBe(true);
    expect(r.shift).toBe(-4);
    expect(r.total).toBeLessThan(r.originalTotal);
  });

  it('예시 2: Bb조(Bb Eb F Gm) → +2반음(C조)', () => {
    const r = recommendEasyKey(['Bb', 'Eb', 'F', 'Gm']);
    expect(r.needed).toBe(true);
    expect(r.shift).toBe(2);
  });

  it('예시 3: 이미 쉬운 C조(C Am F G) → 추천 불필요, 0', () => {
    const r = recommendEasyKey(['C', 'Am', 'F', 'G']);
    expect(r.needed).toBe(false);
    expect(r.shift).toBe(0);
  });

  it('예시 4: Bbm조(Bbm Ebm F7) → -1반음(Am조)', () => {
    const r = recommendEasyKey(['Bbm', 'Ebm', 'F7', 'Bbm']);
    expect(r.needed).toBe(true);
    expect(r.shift).toBe(-1);
  });

  it('예시 5: F#조(F# B C# D#m) → ±6반음(C조, +6으로 표기)', () => {
    const r = recommendEasyKey(['F#', 'B', 'C#', 'D#m']);
    expect(r.needed).toBe(true);
    expect(r.shift).toBe(6);
  });

  it('easyChordPro: 단계 1·2 적용 후 어려운 코드가 남으면 조옮김까지', () => {
    const src = '{key: E}\n[Emaj7]가나 [A/C#]다라 [B7]마 [C#m]바\n';
    const r = easyChordPro(src);
    expect(r.shift).toBe(-4);
    expect(r.chordpro).toBe('{key: C}\n[C]가나 [F]다라 [G7]마 [Am]바\n');
    expect(r.changes).toEqual([
      { from: 'Emaj7', to: 'C' },
      { from: 'A/C#', to: 'F' },
      { from: 'B7', to: 'G7' },
      { from: 'C#m', to: 'Am' },
    ]);
    // 조옮김 없이 이름만 바뀐 경우
    const r2 = easyChordPro('[Cmaj7]가 [G9]나 [Am]다\n');
    expect(r2.shift).toBe(0);
    expect(r2.chordpro).toBe('[C]가 [G7]나 [Am]다\n');
    expect(r2.changes.map((c) => c.from)).toEqual(['Cmaj7', 'G9']);
  });
});
