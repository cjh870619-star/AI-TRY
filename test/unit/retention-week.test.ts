// 리텐션 1차 ①② (대표 승인 12. 19.): 주 단위 연속, 함께한 날
import { describe, it, expect } from 'vitest';
import { fixedOffsetClock, totalDays, weekStreak } from '../../src/ui/history-model.ts';
import type { PracticeSession } from '../../src/store/types.ts';

const ck = fixedOffsetClock(540);
const KST = (s: string) => Date.parse(`${s}+09:00`);
const ses = (at: string): PracticeSession => ({
  id: at, songId: 'x', startedAt: KST(at), durationSec: 60, bpm: 80, calibrationId: 'd', tuning: 'standard', events: [],
  summary: { chordMatchRate: 1, timingOkRate: 1, mutedByString: [0, 0, 0, 0] },
});
// 2026-12-14(월) ~ 12-20(일)이 이번 주
const now = KST('2026-12-19T10:00:00');

describe('주 단위 연속', () => {
  it('기록 없음 → 0', () => expect(weekStreak([], now, ck)).toBe(0));
  it('이번 주에 하루라도 → 1, 같은 주 여러 날도 1', () => {
    expect(weekStreak([ses('2026-12-14T08:00:00'), ses('2026-12-18T08:00:00')], now, ck)).toBe(1);
  });
  it('하루씩 빠져도 매주 있으면 이어짐: 3주', () => {
    expect(weekStreak([ses('2026-12-01T08:00:00'), ses('2026-12-13T21:00:00'), ses('2026-12-15T08:00:00')], now, ck)).toBe(3);
  });
  it('이번 주에 아직 없어도 지난주까지 이어졌으면 그대로', () => {
    expect(weekStreak([ses('2026-12-03T08:00:00'), ses('2026-12-13T08:00:00')], now, ck)).toBe(2);
  });
  it('지난주와 이번 주 모두 없으면 0(그 전 기록이 있어도)', () => {
    expect(weekStreak([ses('2026-11-30T08:00:00')], now, ck)).toBe(0);
  });
  it('한 주를 통째로 쉬면 그 앞은 안 셈', () => {
    expect(weekStreak([ses('2026-11-30T08:00:00'), ses('2026-12-16T08:00:00')], now, ck)).toBe(1);
  });
  it('일요일 밤 23:59(서울)는 그 주', () => {
    expect(weekStreak([ses('2026-12-13T23:59:00')], KST('2026-12-14T00:01:00'), ck)).toBe(1);
  });
});

describe('함께한 날', () => {
  it('기록 없음', () => expect(totalDays([], now, ck)).toEqual({ days: 0, since: null }));
  it('같은 날 여러 번은 1일, 가장 이른 날', () => {
    expect(totalDays([ses('2026-12-18T08:00:00'), ses('2026-12-18T20:00:00'), ses('2026-10-03T09:00:00')], now, ck)).toEqual({ days: 2, since: '2026. 10. 3.' });
  });
  it('미래 시각 기록(기기 시계 오류)은 뺀다', () => {
    expect(totalDays([ses('2027-01-05T08:00:00'), ses('2026-12-18T08:00:00')], now, ck)).toEqual({ days: 1, since: '2026. 12. 18.' });
  });
});
