/**
 * 내 코드로 곡 찾기(개발팀 I, 4차 U3): 할 줄 아는 코드(설정 KNOWN_CHORDS_KEY) 정규화, 곡의 화면 코드 집합, 필터.
 * 곡의 코드 집합 = 곡 화면에 보이는 코드(song-view.ts buildSheet: 조옮김·쉬운 코드 보기 적용 후)를 재사용한다.
 * 이름 비교 키 = 근음 피치 클래스의 사전 표기(A# → Bb, Db → C#) + 표준 성질(music/chordname의 parseChord 별칭 해석).
 * 분수 코드는 베이스를 뺀 코드(운지 사전 bestShape도 C/E = C 운지).
 */
import { parseChord, pcName } from '../music/index.ts';
import type { Song } from '../store/types.ts';
import { buildSheet } from './song-view.ts';

/** 비교 키. 코드가 아니면 null. 소문자 근음(am)도 받는다 */
export function chordKey(name: string): string | null {
  if (typeof name !== 'string') return null;
  const s = name.trim();
  if (!s) return null;
  const c = parseChord(s) ?? (/^[a-g]/.test(s) ? parseChord(s[0]!.toUpperCase() + s.slice(1)) : null);
  return c ? pcName(c.root) + c.quality : null;
}

/** 저장값 → 정규화된 코드 키 배열(순서 유지, 중복·코드 아닌 값 제거) */
export function normalizeKnown(x: unknown): string[] {
  if (!Array.isArray(x)) return [];
  const out: string[] = [];
  for (const v of x) {
    const k = typeof v === 'string' ? chordKey(v) : null;
    if (k && !out.includes(k)) out.push(k);
  }
  return out;
}

export function toggleKnown(list: string[], name: string, on: boolean): string[] {
  const k = chordKey(name);
  const cur = normalizeKnown(list);
  if (!k) return cur;
  if (on) return cur.includes(k) ? cur : [...cur, k];
  return cur.filter((x) => x !== k);
}

export function markAllKnown(list: string[], names: readonly string[]): string[] {
  return normalizeKnown([...list, ...names]);
}

/** 곡 화면에 보이는 코드의 키(등장 순, 중복 제거) */
export function songChordSet(song: Pick<Song, 'chordpro' | 'view'>): string[] {
  return songChordNames(song).map((x) => x.key);
}

function songChordNames(song: Pick<Song, 'chordpro' | 'view'>): { key: string; name: string }[] {
  const view = { transpose: song.view?.transpose ?? 0, easy: !!song.view?.easy };
  const out: { key: string; name: string }[] = [];
  for (const c of buildSheet(song.chordpro, view).chords) {
    const key = chordKey(c.name);
    if (key && !out.some((x) => x.key === key)) out.push({ key, name: c.name });
  }
  return out;
}

export interface SongFit {
  /** 화면 코드 종류 수 */
  total: number;
  /** 모르는 코드(key = 비교 키, name = 화면에 보이는 이름) */
  missing: { key: string; name: string }[];
}

export function songFit(song: Pick<Song, 'chordpro' | 'view'>, known: Set<string>): SongFit {
  const names = songChordNames(song);
  return { total: names.length, missing: names.filter((x) => !known.has(x.key)) };
}

export type KnownFilter = 'all' | 'ready' | 'one';

/** 전체 / 지금 칠 수 있는 곡(모르는 코드 0개, 코드 없는 곡 제외) / 1개만 더 배우면(모르는 코드 정확히 1개) */
export function filterByKnown<S extends Pick<Song, 'chordpro' | 'view'>>(songs: S[], known: string[], mode: KnownFilter): ({ song: S } & SongFit)[] {
  const set = new Set(normalizeKnown(known));
  const all = songs.map((song) => ({ song, ...songFit(song, set) }));
  if (mode === 'ready') return all.filter((x) => x.total > 0 && x.missing.length === 0);
  if (mode === 'one') return all.filter((x) => x.missing.length === 1);
  return all;
}

/** 브리프 ①의 추천 짝(H의 설정 화면과 같은 목록) */
export const DRILL_PAIRS: readonly [string, string][] = [
  ['C', 'Am'], ['C', 'F'], ['Am', 'F'], ['C', 'G7'], ['F', 'G7'], ['Am', 'Dm'], ['G', 'D'], ['C', 'Em'],
];

/** 코드 상세의 [이 코드로 전환 연습]: 누른 코드를 첫 코드로, 짝은 추천 짝 중 처음 나오는 것(없으면 C, C면 Am) */
export function drillPartner(name: string): [string, string] {
  const p = DRILL_PAIRS.find(([a, b]) => a === name || b === name);
  if (p) return [name, p[0] === name ? p[1] : p[0]];
  return [name, name === 'C' ? 'Am' : 'C'];
}
