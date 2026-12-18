/**
 * 무료판 D8: 곡 받기 목록(동호인용).
 * - 권리를 확인한 곡(저작권 만료곡)과 창작곡만 싣는다. 판정 근거·출처·확인일은 src/builtin/LICENSES.md 6장
 * - 곡 파일(./songs/<id>.ts + .cho)은 빌드 때 곡마다 따로 떨어진 정적 파일(같은 사이트)이 되고, '받기'를 누를 때 내려받는다.
 *   서버·계정 없음. 서비스 워커가 미리 받아 두므로 오프라인에서도 목록·받기가 된다.
 * - 받은 곡은 내 라이브러리(가져온 곡)에 저장한다. id = 'catalog-<id>'라 같은 곡을 두 번 받으면 기존 곡을 연다.
 *
 * 목록 정보(chords·timeSig·bpm)는 곡 파일과 같아야 한다 → test/unit/catalog.test.ts가 확인한다.
 */
import type { Song, TimeSig } from '../store/types.ts';
import { parseMelody } from '../builtin/melody.ts';
import { getMeta, parseChordPro } from '../music/index.ts';
import { resolveStrumId } from '../ui/builtin.ts';

export interface CatalogEntry {
  id: string;
  /** 앱에 보일 제목(곡 파일 {title}과 같음) */
  title: string;
  /** 우리말로 널리 부르는 이름(검색·목록 보조) */
  koTitle?: string;
  artist: string;
  license: 'public-domain' | 'original';
  /** 곡 조(곡 파일 {key}와 같음) */
  key: string;
  timeSig: TimeSig;
  bpm: number;
  strumPatternId: string;
  /** 사용 코드(등장 순, 중복 없음) */
  chords: string[];
}

export interface CatalogBody {
  chordpro: string;
  /** src/builtin/melody.ts 표기 */
  melody?: string;
}

export const CATALOG: readonly CatalogEntry[] = [
  { id: 'an-die-freude', title: 'An die Freude (Ode to Joy)', koTitle: '환희의 송가', artist: 'Schiller / Beethoven', license: 'public-domain', key: 'C', timeSig: '4/4', bpm: 100, strumPatternId: 'basic44', chords: ['C', 'G7'] },
  { id: 'wiegenlied', title: "Guten Abend, gut' Nacht (Wiegenlied)", koTitle: '브람스의 자장가', artist: 'Brahms', license: 'public-domain', key: 'C', timeSig: '3/4', bpm: 84, strumPatternId: 'waltz34', chords: ['C', 'G7', 'F'] },
  { id: 'joy-to-the-world', title: 'Joy to the World', koTitle: '기쁘다 구주 오셨네', artist: 'Isaac Watts / Lowell Mason', license: 'public-domain', key: 'C', timeSig: '4/4', bpm: 88, strumPatternId: 'basic44', chords: ['C', 'G7', 'F'] },
  { id: 'die-lore-ley', title: 'Die Lore-Ley', koTitle: '로렐라이', artist: 'Heine / Silcher', license: 'public-domain', key: 'C', timeSig: '6/8', bpm: 138, strumPatternId: 'six8', chords: ['C', 'G7', 'F'] },
  { id: 'aura-lea', title: 'Aura Lea', koTitle: '아우라 리', artist: 'W. W. Fosdick / George R. Poulton', license: 'public-domain', key: 'C', timeSig: '4/4', bpm: 80, strumPatternId: 'basic44', chords: ['C', 'G7', 'F', 'E7', 'Am', 'C7'] },
  { id: 'santa-lucia', title: 'Santa Lucia', koTitle: '산타 루치아', artist: 'Teodoro Cottrau / 나폴리 전래', license: 'public-domain', key: 'C', timeSig: '3/4', bpm: 100, strumPatternId: 'waltz34', chords: ['C', 'G7', 'F', 'Am', 'Dm'] },
  { id: 'maggie', title: 'When You and I Were Young, Maggie', koTitle: '매기의 추억', artist: 'George W. Johnson / J. A. Butterfield', license: 'public-domain', key: 'C', timeSig: '4/4', bpm: 84, strumPatternId: 'basic44', chords: ['C', 'C7', 'F', 'Am', 'Dm', 'G7', 'G'] },
];

export const catalogSongId = (id: string) => `catalog-${id}`;

type Loader = () => Promise<{ default: CatalogBody }>;
const LOADERS = import.meta.glob<{ default: CatalogBody }>('./songs/*.ts');

/** 곡 파일 내려받기(동적 import = 같은 사이트의 정적 파일). 없는 id면 throw */
export async function loadCatalogBody(id: string, loaders: Record<string, Loader> = LOADERS): Promise<CatalogBody> {
  const load = loaders[`./songs/${id}.ts`];
  if (!load) throw new Error(`곡 받기 목록에 없는 곡: ${id}`);
  return (await load()).default;
}

const TIMES: TimeSig[] = ['4/4', '3/4', '6/8'];

/** 받은 곡 → 내 라이브러리 곡(가져온 곡, site 'catalog'). 권리 확인곡이라 링크 보내기 가능 */
export function catalogToSong(e: CatalogEntry, body: CatalogBody, now: number): Song {
  const m = getMeta(parseChordPro(body.chordpro).doc);
  const timeSig: TimeSig = TIMES.includes(m.time as TimeSig) ? (m.time as TimeSig) : e.timeSig;
  const bpm = Number(m.tempo) || e.bpm;
  const s: Song = {
    id: catalogSongId(e.id),
    title: e.title,
    artist: e.artist,
    origin: { kind: 'import', site: 'catalog', importedAt: now, license: e.license },
    chordpro: body.chordpro,
    meta: { timeSig, bpm, strumPatternId: resolveStrumId(e.strumPatternId, timeSig) },
    view: { transpose: 0, easy: false },
    updatedAt: now,
  };
  if (m.key) s.meta.key = m.key;
  if (body.melody) s.melody = parseMelody(body.melody);
  return s;
}

/** 받은 곡인지(라이브러리 곡 id 목록 기준) */
export function receivedIds(songs: readonly Pick<Song, 'id'>[]): Set<string> {
  const ids = new Set(songs.map((s) => s.id));
  return new Set(CATALOG.filter((e) => ids.has(catalogSongId(e.id))).map((e) => e.id));
}

/** 목록 검색: 제목·우리말 이름·지은이 */
export function filterCatalog(list: readonly CatalogEntry[], q: string): CatalogEntry[] {
  const n = q.trim().toLowerCase();
  if (!n) return [...list];
  return list.filter((e) => [e.title, e.koTitle ?? '', e.artist].some((t) => t.toLowerCase().includes(n)));
}

/**
 * 받기: 곡 파일을 내려받아 저장소에 넣는다. 이미 받은 곡이면 덮어쓰지 않는다(조옮김 등 내 보기 설정 유지).
 * 곡 파일 실패는 그대로 throw, 저장 실패는 onStoreError가 바꾼 오류를 throw.
 */
export async function receiveCatalogSong(
  store: { getSong(id: string): Promise<Song | undefined>; putSong(s: Song): Promise<void> },
  e: CatalogEntry,
  now: number,
  load: (id: string) => Promise<CatalogBody> = loadCatalogBody,
  onStoreError: (err: unknown) => Error = (err) => (err instanceof Error ? err : new Error(String(err))),
): Promise<'saved' | 'kept'> {
  const body = await load(e.id);
  try {
    if (await store.getSong(catalogSongId(e.id))) return 'kept';
    await store.putSong(catalogToSong(e, body, now));
    return 'saved';
  } catch (err) {
    throw onStoreError(err);
  }
}
