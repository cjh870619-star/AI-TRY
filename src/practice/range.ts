/**
 * 구간 반복 연습(4차 U4): 곡 전체 박 이벤트(model.buildPracticeEvents)에서 [시작 마디, 끝 마디]만 골라 반복 횟수만큼 이어 붙인다.
 * 평가 엔진(src/dsp/**)은 그대로 쓰고, 넘기는 이벤트 목록만 바꾼다. 박은 0부터 끊김 없이 이어지고(반복 사이 카운트인 없음),
 * bar·chord·운지는 곡 원래 값이라 결과(마디별 판정)가 곡 마디 번호로 나온다.
 */
import type { TimeSig } from '../accomp/patterns.ts';
import { buildPracticeEvents, type PracticePlan } from './model.ts';
import type { PracticeSession } from '../store/types.ts';

export const REPEAT_MIN = 1;
export const REPEAT_MAX = 5;
export const REPEAT_DEFAULT = 2;

export function clampRepeats(n: number): number {
  if (!Number.isFinite(n)) return REPEAT_DEFAULT;
  return Math.max(REPEAT_MIN, Math.min(REPEAT_MAX, Math.round(n)));
}

/** 저장된 구간 값 검사: [시작, 끝](1부터, 끝 포함)을 곡 마디 안으로 맞춘다. 잘못된 값·빈 곡이면 null */
export function normalizeRange(r: unknown, barCount: number): [number, number] | null {
  if (!Array.isArray(r) || r.length !== 2 || barCount < 1) return null;
  const [a, b] = r as unknown[];
  if (typeof a !== 'number' || typeof b !== 'number' || !Number.isFinite(a) || !Number.isFinite(b)) return null;
  const c = (x: number) => Math.max(1, Math.min(barCount, Math.floor(x)));
  const s = c(Math.min(a, b)), e = c(Math.max(a, b));
  return [s, e];
}

export interface RangePlan extends PracticePlan {
  /** [시작 마디, 끝 마디](1부터, 끝 포함) */
  range: [number, number];
  repeats: number;
  /** 한 바퀴 박 수 */
  loopBeats: number;
}

/**
 * @param range [시작 마디, 끝 마디](1부터, 끝 포함)
 * @param fromBar 이어서 하기: 펼친(반복을 이어 붙인) 마디 번호(0부터). 그 앞 박은 잘라내고 offsetBeats로 돌려준다
 */
export function buildRangePracticeEvents(
  chordpro: string, timeSig: TimeSig, range: [number, number], repeats: number, fromBar = 0, opts: { timingOnly?: boolean } = {},
): RangePlan {
  const full = buildPracticeEvents(chordpro, timeSig, 0, opts);
  const bpb = full.beatsPerBar;
  const r = normalizeRange(range, full.barCount) ?? [1, Math.max(1, full.barCount)];
  const n = clampRepeats(repeats);
  const startBeat = (r[0] - 1) * bpb;
  const loopBeats = (r[1] - r[0] + 1) * bpb;
  const inLoop = full.events.map((ev, i) => ({ ev, line: full.lineOf[i]! })).filter((x) => x.ev.beat >= startBeat && x.ev.beat < startBeat + loopBeats);
  const offsetBeats = Math.max(0, Math.floor(fromBar)) * bpb;
  const events: PracticePlan['events'] = [];
  const lineOf: number[] = [];
  for (let k = 0; k < n; k++) {
    for (const x of inLoop) {
      const beat = k * loopBeats + (x.ev.beat - startBeat);
      if (beat < offsetBeats) continue;
      const e = { ...x.ev, beat: beat - offsetBeats };
      if (x.ev.frets) e.frets = [...x.ev.frets];
      events.push(e);
      lineOf.push(x.line);
    }
  }
  return { events, lineOf, beatsPerBar: bpb, barCount: full.barCount, offsetBeats, range: r, repeats: n, loopBeats };
}

/** 펼친 박(절대, offsetBeats 포함) → 몇 번째 반복인지(1부터) */
export function lapOf(plan: RangePlan, absBeat: number): number {
  return Math.min(plan.repeats, Math.floor(Math.max(0, absBeat) / Math.max(1, plan.loopBeats)) + 1);
}

/** 펼친 마디(0부터, 반복을 이어 붙인 기준) → 곡 마디 번호(1부터)·몇 번째 반복(1부터) */
export function barOfLinear(plan: RangePlan, linearBar: number): { bar: number; lap: number } {
  const len = plan.range[1] - plan.range[0] + 1;
  const b = Math.max(0, Math.floor(linearBar));
  return { bar: plan.range[0] + (b % len), lap: Math.min(plan.repeats, Math.floor(b / len) + 1) };
}

/**
 * 한 번 진행한(시작~멈춤) 실제 연주 시간(초). 품질검수 하10: 전환 연습(drill.playedSec)과 같은 기준 —
 * 첫 박(카운트인 끝)부터 멈춘 박까지, 계획 길이까지. 카운트인 중 멈추면 0. 자동 멈춤이면 stopBeat = 무음이 시작된 박.
 * @param stopBeat 계획 기준 박(0 = 첫 박, 음수 = 카운트인). 끝까지 쳤으면 Infinity
 */
export function segmentPlayedSec(o: { stopBeat: number; totalBeats: number; bpm: number }): number {
  const b = Math.max(0, Math.min(o.totalBeats, o.stopBeat));
  return o.bpm > 0 ? (b * 60) / o.bpm : 0;
}

/**
 * 곡 연습 기록(4차 저장 형식, store/types.ts PM 확정): kind 'song', durationSec = 실제 연주 시간(초, 내림, 0 이상 — 전환 연습과 같음),
 * range = 구간 연습일 때만.
 */
export function songRecord(s: PracticeSession, playedSec: number, range: [number, number] | null, completed = false): PracticeSession {
  const out: PracticeSession = { ...s, kind: 'song', durationSec: Math.max(0, Math.floor(playedSec + 1e-9)) };
  if (range) out.range = [range[0], range[1]];
  // 리텐션 1차 ⑥: 곡 전체 연습이 끝까지 간 경우만(구간 반복은 넣지 않음)
  else if (completed) out.completed = true;
  return out;
}

/** 화면 표기: [2,3] → '2~3마디', [3,3] → '3마디' */
export function rangeLabel(r: [number, number]): string {
  return r[0] === r[1] ? `${r[0]}마디` : `${r[0]}~${r[1]}마디`;
}
