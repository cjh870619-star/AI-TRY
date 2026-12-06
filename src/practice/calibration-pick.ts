/** 저장된 보정 기록 고르기·상태 표시(순수) */
import type { Calibration, Tuning } from '../store/types.ts';
import type { EvalCalibration } from '../dsp/eval/index.ts';

export const RECAL_DAYS = 30;

/** 같은 튜닝의 가장 최근 보정(sampleRate가 주어지면 같은 것만) */
export function pickCalibration(list: Calibration[], tuning: Tuning, sampleRate?: number): Calibration | undefined {
  return list
    .filter((c) => c.tuning === tuning && (sampleRate === undefined || c.sampleRate === sampleRate))
    .sort((a, b) => b.createdAt - a.createdAt)[0];
}

export type CalibState = 'none' | 'ok' | 'stale';
export function calibState(c: Calibration | undefined, now = Date.now()): CalibState {
  if (!c) return 'none';
  return now - c.createdAt > RECAL_DAYS * 86_400_000 ? 'stale' : 'ok';
}

export function toEval(c: Calibration): EvalCalibration {
  return {
    sampleRate: c.sampleRate, tuning: c.tuning, a4: c.a4, noiseFloorDb: c.noiseFloorDb, noiseFftSize: c.noiseFftSize,
    noiseRmsDb: c.noiseRmsDb, strings: c.strings.map((s) => ({ ...s, harmonicRatios: [...s.harmonicRatios] })),
    latencyMs: c.latencyMs, latencyMethod: c.latencyMethod,
  };
}

export function fromEval(e: EvalCalibration, id: string, createdAt: number): Calibration {
  return { id, createdAt, ...toEval({ ...e, id, createdAt } as Calibration) };
}

export function fmtDateTime(t: number): string {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}. ${p(d.getHours())}:${p(d.getMinutes())}`;
}
