/**
 * 공연 일정(리텐션 1차 ⑦, 대표 의견 12. 19. "공연 일정이 있다면 그것도 체크하면 좋겠다").
 * 발표회·봉사 공연·동호회 정기 공연 등 여러 건을 기기에 저장한다. 계정·서버 없음, 기록 파일에 함께 담긴다.
 * 압박 표현은 쓰지 않는다: 날짜만 기본, '남은 날'은 켤 때만. 공연이 지나면 '무대 잘 마치셨어요' 한 번.
 */
import type { PracticeSession } from '../store/types.ts';
import { dayNumber, mondayOf, weekdayIdx, WEEKDAY_KO, type Clock } from '../ui/history-model.ts';

export const STAGE_KEY = 'stageEvents';
export const STAGE_MAX = 10;
export const STAGE_TITLE_MAX = 30;
export const STAGE_SONGS_MAX = 20;

export interface StageEvent {
  id: string;
  title: string;
  /** 'YYYY-MM-DD'(기기 현지 날짜) */
  date: string;
  songIds: string[];
  /** 만든(받은) 시각 — '준비하며 연습한 날'을 여기서부터 센다 */
  at: number;
  /** '남은 날 보기'(기본 끔) */
  showLeft?: boolean;
  /** 공연 뒤 '무대 잘 마치셨어요'를 닫았는지 */
  doneSeen?: boolean;
  /** 수업 묶음 링크로 받은 일정이면 그 묶음 id */
  lessonId?: string;
  /** 12. 19. 대표 의견("발표회는 날짜·시간·장소가 주된 내용"): 시간·장소. 기기 안에만 저장, 수업 묶음 링크에는 넣지 않음 */
  time?: string;
  place?: string;
}

export const STAGE_TIME_MAX = 20;
export const STAGE_PLACE_MAX = 40;
/** 시간·장소 칸 정리(제어 문자 제거, 공백 하나로, 길이 자름) */
export const cleanStageText = (t: unknown, max: number): string => (typeof t === 'string' ? t : '').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
export function isDate(s: unknown): s is string {
  if (typeof s !== 'string') return false;
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const y = +m[1]!, mo = +m[2]!, d = +m[3]!;
  const t = new Date(Date.UTC(y, mo - 1, d));
  return y >= 2000 && y <= 2100 && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}
export function dateDay(s: string): number {
  const m = DATE_RE.exec(s)!;
  return dayNumber(+m[1]!, +m[2]!, +m[3]!);
}
/** '2026-12-31' → '12. 31.(목)' */
export function dateLabel(s: string): string {
  const m = DATE_RE.exec(s);
  if (!m) return s;
  return `${+m[2]!}. ${+m[3]!}.(${WEEKDAY_KO[weekdayIdx(dateDay(s))]})`;
}

/** 제어 문자·글자 방향 바꾸기 문자를 지운다 */
export const cleanStageTitle = (t: string): string => t.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, STAGE_TITLE_MAX);

export function normalizeStages(x: unknown): StageEvent[] {
  if (!Array.isArray(x)) return [];
  const out: StageEvent[] = [];
  for (const o of x) {
    if (typeof o !== 'object' || o === null) continue;
    const r = o as Record<string, unknown>;
    if (typeof r.id !== 'string' || typeof r.title !== 'string' || !isDate(r.date) || !Array.isArray(r.songIds) || typeof r.at !== 'number' || !Number.isFinite(r.at)) continue;
    if (out.some((e) => e.id === r.id)) continue;
    const ev: StageEvent = {
      id: r.id.slice(0, 40), title: cleanStageTitle(r.title) || '공연', date: r.date,
      songIds: [...new Set(r.songIds.filter((s): s is string => typeof s === 'string' && s.length <= 200))].slice(0, STAGE_SONGS_MAX), at: r.at,
    };
    if (r.showLeft === true) ev.showLeft = true;
    if (r.doneSeen === true) ev.doneSeen = true;
    if (typeof r.lessonId === 'string') ev.lessonId = r.lessonId.slice(0, 40);
    const time = cleanStageText(r.time, STAGE_TIME_MAX), place = cleanStageText(r.place, STAGE_PLACE_MAX);
    if (time) ev.time = time;
    if (place) ev.place = place;
    out.push(ev);
  }
  return out.slice(0, STAGE_MAX);
}

/** 같은 id면 바꾸고, 없으면 더한다. 날짜순(가까운 것 먼저), 최대 10건(가장 오래 지난 것부터 버림) */
export function upsertStage(list: readonly StageEvent[], ev: StageEvent): StageEvent[] {
  const next = [...list.filter((x) => x.id !== ev.id), ev].sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at);
  while (next.length > STAGE_MAX) next.shift();
  return next;
}

export function newStageId(now = Date.now()): string {
  return `S${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** 수업 묶음 링크로 받은 일정의 id(같은 묶음을 두 번 열어도 하나) */
export const stageIdForLesson = (lessonId: string): string => `S-${lessonId}`;

/** 준비곡을 이번 주(월~일)에 연습했는지(곡 연습·구간·따라 치기 모두) */
export function practicedThisWeek(sessions: readonly PracticeSession[], songIds: readonly string[], now: number, clock: Clock): Set<string> {
  const mon = mondayOf(clock.day(now));
  const want = new Set(songIds);
  const out = new Set<string>();
  for (const s of sessions) {
    if (!want.has(s.songId)) continue;
    const d = clock.day(s.startedAt);
    if (d >= mon && d <= mon + 6) out.add(s.songId);
  }
  return out;
}

/** 준비곡을 연습한 날 수(일정을 만든 날 ~ 공연 날) */
export function prepDays(sessions: readonly PracticeSession[], ev: StageEvent, clock: Clock): number {
  const from = clock.day(ev.at), to = dateDay(ev.date);
  const want = new Set(ev.songIds);
  const days = new Set<number>();
  for (const s of sessions) {
    if (!want.has(s.songId)) continue;
    const d = clock.day(s.startedAt);
    if (d >= from && d <= to) days.add(d);
  }
  return days.size;
}

/** 이번 주 준비곡 연습 횟수(기록 수) */
export function weekCount(sessions: readonly PracticeSession[], songIds: readonly string[], now: number, clock: Clock): number {
  const mon = mondayOf(clock.day(now));
  const want = new Set(songIds);
  return sessions.filter((s) => want.has(s.songId) && clock.day(s.startedAt) >= mon && clock.day(s.startedAt) <= mon + 6).length;
}

export type StageCardView =
  | { kind: 'next'; ev: StageEvent; dateText: string; daysLeft: number; weekCount: number }
  | { kind: 'done'; ev: StageEvent; prepDays: number };

/** 라이브러리 맨 위 카드: 지난 공연 중 아직 안 닫은 것이 있으면 '잘 마치셨어요', 아니면 가장 가까운 다가오는 공연 */
export function stageCard(list: readonly StageEvent[], sessions: readonly PracticeSession[], now: number, clock: Clock): StageCardView | null {
  const today = clock.day(now);
  const done = list.filter((e) => dateDay(e.date) < today && !e.doneSeen).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (done) return { kind: 'done', ev: done, prepDays: prepDays(sessions, done, clock) };
  const next = list.filter((e) => dateDay(e.date) >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
  if (!next) return null;
  return { kind: 'next', ev: next, dateText: dateLabel(next.date), daysLeft: dateDay(next.date) - today, weekCount: weekCount(sessions, next.songIds, now, clock) };
}

/** '공연까지 12일' / 당일 '오늘 공연입니다' (압박 표현 없이 같은 문구) */
export function leftText(daysLeft: number): string {
  return daysLeft <= 0 ? '오늘 공연입니다' : `공연까지 ${daysLeft}일`;
}
