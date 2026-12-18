// 무료판 D8: 곡 받기 목록 → 받기 → 라이브러리에 같은 곡, 오프라인(메모리 저장소)에서 받은 곡 열림
import { describe, it, expect } from 'vitest';
import { CATALOG, catalogSongId, catalogToSong, filterCatalog, loadCatalogBody, receiveCatalogSong, receivedIds, type CatalogBody } from '../../src/catalog/index.ts';
import { songChordNames } from '../../src/ui/songbook.ts';
import { getMeta, parseChordPro } from '../../src/music/index.ts';
import { createMemoryStore } from '../../src/store/index.ts';
import { builtinSongs } from '../../src/builtin/index.ts';
import { canLinkSong, buildSongLink } from '../../src/ui/song-link.ts';
import { decodeAnyImportHash } from '../../src/ui/import-receive.ts';

const bodies = import.meta.glob<{ default: CatalogBody }>('../../src/catalog/songs/*.ts', { eager: true });
const bodyOf = (id: string) => bodies[`../../src/catalog/songs/${id}.ts`]!.default;

describe('곡 받기 목록', () => {
  it('id 중복 없음, 기본곡과 제목이 겹치지 않음, 곡 파일이 모두 있음', () => {
    expect(new Set(CATALOG.map((e) => e.id)).size).toBe(CATALOG.length);
    const builtinTitles = new Set(builtinSongs.map((s) => s.title));
    for (const e of CATALOG) {
      expect(builtinTitles.has(e.title), e.title).toBe(false);
      expect(bodies[`../../src/catalog/songs/${e.id}.ts`], e.id).toBeTruthy();
    }
    expect(Object.keys(bodies).length).toBe(CATALOG.length);
  });

  it.each(CATALOG.map((e) => [e.id, e] as const))('%s: 목록 정보가 곡 파일과 같음', (_id, e) => {
    const body = bodyOf(e.id);
    const m = getMeta(parseChordPro(body.chordpro).doc);
    expect(m.title).toBe(e.title);
    expect(m.key).toBe(e.key);
    expect(m.time).toBe(e.timeSig);
    expect(Number(m.tempo)).toBe(e.bpm);
    expect(songChordNames(body.chordpro)).toEqual(e.chords);
    expect(['public-domain', 'original']).toContain(e.license);
  });

  it('검색: 제목·우리말 이름·지은이', () => {
    expect(filterCatalog(CATALOG, '매기').map((e) => e.id)).toEqual(['maggie']);
    expect(filterCatalog(CATALOG, 'brahms').map((e) => e.id)).toEqual(['wiegenlied']);
    expect(filterCatalog(CATALOG, '  ').length).toBe(CATALOG.length);
  });
});

describe('받기 → 라이브러리', () => {
  it('받은 곡이 라이브러리에 같은 내용으로 저장되고, 저장소에서 다시 열림', async () => {
    const store = createMemoryStore();
    const e = CATALOG.find((x) => x.id === 'aura-lea')!;
    const body = await loadCatalogBody(e.id);
    expect(body).toEqual(bodyOf(e.id));
    const song = catalogToSong(e, body, 1000);
    await store.putSong(song);
    const list = await store.listSongs();
    expect(list.map((s) => s.id)).toEqual([catalogSongId('aura-lea')]);
    const got = await store.getSong(catalogSongId('aura-lea'));
    expect(got?.chordpro).toBe(body.chordpro);
    expect(got?.title).toBe('Aura Lea');
    expect(got?.origin).toEqual({ kind: 'import', site: 'catalog', importedAt: 1000, license: 'public-domain' });
    expect(got?.meta).toMatchObject({ timeSig: '4/4', bpm: 80, key: 'C', strumPatternId: 'basic44' });
    expect(got?.melody?.length).toBeGreaterThan(0);
    expect(receivedIds(list)).toEqual(new Set(['aura-lea']));
  });

  it('목록에 없는 곡은 받지 않음', async () => {
    await expect(loadCatalogBody('no-such-song')).rejects.toThrow();
  });

  it('곡 파일을 받지 못하면(오프라인·실패) 오류를 그대로 알림', async () => {
    await expect(loadCatalogBody('maggie', { './songs/maggie.ts': () => Promise.reject(new Error('net')) })).rejects.toThrow('net');
  });

  it('받은 곡도 강사 링크 보내기가 되고, 링크를 받으면 같은 악보', async () => {
    const e = CATALOG[0]!;
    const song = catalogToSong(e, bodyOf(e.id), 1);
    expect(canLinkSong(song)).toBe(true);
    const link = await buildSongLink(song, 'https://example.com/app/');
    const d = await decodeAnyImportHash(new URL(link).hash);
    expect(d.ok && d.payload.text).toBe(song.chordpro);
  });

  it('다른 사이트에서 가져온 곡은 site가 catalog여도 라이선스가 private-use면 링크 불가', () => {
    expect(canLinkSong({ origin: { kind: 'import', site: 'catalog', license: 'private-use' } })).toBe(false);
    expect(canLinkSong({ origin: { kind: 'import', site: 'chordtool', license: 'public-domain' } })).toBe(false);
  });
});

describe('receiveCatalogSong', () => {
  const e = CATALOG.find((x) => x.id === 'santa-lucia')!;
  it('처음 받으면 저장, 다시 받으면 내 보기 설정(조옮김)을 덮어쓰지 않음', async () => {
    const store = createMemoryStore();
    expect(await receiveCatalogSong(store, e, 1)).toBe('saved');
    const s = (await store.getSong(catalogSongId(e.id)))!;
    await store.putSong({ ...s, view: { transpose: 2, easy: true } });
    expect(await receiveCatalogSong(store, e, 2)).toBe('kept');
    expect((await store.getSong(catalogSongId(e.id)))!.view).toEqual({ transpose: 2, easy: true });
  });
  it('저장 실패는 화면 문구가 든 오류로 바꿔 알림', async () => {
    const store = { getSong: async () => undefined, putSong: async () => { throw new DOMException('full', 'QuotaExceededError'); } };
    await expect(receiveCatalogSong(store, e, 1, undefined, () => Object.assign(new Error('store'), { userText: '저장 공간 부족' })))
      .rejects.toMatchObject({ userText: '저장 공간 부족' });
  });
  it('곡 파일 실패는 저장하지 않음', async () => {
    const store = createMemoryStore();
    await expect(receiveCatalogSong(store, e, 1, () => Promise.reject(new Error('offline')))).rejects.toThrow('offline');
    expect(await store.listSongs()).toEqual([]);
  });
});
