/**
 * 연습 기록 화면 순수 계산(개발팀 I, 4차 U2): 연속 연습일, 이번 주(월~일) 합계, 최근 7일 막대, 자주 틀린 코드, 자주 안 울린 줄, 최근 기록 목록.
 * 날짜는 '기기 현지 날짜'(localClock). 시험은 fixedOffsetClock(서울 +9시간)을 주입해 기기 시간대와 무관하게 결정적으로 돈다.
 * 날 번호(day) = 1970. 1. 1.부터 센 달력 날짜 수(시간대 적용 후). 1970. 1. 1.은 목요일.
 */
import type { PracticeSession } from '../store/types.ts';
import { chordKey } from './known-chords.ts';
import { displayName } from './chords-model.ts';

export interface LocalParts { y: number; mo: number; d: number; h: number; mi: number }
export interface Clock {
  /** 시각(ms) → 그 시간대의 연·월(1~12)·일·시·분 */
  parts(ts: number): LocalParts;
  /** 시각(ms) → 날 번호 */
  day(ts: number): number;
}

const DAY_MS = 86_400_000;
export const dayNumber = (y: number, mo: number, d: number): number => Math.floor(Date.UTC(y, mo - 1, d) / DAY_MS);

function makeClock(parts: (ts: number) => LocalParts): Clock {
  return { parts, day: (ts) => { const p = parts(ts); return dayNumber(p.y, p.mo, p.d); } };
}

/** 기기 현지 시간대(Date의 연·월·일) */
export function localClock(): Clock {
  return makeClock((ts) => {
    const t = new Date(ts);
    return { y: t.getFullYear(), mo: t.getMonth() + 1, d: t.getDate(), h: t.getHours(), mi: t.getMinutes() };
  });
}

/** 고정 시차(분) 시계 — 시험용(Asia/Seoul = +540, 서머타임 없음) */
export function fixedOffsetClock(offsetMin: number): Clock {
  return makeClock((ts) => {
    const t = new Date(ts + offsetMin * 60_000);
    return { y: t.getUTCFullYear(), mo: t.getUTCMonth() + 1, d: t.getUTCDate(), h: t.getUTCHours(), mi: t.getUTCMinutes() };
  });
}

/** 월=0 … 일=6 */
export const weekdayIdx = (day: number): number => (((day + 3) % 7) + 7) % 7;
export const WEEKDAY_KO = ['월', '화', '수', '목', '금', '토', '일'] as const;
export const mondayOf = (day: number): number => day - weekdayIdx(day);

/** 연습 시간(초): durationSec 우선, 없으면 박 수(이벤트 수) ÷ BPM × 60 */
export function sessionDuration(s: PracticeSession): { sec: number; estimated: boolean } {
  if (typeof s.durationSec === 'number' && Number.isFinite(s.durationSec) && s.durationSec >= 0) return { sec: s.durationSec, estimated: false };
  const beats = Array.isArray(s.events) ? s.events.length : 0;
  const sec = s.bpm > 0 && Number.isFinite(s.bpm) ? (beats / s.bpm) * 60 : 0;
  return { sec, estimated: true };
}

export const hasEstimate = (list: PracticeSession[]): boolean => list.some((s) => sessionDuration(s).estimated);

/** 연속 연습일: 오늘 연습했으면 오늘부터, 아니면 어제부터 거꾸로 이어진 날 수. 둘 다 없으면 0 */
export function streakDays(list: PracticeSession[], now: number, clock: Clock): number {
  const days = new Set(list.map((s) => clock.day(s.startedAt)));
  const today = clock.day(now);
  let d = days.has(today) ? today : today - 1;
  let n = 0;
  while (days.has(d)) { n++; d--; }
  return n;
}

/**
 * 리텐션 1차 ①(대표 승인 12. 19.): 주 단위 연속. 월~일 한 주에 하루라도 기록이 있으면 그 주는 이어진 것.
 * 이번 주에 아직 기록이 없어도 지난주까지 이어졌으면 그대로 센다(이번 주가 끝나야 끊김). 둘 다 없으면 0.
 */
export function weekStreak(list: readonly PracticeSession[], now: number, clock: Clock): number {
  const weeks = new Set(list.map((s) => mondayOf(clock.day(s.startedAt))));
  const thisMon = mondayOf(clock.day(now));
  let w = weeks.has(thisMon) ? thisMon : thisMon - 7;
  let n = 0;
  while (weeks.has(w)) { n++; w -= 7; }
  return n;
}

/** 리텐션 1차 ②: 연습한 날 수(같은 날 여러 번은 1일)와 가장 이른 기록 날의 '2026. 10. 3.' 글. 미래 기록은 뺀다 */
export function totalDays(list: readonly PracticeSession[], now: number, clock: Clock): { days: number; since: string | null } {
  const today = clock.day(now);
  const days = new Set<number>();
  let first: number | null = null;
  for (const s of list) {
    const d = clock.day(s.startedAt);
    if (d > today) continue;
    days.add(d);
    if (first === null || s.startedAt < first) first = s.startedAt;
  }
  if (first === null) return { days: 0, since: null };
  const p = clock.parts(first);
  return { days: days.size, since: `${p.y}. ${p.mo}. ${p.d}.` };
}

/** 이번 주(월~일, 오늘이 속한 주) 연습한 날 수와 총 연습 시간(초, 추정치 포함) */
export function weekSummary(list: PracticeSession[], now: number, clock: Clock): { days: number; sec: number } {
  const today = clock.day(now);
  const mon = mondayOf(today);
  const days = new Set<number>();
  let sec = 0;
  for (const s of list) {
    const d = clock.day(s.startedAt);
    if (d < mon || d > mon + 6) continue;
    days.add(d);
    sec += sessionDuration(s).sec;
  }
  return { days: days.size, sec };
}

export interface DayBar {
  day: number; label: string; dayOfMonth: number;
  /** 그날 연습 시간 합(초, 반올림 없음) */
  sec: number;
  /** 표시용 분(내림) */
  minutes: number;
  /** 연습한 날(1초라도) — 막대 최소 높이 */
  played: boolean;
  /** 막대 위 숫자: 1분 미만이면 '<1' */
  valueLabel: string;
  today: boolean;
}

/**
 * 오늘 포함 최근 7일(오래된 날 → 오늘). 재작업 중1 규칙: 날짜별 초를 반올림 없이 더한 뒤 표시할 때만 분 내림,
 * 연습했지만 1분 미만이면 '<1'(0으로 보이지 않게).
 */
export function last7Days(list: PracticeSession[], now: number, clock: Clock): DayBar[] {
  const today = clock.day(now);
  const sec = new Map<number, number>();
  for (const s of list) {
    const d = clock.day(s.startedAt);
    if (d > today - 7 && d <= today) sec.set(d, (sec.get(d) ?? 0) + sessionDuration(s).sec);
  }
  const out: DayBar[] = [];
  for (let d = today - 6; d <= today; d++) {
    const dom = new Date(d * DAY_MS).getUTCDate();
    const t = sec.get(d) ?? 0;
    const played = t > 0;
    const minutes = Math.floor(t / 60);
    out.push({ day: d, label: WEEKDAY_KO[weekdayIdx(d)]!, dayOfMonth: dom, sec: t, minutes, played, valueLabel: played && minutes === 0 ? '<1' : String(minutes), today: d === today });
  }
  return out;
}

export const RECENT_DAYS = 30;
export const WEAK_MIN_JUDGED = 5;
const inRecent = (s: PracticeSession, now: number, clock: Clock) => {
  const today = clock.day(now);
  const d = clock.day(s.startedAt);
  return d > today - RECENT_DAYS && d <= today;
};

export interface WeakChord { name: string; judged: number; wrong: number; rate: number }

/**
 * 자주 틀린 코드 상위 3: 최근 30일(오늘 포함), 판정 수(맞음+틀림, 불확실 제외) 5회 이상, 틀린 적이 있는 코드.
 * 틀린 비율 높은 순 → 판정 수 많은 순 → 이름 순. 표기 차이(A#·Bb)는 같은 코드.
 */
export function weakChords(list: PracticeSession[], now: number, clock: Clock): WeakChord[] {
  const acc = new Map<string, { judged: number; wrong: number }>();
  for (const s of list) {
    if (!inRecent(s, now, clock) || !Array.isArray(s.events)) continue;
    for (const e of s.events) {
      if (e.chord !== 'match' && e.chord !== 'mismatch') continue;
      const k = chordKey(e.expected);
      if (!k) continue;
      const a = acc.get(k) ?? { judged: 0, wrong: 0 };
      a.judged++;
      if (e.chord === 'mismatch') a.wrong++;
      acc.set(k, a);
    }
  }
  return [...acc.entries()]
    .filter(([, a]) => a.judged >= WEAK_MIN_JUDGED && a.wrong > 0)
    .map(([name, a]) => ({ name, judged: a.judged, wrong: a.wrong, rate: a.wrong / a.judged }))
    .sort((x, y) => y.rate - x.rate || y.judged - x.judged || x.name.localeCompare(y.name))
    .slice(0, 3);
}

/** 자주 안 울린 줄 상위 2: 최근 30일 summary.mutedByString(높은 신뢰도 안 울림 횟수) 합. 0회 제외 */
export function weakStrings(list: PracticeSession[], now: number, clock: Clock): { stringIdx: number; count: number }[] {
  const sum = [0, 0, 0, 0];
  for (const s of list) {
    if (!inRecent(s, now, clock)) continue;
    const m = s.summary?.mutedByString;
    if (!Array.isArray(m)) continue;
    for (let i = 0; i < 4; i++) { const v = m[i]; if (typeof v === 'number' && Number.isFinite(v) && v > 0) sum[i]! += v; }
  }
  return sum.map((count, stringIdx) => ({ stringIdx, count }))
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count || a.stringIdx - b.stringIdx)
    .slice(0, 2);
}

/** 'drill:C|Am' → ['C','Am'] */
export function parseDrillId(songId: string): [string, string] | null {
  const m = /^drill:([^|]+)\|([^|]+)$/.exec(songId);
  return m ? [m[1]!, m[2]!] : null;
}

export function sessionTitle(s: PracticeSession, songs: { id: string; title: string }[]): string {
  const pair = parseDrillId(s.songId);
  if (pair) return `전환 연습 ${displayName(pair[0])}↔${displayName(pair[1])}`;
  return songs.find((x) => x.id === s.songId)?.title ?? '지운 곡';
}

const pad2 = (n: number) => String(n).padStart(2, '0');
/** '12. 7.(월) 09:05' */
export function dateTimeLabel(ts: number, clock: Clock): string {
  const p = clock.parts(ts);
  return `${p.mo}. ${p.d}.(${WEEKDAY_KO[weekdayIdx(dayNumber(p.y, p.mo, p.d))]}) ${pad2(p.h)}:${pad2(p.mi)}`;
}

export interface RecentItem {
  id: string;
  title: string;
  when: string;
  /** 코드 맞음 % (맞음 ÷ (맞음+틀림)). 코드 판정이 없으면 null */
  chordPct: number | null;
  timingPct: number | null;
  /** 열 곡 id(전환 연습이거나 지운 곡이면 null) */
  songId: string | null;
  drill: [string, string] | null;
  /** 리텐션 1차 ⑤: 반주 따라 치기면 그 시간(초). 판정이 없어 코드·박자 칸 대신 보인다 */
  playSec: number | null;
}

export function recentItems(list: PracticeSession[], songs: { id: string; title: string }[], clock: Clock): RecentItem[] {
  return [...list].sort((a, b) => b.startedAt - a.startedAt).map((s) => {
    const drill = parseDrillId(s.songId);
    const evs = Array.isArray(s.events) ? s.events : [];
    const judged = evs.filter((e) => e.chord === 'match' || e.chord === 'mismatch').length;
    const known = !drill && songs.some((x) => x.id === s.songId);
    return {
      id: s.id,
      title: sessionTitle(s, songs),
      when: dateTimeLabel(s.startedAt, clock),
      chordPct: judged ? Math.round((s.summary?.chordMatchRate ?? 0) * 100) : null,
      timingPct: evs.length ? Math.round((s.summary?.timingOkRate ?? 0) * 100) : null,
      songId: known ? s.songId : null,
      drill,
      playSec: s.kind === 'play' ? sessionDuration(s).sec : null,
    };
  });
}

/**
 * 초 → 글자(재작업 중1, 한 가지 규칙 = 내림): 0 → '0분', 1분 미만 → '1분 미만', 1시간 미만 → '1분 30초'·'12분',
 * 1시간 이상 → '1시간 5분'·'2시간'. 합계는 반올림 없이 초로 더한 값을 넣는다.
 */
export function durationLabel(sec: number): string {
  const t = Number.isFinite(sec) && sec > 0 ? sec : 0;
  if (t === 0) return '0분';
  if (t < 60) return '1분 미만';
  const whole = Math.floor(t);
  const m = Math.floor(whole / 60);
  if (m < 60) return whole % 60 ? `${m}분 ${whole % 60}초` : `${m}분`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h}시간 ${m % 60}분` : `${h}시간`;
}

/** 리텐션 1차 측정: 새 기록이 마지막 기록에서 7일 이상 지나 저장되는지(같은 id 덮어쓰기는 아님) */
export function isReturnAfter7d(list: readonly PracticeSession[], rec: PracticeSession): boolean {
  if (list.some((x) => x.id === rec.id)) return false;
  let last = -Infinity;
  for (const x of list) if (x.startedAt < rec.startedAt) last = Math.max(last, x.startedAt);
  return Number.isFinite(last) && rec.startedAt - last >= 7 * DAY_MS;
}
