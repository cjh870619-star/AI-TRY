/**
 * 오늘의 연습 목표(추천안 1차, 대표 지시 12. 18.): 하루 목표 시간(분)과 오늘 한 시간, 주 단위 연속(리텐션 1차 ①: 일 단위 연속은 보이지 않음).
 * 계정 없이 기기 안에서만 센다(연습 기록의 시간 합). 순수 함수.
 */
import type { PracticeSession } from '../store/types.ts';
import { sessionDuration, weekStreak, type Clock } from '../ui/history-model.ts';

export const GOAL_KEY = 'practiceGoal';
export const GOAL_CHOICES = [5, 10, 15, 20, 30] as const;
export type GoalMinutes = (typeof GOAL_CHOICES)[number];
export interface PracticeGoal { v: 1; minutes: GoalMinutes }

export function normalizeGoal(x: unknown): PracticeGoal | null {
  if (typeof x !== 'object' || x === null) return null;
  const m = (x as Record<string, unknown>).minutes;
  return (GOAL_CHOICES as readonly number[]).includes(m as number) ? { v: 1, minutes: m as GoalMinutes } : null;
}

export function todaySec(list: readonly PracticeSession[], now: number, clock: Clock): number {
  const today = clock.day(now);
  return list.filter((s) => clock.day(s.startedAt) === today).reduce((a, s) => a + sessionDuration(s).sec, 0);
}

export interface GoalView {
  /** 목표(분), 없으면 null */
  goal: number | null;
  /** 오늘 연습한 분(내림) */
  doneMin: number;
  /** 0~1 */
  ratio: number;
  reached: boolean;
  /** 주 단위 연속(N주째) */
  streak: number;
  /** 한 줄 글(라이브러리·기록 화면 공용) */
  text: string;
}

export function goalView(list: readonly PracticeSession[], goal: PracticeGoal | null, now: number, clock: Clock): GoalView {
  const sec = todaySec(list, now, clock);
  const doneMin = Math.floor(sec / 60);
  const streak = weekStreak(list, now, clock);
  const st = streak ? ` · ${streak}주째` : '';
  if (!goal) return { goal: null, doneMin, ratio: 0, reached: false, streak, text: `오늘 ${doneMin}분${st}` };
  const ratio = Math.min(1, sec / (goal.minutes * 60));
  const reached = sec >= goal.minutes * 60;
  return { goal: goal.minutes, doneMin, ratio, reached, streak, text: reached ? `오늘 목표 달성(${doneMin}분)${st}` : `오늘 ${doneMin}/${goal.minutes}분${st}` };
}
