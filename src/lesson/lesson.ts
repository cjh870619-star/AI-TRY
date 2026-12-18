/**
 * 강사용 수업 묶음 링크(추천안 1차, 대표 지시 12. 18.): 여러 곡을 링크 하나로 보낸다.
 * 링크에는 곡 내용 없이 앱에 든 곡(기본곡·곡 받기 곡)의 ID와 묶음 이름만 담는다 → 짧고, 권리 확인곡만 오간다.
 * 받는 쪽은 곡 받기 곡이 없으면 앱에 든 파일에서 받아 넣고, 묶음을 기기에 저장한다. 서버·계정 없음.
 */
export const LESSON_HASH = '#lesson=';
export const LESSONS_KEY = 'lessonSets';
export const LESSON_MAX_SONGS = 20;
export const LESSON_TITLE_MAX = 40;
export const LESSONS_MAX = 50;

export interface LessonSet {
  id: string;
  title: string;
  songIds: string[];
  /** 만든(받은) 시각 */
  at: number;
  /** 내가 만든 묶음(true) / 링크로 받은 묶음(없음) */
  mine?: boolean;
}

function b64url(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64url(s: string): string {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/** 제어 문자·글자 방향 바꾸기 문자(U+202A~202E, 2066~2069)를 지운다 */
export const cleanTitle = (t: string): string => t.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, LESSON_TITLE_MAX);

export function isLessonHash(hash: string): boolean {
  return typeof hash === 'string' && hash.startsWith(LESSON_HASH);
}

/** 앱 주소 + '#lesson=…' */
export function buildLessonLink(title: string, songIds: readonly string[], appUrl: string = globalThis.location?.href ?? ''): string {
  const u = new URL(appUrl);
  const ids = [...new Set(songIds)].slice(0, LESSON_MAX_SONGS);
  return u.origin + u.pathname + LESSON_HASH + b64url(JSON.stringify({ v: 1, t: cleanTitle(title) || '수업 곡', s: ids }));
}

/** 해시 → 묶음. 앱에 없는 곡 ID는 버린다(남는 곡이 없으면 null) */
export function decodeLesson(hash: string, known: ReadonlySet<string>): { title: string; songIds: string[] } | null {
  if (!isLessonHash(hash) || hash.length > 4000) return null;
  try {
    const o = JSON.parse(unb64url(hash.slice(LESSON_HASH.length))) as { v?: unknown; t?: unknown; s?: unknown };
    if (o.v !== 1 || !Array.isArray(o.s)) return null;
    const ids = [...new Set(o.s.filter((x): x is string => typeof x === 'string' && known.has(x)))].slice(0, LESSON_MAX_SONGS);
    if (!ids.length) return null;
    return { title: cleanTitle(typeof o.t === 'string' ? o.t : '') || '수업 곡', songIds: ids };
  } catch { return null; }
}

/** 같은 이름·같은 곡 순서면 같은 묶음(두 번 열어도 하나) */
export function lessonId(title: string, songIds: readonly string[]): string {
  const s = `${title}\u0000${songIds.join(',')}`;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return `L${(h >>> 0).toString(36)}`;
}

export function normalizeLessons(x: unknown, known: ReadonlySet<string>): LessonSet[] {
  if (!Array.isArray(x)) return [];
  const out: LessonSet[] = [];
  for (const o of x) {
    if (typeof o !== 'object' || o === null) continue;
    const r = o as Record<string, unknown>;
    if (typeof r.id !== 'string' || typeof r.title !== 'string' || !Array.isArray(r.songIds) || typeof r.at !== 'number') continue;
    const ids = r.songIds.filter((s): s is string => typeof s === 'string' && known.has(s)).slice(0, LESSON_MAX_SONGS);
    if (!ids.length) continue;
    out.push({ id: r.id, title: cleanTitle(r.title) || '수업 곡', songIds: ids, at: r.at, ...(r.mine === true ? { mine: true } : {}) });
  }
  return out.slice(0, LESSONS_MAX);
}

/** 묶음 저장(같은 id면 맨 앞으로 옮김, 최대 50개) */
export function upsertLesson(list: readonly LessonSet[], l: LessonSet): LessonSet[] {
  return [l, ...list.filter((x) => x.id !== l.id)].slice(0, LESSONS_MAX);
}
