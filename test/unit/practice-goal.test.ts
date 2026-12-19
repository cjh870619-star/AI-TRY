// 오늘의 연습 목표·주 단위 연속(추천안 1차, 리텐션 1차 ①)
import { describe, it, expect } from 'vitest';
import { goalView, normalizeGoal, todaySec } from '../../src/practice/practice-goal.ts';
import { fixedOffsetClock } from '../../src/ui/history-model.ts';
import type { PracticeSession } from '../../src/store/types.ts';

const ck = fixedOffsetClock(540);
const KST = (s: string) => Date.parse(`${s}+09:00`);
const ses = (at: string, sec: number): PracticeSession => ({
  id: at, songId: 'x', startedAt: KST(at), durationSec: sec, bpm: 80, calibrationId: 'd', tuning: 'standard', events: [],
  summary: { chordMatchRate: 1, timingOkRate: 1, mutedByString: [0, 0, 0, 0] },
});

describe('연습 목표', () => {
  const list = [ses('2026-12-16T20:00:00', 300), ses('2026-12-17T08:00:00', 120), ses('2026-12-18T07:00:00', 240), ses('2026-12-18T23:50:00', 200)];
  const now = KST('2026-12-18T23:59:00');
  it('오늘 시간은 기기 날짜 기준 합', () => {
    expect(todaySec(list, now, ck)).toBe(440);
  });
  it('목표 없음: 오늘 분·주 연속', () => {
    expect(goalView(list, null, now, ck).text).toBe('오늘 7분 · 1주째');
  });
  it('목표 10분: 7/10, 5분이면 달성', () => {
    const v = goalView(list, { v: 1, minutes: 10 }, now, ck);
    expect(v.text).toBe('오늘 7/10분 · 1주째');
    expect(v.ratio).toBeCloseTo(440 / 600);
    expect(goalView(list, { v: 1, minutes: 5 }, now, ck)).toMatchObject({ reached: true, ratio: 1, text: '오늘 목표 달성(7분) · 1주째' });
  });
  it('기록 없음, 저장값 검사', () => {
    expect(goalView([], { v: 1, minutes: 10 }, now, ck).text).toBe('오늘 0/10분');
    expect(normalizeGoal({ minutes: 7 })).toBeNull();
    expect(normalizeGoal({ minutes: 15 })).toEqual({ v: 1, minutes: 15 });
  });
});
