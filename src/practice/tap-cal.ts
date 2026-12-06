/**
 * 탭 보정 진행(개발팀 C 3차): 클릭을 0.6초 간격으로 최대 32번 내고, 탭(마이크 두드림 또는 화면 터치)마다
 * 개발팀 D의 evaluateTapCalibration으로 확정(ok)·계속(more)·처음부터(retry)를 정한다. 화면과 분리한 순수 로직.
 */
import { evaluateTapCalibration, TAP_CALIBRATION_DEFAULTS, type TapCalibrationResult } from '../dsp/eval/index.ts';

export const TAP_INTERVAL_S = 0.6;
export const TAP_MAX_CLICKS = TAP_CALIBRATION_DEFAULTS.maxTotalTaps;
/** 연속 retry가 이 횟수가 되면 '루프백 다시 시도' 또는 '보정 없이 진행'을 고르게 함 */
export const TAP_RETRY_LIMIT = 3;
/** 마지막 클릭 뒤 이만큼 기다렸다가 끝 처리 */
export const TAP_TAIL_S = 0.8;

export class TapRun {
  readonly clickTimes: number[];
  readonly taps: number[] = [];
  private scheduled = 0;
  private stopped = false;
  last: TapCalibrationResult | null = null;

  constructor(t0: number, n = TAP_MAX_CLICKS, interval = TAP_INTERVAL_S) {
    this.clickTimes = Array.from({ length: n }, (_, i) => t0 + i * interval);
  }

  /** ok·retry로 끝났거나 멈췄는가 */
  get done(): boolean { return this.stopped; }
  get endTime(): number { return this.clickTimes[this.clickTimes.length - 1]! + TAP_TAIL_S; }

  /** 지금(now)부터 lookahead 초 안에 울릴, 아직 예약하지 않은 클릭 시각 */
  due(now: number, lookahead: number): number[] {
    if (this.stopped) return [];
    const out: number[] = [];
    while (this.scheduled < this.clickTimes.length && this.clickTimes[this.scheduled]! <= now + lookahead) out.push(this.clickTimes[this.scheduled++]!);
    return out;
  }

  stop(): void { this.stopped = true; }

  tap(t: number): TapCalibrationResult {
    this.taps.push(t);
    const r = evaluateTapCalibration(this.taps, this.clickTimes.filter((c) => c <= t + 0.1));
    this.last = r;
    if (r.status !== 'more') this.stop();
    return r;
  }

  /** 클릭이 모두 끝났을 때: 아직 more면 retry로 바꿔 이유를 붙인다 */
  finish(): TapCalibrationResult {
    this.stop();
    const r = this.last && this.last.status !== 'more' ? this.last : evaluateTapCalibration(this.taps, this.clickTimes);
    if (r.status !== 'more') return r;
    return { ...r, status: 'retry', ok: false, reason: `클릭이 끝날 때까지 충분히 맞춰 누르지 못했습니다(${r.nUsed}/${TAP_CALIBRATION_DEFAULTS.minTaps}). 처음부터 다시 누르세요` };
  }
}

/** 진행 표시: '3 / 8' 또는 '9 / 8 · ±21ms' */
export function tapProgress(r: Pick<TapCalibrationResult, 'nUsed' | 'expectedErrorMs'>): string {
  const base = `${r.nUsed} / ${TAP_CALIBRATION_DEFAULTS.minTaps}`;
  return Number.isFinite(r.expectedErrorMs) ? `${base} · ±${Math.round(r.expectedErrorMs)}ms` : base;
}
