/**
 * 5차 U4(개발팀 K): 기본 곡집 모형 — 분류·난이도·사용 코드·곡 출처, 라이브러리 필터 조합.
 *
 * - 분류: BuiltinSong.category(콘텐츠팀이 적음). 없으면 license로 추정(public-domain → 민요·옛 노래, original → 창작곡)
 * - 난이도: 곡 코드들의 chordDifficulty(운지 사전의 가장 쉬운 운지, 1~5)로 자동
 *     최고 난이도 4 이상(HARD_LEVEL) → 어려움 / 3 → 보통 / 2 이하 → 쉬움. 쉬움이어도 코드가 6종 이상이면 보통.
 *     사전에 없는 코드는 계산에서 뺀다(라이브러리 경고는 콘텐츠 시험이 맡음)
 * - 곡 출처: ChordPro의 {lyricist}·{composer}와 license, '#' 주석 줄(편곡·가사 출처 메모)
 * 곡 수가 40~60곡이어도 앱 시작 때 한 번만 계산한다(buildBook, 곡마다 ChordPro 한 번 해석).
 */
import { chordDifficulty, chordsOf, getMeta, HARD_LEVEL, parseChordPro } from '../music/index.ts';
import type { Song } from '../store/types.ts';
import { chordKey, filterByKnown, type KnownFilter } from './known-chords.ts';

export type SongCategory = 'traditional' | 'original' | 'progression';
export type SongLevel = 'easy' | 'normal' | 'hard';

export const CATEGORY_LABEL: Readonly<Record<SongCategory, string>> = {
  traditional: '민요·옛 노래',
  original: '창작곡',
  progression: '코드 진행 연습',
};
export const CATEGORIES: readonly SongCategory[] = ['traditional', 'original', 'progression'];
export const LEVEL_LABEL: Readonly<Record<SongLevel, string>> = { easy: '쉬움', normal: '보통', hard: '어려움' };

/** 곡집 계산에 필요한 기본곡 필드(src/builtin BuiltinSong의 부분) */
export interface BookSource {
  id: string;
  title: string;
  chordpro: string;
  license: string;
  category?: SongCategory;
}

export interface SongCredit {
  lyricist?: string;
  composer?: string;
  license: 'public-domain' | 'original';
  /** 곡 화면 한 줄 요약 */
  summary: string;
  /** 판정 근거 한 줄 */
  basis: string;
  /** ChordPro '#' 주석 줄(편곡·가사 출처 메모), 앞 '# ' 제거, 최대 6줄 */
  notes: string[];
}

export interface BookInfo {
  category: SongCategory;
  level: SongLevel;
  /** 사용 코드(등장 순, 중복 제거, 원래 조) */
  chords: string[];
  credit: SongCredit;
}

export function categoryOf(b: { license: string; category?: string }): SongCategory {
  if (b.category && (CATEGORIES as readonly string[]).includes(b.category)) return b.category as SongCategory;
  return b.license === 'public-domain' ? 'traditional' : 'original';
}

/** ChordPro → 사용 코드 이름(박 표기 제거, 같은 코드(정규화 키) 한 번) */
export function songChordNames(chordpro: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of chordsOf(parseChordPro(chordpro).doc)) {
    const name = raw.trim();
    if (!name) continue;
    const k = chordKey(name) ?? `?${name}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(name);
  }
  return out;
}

export function songLevel(chords: readonly string[]): SongLevel {
  let max = 0;
  for (const c of chords) max = Math.max(max, chordDifficulty(c) ?? 0);
  if (max >= HARD_LEVEL) return 'hard';
  if (max >= 3 || chords.length >= 6) return 'normal';
  return 'easy';
}

const BASIS = {
  'public-domain': '저작권 보호기간이 끝난 곡입니다(작사·작곡자 모두 사후 70년 경과, 또는 작자 미상 전래). 우쿨렐레 편곡·채보는 이 앱이 새로 했습니다.',
  original: '이 앱을 위해 AI 도구(Claude)와 함께 새로 만든 곡입니다(Wassup Ukulele, 2026).',
} as const;

export function creditOf(b: BookSource): SongCredit {
  const meta = getMeta(parseChordPro(b.chordpro).doc);
  const license = b.license === 'public-domain' ? 'public-domain' : 'original';
  const lyricist = meta.lyricist?.trim() || undefined;
  const composer = meta.composer?.trim() || undefined;
  const parts: string[] = [];
  if (lyricist && composer && lyricist === composer) parts.push(`작사·작곡 ${lyricist}`);
  else {
    if (lyricist) parts.push(`작사 ${lyricist}`);
    if (composer) parts.push(`작곡 ${composer}`);
  }
  const progression = categoryOf(b) === 'progression';
  if (license === 'public-domain') parts.push('저작권 만료');
  else if (progression && !lyricist && !composer) parts.push('코드 진행 연습곡', 'AI 도구와 함께 만든 창작곡');
  else parts.push('AI 도구와 함께 만든 창작곡');
  const notes = b.chordpro.split(/\r?\n/)
    .filter((l) => /^#\s*\S/.test(l))
    .map((l) => l.replace(/^#\s*/, '').trim())
    .slice(0, 6);
  const c: SongCredit = { license, summary: parts.join(' · '), basis: BASIS[license], notes };
  if (lyricist) c.lyricist = lyricist;
  if (composer) c.composer = composer;
  return c;
}

export function bookInfo(b: BookSource): BookInfo {
  const chords = songChordNames(b.chordpro);
  return { category: categoryOf(b), level: songLevel(chords), chords, credit: creditOf(b) };
}

/** 기본곡 목록 → id별 곡집 정보(앱 시작 때 한 번) */
export function buildBook(list: readonly BookSource[]): Map<string, BookInfo> {
  return new Map(list.map((b) => [b.id, bookInfo(b)]));
}

export interface BookFilter {
  /** 제목·가수·작사·작곡 검색어(대소문자 무시) */
  q?: string;
  category?: 'all' | SongCategory;
  level?: 'all' | SongLevel;
  known?: string[];
  knownMode?: KnownFilter;
}

/**
 * 분류 × 난이도 × 검색 × 내 코드(4차 filterByKnown) 조합. 순서는 입력 순서 그대로.
 * 곡집 정보가 없는 곡(가져온 곡)은 분류·난이도를 고르면 빠진다.
 */
export function filterBook<S extends Song>(songs: readonly S[], book: ReadonlyMap<string, BookInfo>, f: BookFilter): S[] {
  const needle = (f.q ?? '').trim().toLowerCase();
  const cat = f.category ?? 'all';
  const lv = f.level ?? 'all';
  let out = songs.filter((s) => {
    const info = book.get(s.id);
    if (cat !== 'all' && info?.category !== cat) return false;
    if (lv !== 'all' && info?.level !== lv) return false;
    if (!needle) return true;
    const hay = [s.title, s.artist, info?.credit.lyricist, info?.credit.composer, info ? CATEGORY_LABEL[info.category] : undefined];
    return hay.some((x) => !!x && x.toLowerCase().includes(needle));
  });
  if (f.known && f.knownMode && f.knownMode !== 'all') {
    const ok = new Set(filterByKnown(out, f.known, f.knownMode).map((x) => x.song.id));
    out = out.filter((s) => ok.has(s.id));
  }
  return out;
}
