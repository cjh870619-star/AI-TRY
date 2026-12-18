// 무료판 D4: 기본곡(저작권 만료곡·창작곡) → '#import=' 링크 만들기. 개인 가져오기 곡은 링크를 만들지 않는다.
import { describe, it, expect } from 'vitest';
import { buildSongLink, canLinkSong } from '../../src/ui/song-link.ts';
import { receiveFromHash } from '../../src/ui/import-receive.ts';
import { builtinToSong, loadBuiltinSources } from '../../src/ui/builtin.ts';
import { parseChordPro } from '../../src/music/index.ts';
import type { Song } from '../../src/store/types.ts';

const BUILTIN = loadBuiltinSources().map((b) => builtinToSong(b));
const IMPORTED: Song = {
  id: 'i1', title: '가져온 곡', chordpro: '[C]가나 [G]다라\n',
  origin: { kind: 'import', url: 'https://chords.example.invalid/1', license: 'private-use', importedAt: 1 },
  meta: { timeSig: '4/4', bpm: 90, strumPatternId: 'basic44' }, view: { transpose: 0, easy: false }, updatedAt: 1,
};

/** 줄마다 (코드, 가사) 순서. 박 표기([C:3]의 :3)는 비교에서 뺀다 */
function shape(chordpro: string) {
  const doc = parseChordPro(chordpro) as unknown as { lines?: unknown[] };
  return JSON.stringify(doc.lines ?? doc);
}
function chordsOf(chordpro: string): string[] {
  return [...chordpro.matchAll(/\[([^\]:]+)(?::[^\]]*)?\]/g)].map((m) => m[1]!);
}
function lyricsOf(chordpro: string): string {
  return chordpro.split('\n').filter((l) => !/^\s*(\{|#)/.test(l)).join('\n').replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
}

async function roundTrip(link: string) {
  const u = new URL(link);
  return receiveFromHash({ location: { hash: u.hash, pathname: u.pathname, search: u.search }, history: { replaceState() {} }, personalImport: false });
}

describe('canLinkSong', () => {
  it('기본곡 중 저작권 만료곡·창작곡만 링크를 만든다', () => {
    expect(BUILTIN.length).toBeGreaterThan(10);
    for (const s of BUILTIN) expect(canLinkSong(s)).toBe(s.origin.license === 'public-domain' || s.origin.license === 'original');
    expect(BUILTIN.every((s) => canLinkSong(s))).toBe(true);
  });
  it('기본곡이라도 라이선스가 만료·창작이 아니면 링크를 만들지 않는다', () => {
    const odd = builtinToSong({ id: 'x', title: 'x', chordpro: '[C]가', license: 'licensed' });
    expect(odd.origin.license).toBe('private-use');
    expect(canLinkSong(odd)).toBe(false);
  });
  it('가져온 곡(개인 연습용)은 링크를 만들지 않는다', async () => {
    expect(canLinkSong(IMPORTED)).toBe(false);
    expect(canLinkSong({ ...IMPORTED, origin: { kind: 'builtin' } })).toBe(false);
    await expect(buildSongLink(IMPORTED, 'https://app.example.invalid/uke/')).rejects.toThrow();
  });
});

describe('buildSongLink', () => {
  it('앱 주소의 쿼리·해시를 떼고 #import=를 붙인다', async () => {
    const link = await buildSongLink(BUILTIN[0]!, 'https://app.example.invalid/uke/?share_text=x#old');
    expect(link.startsWith('https://app.example.invalid/uke/#import=')).toBe(true);
  });
  it('모든 기본곡: 만든 링크를 receiveFromHash로 되읽으면 제목·코드 순서·가사가 같다', async () => {
    for (const s of BUILTIN) {
      const link = await buildSongLink(s, 'https://app.example.invalid/uke/');
      const r = await roundTrip(link);
      expect(r?.ok, s.id).toBe(true);
      if (!r?.ok) continue;
      expect(r.payload.title).toBe(s.title);
      expect(r.result.meta.title || r.payload.title).toBe(s.title);
      expect(chordsOf(r.result.chordpro), s.id).toEqual(chordsOf(s.chordpro));
      expect(lyricsOf(r.result.chordpro), s.id).toBe(lyricsOf(s.chordpro));
      expect(shape(r.result.chordpro).length).toBeGreaterThan(0);
    }
  });
});
