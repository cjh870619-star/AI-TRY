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
    const r = timingOnly ? x.summary?.timingOkRate : x.summary?.chordMatchRate;
    if (typeof r !== 'number' || !Number.isFinite(r)) continue;
    const pct = Math.round(r * 100);
    if (!best || pct > best.pct || (pct === best.pct && x.startedAt > best.at)) best = { label: timingOnly ? '박자' : '코드', pct, at: x.startedAt };
  }
  return { nth: n + 1, best };
}
