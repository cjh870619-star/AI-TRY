// P3-2 박자 판정(11_plan 3.4): 기대 박 = 시작 시각 + n·60/BPM, 측정 = 온셋 − 지연,
// |Δ| ≤ TIMING_TOL_MS(80ms) 정확, 그보다 이르면 빠름, 늦으면 느림, 판정 창(이웃 간격의 절반, 최대 반 박) 안에 없으면 누락. 탐욕 배정.
import type { TimingVerdict } from './types.ts';

/** 12. 18. 대표 요청으로 50 → 80ms(입문자에게 너무 엄격). 박자 판정 화면 글자도 이 값을 쓴다 */
export const TIMING_TOL_MS = 80;

export interface Window { lo: number; hi: number }

/** 기대 시각마다 판정 창. 이웃 기대 시각과의 간격 절반, 최대 반 박. 창끼리 겹치지 않는다. */
export function eventWindows(times: number[], beatSec: number): Window[] {
  const half = beatSec / 2;
  return times.map((t, i) => {
    const prev = i > 0 ? (t - times[i - 1]) / 2 : half;
    const next = i + 1 < times.length ? (times[i + 1] - t) / 2 : half;
    return { lo: t - Math.min(half, prev), hi: t + Math.min(half, next) };
  });
}

export function classifyOffset(deltaMs: number, tolMs = TIMING_TOL_MS): Exclude<TimingVerdict, 'missed'> {
  if (deltaMs < -tolMs) return 'early';
  if (deltaMs > tolMs) return 'late';
  return 'ok';
}

export interface Assigned { onsetTime: number | null; deltaMs: number | null; verdict: TimingVerdict }

/**
 * 오프라인 배정(세션은 같은 규칙을 스트리밍으로 적용): 각 기대 시각의 창 안에서 가장 이른 온셋.
 * onsetTimes는 입력 시계 기준, latencySec를 빼서 연주 시각으로 바꾼다.
 */
export function assignOnsets(eventTimes: number[], onsetTimes: number[], beatSec: number, latencySec: number, tolMs = TIMING_TOL_MS): Assigned[] {
  const w = eventWindows(eventTimes, beatSec);
  const played = onsetTimes.map((t) => t - latencySec).sort((a, b) => a - b);
  return eventTimes.map((t, i) => {
    const o = played.find((p) => p >= w[i].lo && p < w[i].hi);
    if (o === undefined) return { onsetTime: null, deltaMs: null, verdict: 'missed' };
    const d = (o - t) * 1000;
    return { onsetTime: o, deltaMs: d, verdict: classifyOffset(d, tolMs) };
  });
}
