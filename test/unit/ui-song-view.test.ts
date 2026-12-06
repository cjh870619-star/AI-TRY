// 악보 보기 계산(조옮김·쉬운 코드·쉬운 조 추천) 시험. 가사는 모두 가짜 문구.
import { describe, it, expect } from 'vitest';
import { buildSheet, clampTranspose, displayChord } from '../../src/ui/song-view.ts';

const SONG = [
  '{title: 가짜 노래}',
  '{key: G}',
  '{comment: 1절}',
  '[G]가나다라 마바[Em]사 아자차',
  '[Cmaj7]카타파하 [D7]가나다 라마바',
  '',
  '{start_of_chorus}',
  '[C/E]하파타 카차[G]자아사',
  '{end_of_chorus}',
].join('\n');

describe('buildSheet', () => {
  it('no transpose, easy off: chords as written, sections labelled', () => {
    const s = buildSheet(SONG, { transpose: 0, easy: false });
    const lyr = s.lines.filter((l) => l.kind === 'lyrics');
    expect(lyr.length).toBe(3);
    expect(lyr[0]!.parts.map((p) => p.chord?.name)).toEqual(['G', 'Em']);
    expect(lyr[0]!.parts.map((p) => p.text).join('')).toBe('가나다라 마바사 아자차');
    expect(s.lines.find((l) => l.kind === 'section')).toMatchObject({ text: '1절' });
    expect(s.lines.some((l) => l.kind === 'section' && l.text === '후렴')).toBe(true);
    expect(s.chords.map((c) => c.name)).toEqual(['G', 'Em', 'Cmaj7', 'D7', 'C/E']);
    expect(s.chords.every((c) => !c.easy)).toBe(true);
    expect(s.key).toEqual({ from: 'G', to: 'G' });
  });

  it('transpose +2 changes every chord and the key', () => {
    const s = buildSheet(SONG, { transpose: 2, easy: false });
    expect(s.chords.map((c) => c.name)).toEqual(['A', 'F#m', 'Dmaj7', 'E7', 'D/F#']);
    expect(s.key).toEqual({ from: 'G', to: 'A' });
    expect(s.chords.map((c) => c.display)).toContain('F♯m');
  });

  it('easy on: simplified chords flagged (dotted underline), unchanged ones not', () => {
    const s = buildSheet(SONG, { transpose: 0, easy: true });
    const parts = s.lines.flatMap((l) => (l.kind === 'lyrics' ? l.parts : [])).filter((p) => p.chord);
    const m = Object.fromEntries(parts.map((p) => [p.chord!.original, p.chord!]));
    expect(m['Cmaj7']).toMatchObject({ name: 'C', easy: true });
    expect(m['C/E']).toMatchObject({ name: 'C', easy: true });
    expect(m['G']).toMatchObject({ name: 'G', easy: false });
    expect(m['D7']).toMatchObject({ name: 'D7', easy: false });
    expect(s.chords.map((c) => [c.name, c.easy])).toEqual([['G', false], ['Em', false], ['C', true], ['D7', false]]);
  });

  it('easy key recommendation for a hard key; not shown when already applied', () => {
    const hard = '{key: E}\n[E]가나 [A]다라 [B7]마바 [C#m]사아\n';
    const s = buildSheet(hard, { transpose: 0, easy: false });
    expect(s.recommend).toEqual({ shift: -4, key: 'C' });
    expect(buildSheet(hard, { transpose: -4, easy: false }).recommend).toBeNull();
    expect(buildSheet(SONG, { transpose: 0, easy: true }).recommend).toBeNull();
  });

  it('unknown chords have no shapes; bad input never throws', () => {
    const s = buildSheet('[Gadd11]가나 [C]다라\n', { transpose: 0, easy: false });
    expect(s.chords.find((c) => c.name === 'Gadd11')?.shape).toBeUndefined();
    expect(s.chords.find((c) => c.name === 'C')?.shape?.frets).toEqual([0, 0, 0, 3]);
    expect(() => buildSheet('[[[{{{', { transpose: 99, easy: true })).not.toThrow();
  });

  it('meta: time / tempo from directives', () => {
    const s = buildSheet('{time: 3/4}\n{tempo: 96}\n[C]가\n', { transpose: 0, easy: false });
    expect(s.meta).toMatchObject({ time: '3/4', tempo: '96' });
  });

  it('helpers', () => {
    expect(clampTranspose(9)).toBe(6);
    expect(clampTranspose(-7)).toBe(-6);
    expect(clampTranspose(Number.NaN)).toBe(0);
    expect(displayChord('Bbm7')).toBe('B♭m7');
    expect(displayChord('xyz')).toBe('xyz');
  });
});
