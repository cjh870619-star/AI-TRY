/**
 * 같은 곡 지난 기록(리텐션 1차 ③⑤, 대표 승인 12. 19.). 결과 비교·'몇 번째'·'가장 좋았던 기록'이 모두 같은 기준을 쓴다:
 * 같은 곡, 곡 전체 연습만(전환 연습·구간 연습·반주 따라 치기 제외), 이번 연습보다 먼저 시작한 것.
 */
import type { PracticeSession } from '../store/types.ts';

export function comparable(x: PracticeSession, songId: string, before: number): boolean {
  return x.songId === songId && x.kind !== 'drill' && x.kind !== 'play' && !x.range && x.startedAt < before;
}

/** 같은 곡의 직전 연습(가장 최근) */
export function previousOf(list: readonly PracticeSession[] | null | undefined, songId: string, before: number): PracticeSession | undefined {
  let best: PracticeSession | undefined;
  for (const x of list ?? []) if (comparable(x, songId, before) && (!best || x.startedAt > best.startedAt)) best = x;
  return best;
}

/** 코드 판정(맞음·틀림)이 한 번이라도 있었던 기록인지. 빠르기가 빨라 박자만 판정한 기록은 코드 0%로 저장되므로 코드 비교에서 뺀다 */
export function chordJudged(x: PracticeSession): boolean {
  return Array.isArray(x.events) && x.events.some((e) => e.chord === 'match' || e.chord === 'mismatch');
}

/** 결과 비교에 넘길 직전 기록 값: 코드 판정이 없던 기록이면 코드는 비교하지 않음(NaN) */
export function comparableSummary(prev: PracticeSession | undefined): { chordMatchRate: number; timingOkRate: number } | undefined {
  if (!prev?.summary) return undefined;
  return { chordMatchRate: chordJudged(prev) ? prev.summary.chordMatchRate : NaN, timingOkRate: prev.summary.timingOkRate };
}

export interface SongRecord {
  /** 이번 연습이 이 곡 몇 번째인지(이번 포함) */
  nth: number;
  /** 지난 기록 중 가장 좋았던 것(코드 맞음 기준, 박자만 판정이면 박자). 지난 기록이 없으면 null */
  best: { label: '코드' | '박자'; pct: number; at: number } | null;
}

export function songRecordOf(list: readonly PracticeSession[] | null | undefined, songId: string, before: number, timingOnly = false): SongRecord {
  let n = 0;
  let best: SongRecord['best'] = null;
  for (const x of list ?? []) {
    if (!comparable(x, songId, before)) continue;
    n++;
    if (!timingOnly && !chordJudged(x)) continue;
    const r = timingOnly ? x.summary?.timingOkRate : x.summary?.chordMatchRate;
    if (typeof r !== 'number' || !Number.isFinite(r)) continue;
    const pct = Math.round(r * 100);
    if (!best || pct > best.pct || (pct === best.pct && x.startedAt > best.at)) best = { label: timingOnly ? '박자' : '코드', pct, at: x.startedAt };
  }
  return { nth: n + 1, best };
}

/** 리텐션 1차 ⑥ 기준: 코드 맞음 70% 이상(배우기 길 LEARN_MATCH_MIN과 같은 값) */
export const FINISH_MATCH_MIN = 0.7;

/** 끝까지 쳐 본 연습인지: 곡 전체 연습(구간·전환·따라 치기 아님) + 끝까지 감(completed) + 코드 70% 이상 */
export function isFinish(x: PracticeSession): boolean {
  if (x.kind === 'drill' || x.kind === 'play' || x.range || x.completed !== true) return false;
  const r = x.summary?.chordMatchRate;
  return typeof r === 'number' && Number.isFinite(r) && r >= FINISH_MATCH_MIN;
}

/** 끝까지 쳐 본 곡: 곡마다 처음 넘은 날(오래된 것부터) */
export function finishedSongs(list: readonly PracticeSession[]): { songId: string; firstAt: number }[] {
  const first = new Map<string, number>();
  for (const x of list) if (isFinish(x)) first.set(x.songId, Math.min(first.get(x.songId) ?? Infinity, x.startedAt));
  return [...first.entries()].map(([songId, firstAt]) => ({ songId, firstAt })).sort((a, b) => a.firstAt - b.firstAt);
}

/** 이번 기록이 그 곡의 첫 '끝까지 쳐 본' 연습인지(같은 id의 이전 저장본은 무시) */
export function isFirstFinish(rec: PracticeSession, list: readonly PracticeSession[] | null | undefined): boolean {
  return isFinish(rec) && !(list ?? []).some((x) => x.id !== rec.id && x.songId === rec.songId && isFinish(x));
}
