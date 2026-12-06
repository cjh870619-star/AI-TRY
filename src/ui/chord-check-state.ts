/**
 * 코드 확인 화면 상태 전이(순수, test/unit/ui-chords-check-state.test.ts) — 품질검수 재작업 중1.
 * 스트럼 감지는 G 워커의 { type: 'chordcheckStrum', active } 신호로만 한다(이전의 소리 크기 상승 추정·900ms 조건 대체).
 *  - active:true  → '듣는 중'. 직전 결과가 있으면 흐리게 남긴다(다시 친 손 모양과 섞이지 않게).
 *  - 결과         → 새 결과로 덮고 흐림 해제, 최근 4개(저장 안 함), 다음 '연속 2번' 판단용 안 울린 줄 기록.
 *  - active:false 인데 그 사이 결과가 없음 → '판정하지 못함' 안내, 직전 결과는 흐린 채로 둔다.
 */
import type { ChordShape } from '../music/shapes.ts';
import { checkView, type CheckInput, type CheckView, type Look } from './chord-check-view.ts';

export interface CheckState<R extends CheckInput = CheckInput> {
  phase: 'ready' | 'listening' | 'result';
  result: R | null;
  /** 결과를 받은 그때의 화면 문구(직전 결과의 안 울린 줄까지 반영) */
  view: CheckView | null;
  /** 직전 결과를 흐리게(새 스트럼을 듣는 중이거나 판정 못함) */
  dim: boolean;
  missed: boolean;
  recent: { id: number; look: Look }[];
  prevMuted: number[];
  nextId: number;
  /** 마지막 활동 시각(ms) — 1분 무음 판단 */
  lastAct: number;
}

export type CheckEvent<R extends CheckInput = CheckInput> =
  | { type: 'strum'; active: boolean; now: number }
  | { type: 'result'; result: R; shape: Pick<ChordShape, 'frets' | 'fingers' | 'barre'>; now: number };

export function initialCheckState<R extends CheckInput = CheckInput>(now: number): CheckState<R> {
  return { phase: 'ready', result: null, view: null, dim: false, missed: false, recent: [], prevMuted: [], nextId: 0, lastAct: now };
}

export function reduceCheck<R extends CheckInput>(s: CheckState<R>, e: CheckEvent<R>): CheckState<R> {
  if (e.type === 'strum') {
    if (e.active) return { ...s, phase: 'listening', dim: s.result !== null, missed: false, lastAct: e.now };
    if (s.phase !== 'listening') return s;
    return { ...s, phase: s.result ? 'result' : 'ready', missed: true, lastAct: e.now };
  }
  const v = checkView(e.result, e.shape, { prevMuted: s.prevMuted });
  return {
    ...s, phase: 'result', result: e.result, view: v, dim: false, missed: false, lastAct: e.now, prevMuted: v.muted,
    recent: [...s.recent, { id: s.nextId, look: v.recent }].slice(-4), nextId: s.nextId + 1,
  };
}

/** 워커 메시지에서 스트럼 신호만 꺼낸다(다른 메시지·형식이 다르면 null) */
export function strumSignal(msg: unknown): boolean | null {
  const m = msg as { type?: unknown; active?: unknown } | null;
  if (!m || m.type !== 'chordcheckStrum' || typeof m.active !== 'boolean') return null;
  return m.active;
}
