// 기본곡 연결: src/builtin/index.ts 가 있으면 그 곡, 없으면 시험용 예시곡. Song 변환 규칙.
import { describe, it, expect } from 'vitest';
import { builtinToSong, loadBuiltinSources, FALLBACK_BUILTIN } from '../../src/ui/builtin.ts';
import { filterSongs } from '../../src/ui/LibraryScreen.tsx';

describe('builtin songs', () => {
  it('loads a non-empty list with id/title/chordpro', () => {
    const list = loadBuiltinSources();
    expect(list.length).toBeGreaterThan(0);
    for (const b of list) expect(typeof b.chordpro).toBe('string');
  });
  it('maps directives to song meta', () => {
    const s = builtinToSong(FALLBACK_BUILTIN[0]!);
    expect(s).toMatchObject({ origin: { kind: 'builtin', license: 'original' }, meta: { key: 'C', timeSig: '4/4', bpm: 80, strumPatternId: 'basic44' } });
    const w = builtinToSong({ id: 'w', title: '가짜 왈츠', license: 'public-domain', chordpro: '{time: 3/4}\n{tempo: 999}\n[C]가\n' }, { transpose: 2, easy: true });
    expect(w.meta).toMatchObject({ timeSig: '3/4', bpm: 90, strumPatternId: 'waltz34' });
    expect(w.view).toEqual({ transpose: 2, easy: true });
  });
  it('library filter: title search (case-insensitive) and kind', () => {
    const a = builtinToSong({ id: 'a', title: 'Fake Song', license: 'original', chordpro: '[C]가\n' });
    const b = { ...a, id: 'b', title: '가짜 노래', origin: { kind: 'import' as const } };
    expect(filterSongs([a, b], 'fake', 'all').map((s) => s.id)).toEqual(['a']);
    expect(filterSongs([a, b], '', 'import').map((s) => s.id)).toEqual(['b']);
    expect(filterSongs([a, b], ' 노래 ', 'all').map((s) => s.id)).toEqual(['b']);
  });
});
