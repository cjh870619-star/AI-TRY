/**
 * 연습 기록 파일 내보내기·불러오기(추천안 1차, 대표 지시 12. 18.): 계정 없이 기기를 바꿀 때 기록을 옮긴다.
 * 담는 것: 가져온 곡·곡 받기 곡, 연습 기록, 설정(튜닝·손잡이·화면·글자 크기), 할 줄 아는 코드, 기본곡 보기 설정, 연습 목표, 수업 묶음.
 * 담지 않는 것: 기기 보정(기기마다 다름), 이용 통계 동의(기기마다 다시 고름), 첫 실행 안내 상태.
 * 파일은 사용자의 기기에만 만들어지고 어디로도 보내지 않는다.
 */
import type { PracticeSession, Song, Store } from './types.ts';
import { KNOWN_CHORDS_KEY } from './types.ts';
import { SETTINGS_KEY } from './settings.ts';
import { LESSONS_KEY } from '../lesson/lesson.ts';

export const BACKUP_FORMAT = 'wassup-ukulele-backup';
export const BACKUP_MAX_BYTES = 20 * 1024 * 1024;

export { GOAL_KEY } from '../practice/practice-goal.ts';
import { GOAL_KEY } from '../practice/practice-goal.ts';

export interface Backup {
  format: typeof BACKUP_FORMAT;
  v: 1;
  exportedAt: number;
  songs: Song[];
  sessions: PracticeSession[];
  settings: Record<string, unknown>;
}

/** 설정 중 옮길 키: 앱 설정·할 줄 아는 코드·연습 목표·기본곡 보기(view:…) */
export function backupSettingKey(k: string): boolean {
  return k === SETTINGS_KEY || k === KNOWN_CHORDS_KEY || k === GOAL_KEY || k === LESSONS_KEY || /^view:[a-z0-9-]+$/i.test(k);
}

export async function makeBackup(store: Store, viewKeys: readonly string[], now = Date.now()): Promise<Backup> {
  const settings: Record<string, unknown> = {};
  for (const k of [SETTINGS_KEY, KNOWN_CHORDS_KEY, GOAL_KEY, LESSONS_KEY, ...viewKeys]) {
    const v = await store.getSetting(k);
    if (v !== undefined) settings[k] = v;
  }
  return { format: BACKUP_FORMAT, v: 1, exportedAt: now, songs: await store.listSongs(), sessions: await store.listSessions(), settings };
}

export function backupFileName(now: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `wassup-ukulele-기록-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.json`;
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const str = (x: unknown) => typeof x === 'string' && x.length > 0 && x.length <= 200;
const num = (x: unknown) => typeof x === 'number' && Number.isFinite(x);

function validSong(x: unknown): x is Song {
  if (!isObj(x) || !str(x.id) || typeof x.title !== 'string' || typeof x.chordpro !== 'string' || x.chordpro.length > 200_000) return false;
  if (!isObj(x.origin) || (x.origin.kind !== 'import' && x.origin.kind !== 'builtin')) return false;
  if (!isObj(x.meta) || !num(x.meta.bpm) || typeof x.meta.timeSig !== 'string' || typeof x.meta.strumPatternId !== 'string') return false;
  if (!isObj(x.view) || !num(x.view.transpose) || typeof x.view.easy !== 'boolean') return false;
  return num(x.updatedAt);
}
function validSession(x: unknown): x is PracticeSession {
  if (!isObj(x) || !str(x.id) || !str(x.songId) || !num(x.startedAt) || !num(x.bpm) || !Array.isArray(x.events)) return false;
  return isObj(x.summary) && num(x.summary.chordMatchRate) && num(x.summary.timingOkRate);
}

export type ParseResult = { ok: true; backup: Backup; skipped: number } | { ok: false; reason: 'too-big' | 'not-json' | 'not-backup' | 'newer' };

/** 파일 글 → 백업. 모양이 틀린 곡·기록은 건너뛰고 수를 센다 */
export function parseBackup(text: string): ParseResult {
  if (text.length > BACKUP_MAX_BYTES) return { ok: false, reason: 'too-big' };
  let o: unknown;
  try { o = JSON.parse(text); } catch { return { ok: false, reason: 'not-json' }; }
  if (!isObj(o) || o.format !== BACKUP_FORMAT) return { ok: false, reason: 'not-backup' };
  if (o.v !== 1) return { ok: false, reason: num(o.v) && (o.v as number) > 1 ? 'newer' : 'not-backup' };
  const rawSongs = Array.isArray(o.songs) ? o.songs : [];
  const rawSessions = Array.isArray(o.sessions) ? o.sessions : [];
  // 기본곡은 앱에 들어 있으므로 가져온 곡(import)만 되살린다
  const songs = rawSongs.filter(validSong).filter((s) => s.origin.kind === 'import');
  const sessions = rawSessions.filter(validSession);
  const settings: Record<string, unknown> = {};
  if (isObj(o.settings)) for (const [k, v] of Object.entries(o.settings)) if (backupSettingKey(k)) settings[k] = v;
  const skipped = rawSongs.filter((s) => !validSong(s)).length + (rawSessions.length - sessions.length);
  return { ok: true, backup: { format: BACKUP_FORMAT, v: 1, exportedAt: num(o.exportedAt) ? (o.exportedAt as number) : 0, songs, sessions, settings }, skipped };
}

export const PARSE_FAIL_TEXT: Record<'too-big' | 'not-json' | 'not-backup' | 'newer', string> = {
  'too-big': '파일이 너무 큽니다. 이 앱에서 내보낸 기록 파일인지 확인하세요.',
  'not-json': '기록 파일을 읽지 못했습니다. 이 앱에서 내보낸 .json 파일을 고르세요.',
  'not-backup': '이 앱의 기록 파일이 아닙니다.',
  newer: '더 새 버전 앱에서 만든 파일입니다. 앱을 새로 고친 뒤 다시 해 보세요.',
};

export interface RestoreResult { songs: number; sessions: number; newSessions: number }

/**
 * 합치기: 지금 기기의 기록은 지우지 않는다. 같은 id의 곡·기록은 파일 것으로 바꾸고(같은 것), 새 것은 더한다.
 * 할 줄 아는 코드는 합집합, 나머지 설정은 파일 값으로.
 */
export async function restoreBackup(store: Store, b: Backup): Promise<RestoreResult> {
  const before = new Set((await store.listSessions()).map((s) => s.id));
  for (const s of b.songs) await store.putSong(s);
  for (const s of b.sessions) await store.putSession(s);
  for (const [k, v] of Object.entries(b.settings)) {
    if (k === KNOWN_CHORDS_KEY) {
      const cur = await store.getSetting<unknown>(k);
      const a = Array.isArray(cur) ? cur : [];
      const add = Array.isArray(v) ? v : [];
      await store.setSetting(k, [...new Set([...a, ...add].filter((x) => typeof x === 'string'))]);
    } else {
      await store.setSetting(k, v);
    }
  }
  return { songs: b.songs.length, sessions: b.sessions.length, newSessions: b.sessions.filter((s) => !before.has(s.id)).length };
}
