// DSP worker: receives PCM blocks on a dedicated port and runs the tuner engine.
/// <reference lib="webworker" />
import { createTuner, type Tuner } from '../dsp/tuner.ts';
import type { Tuning } from '../dsp/tuning.ts';

export type WorkerIn =
  | { type: 'init'; sampleRate: number; tuning: Tuning; a4: number; port: MessagePort; noiseFloorDb?: number }
  | { type: 'config'; tuning?: Tuning; a4?: number }
  | { type: 'reset' }
  | { type: 'lock'; string: number | null };

let tuner: Tuner | null = null;
const BLOCK = 128;

self.onmessage = (e: MessageEvent<WorkerIn>) => {
  const m = e.data;
  if (m.type === 'init') {
    tuner = createTuner({ sampleRate: m.sampleRate, tuning: m.tuning, a4: m.a4, ...(m.noiseFloorDb !== undefined ? { noiseFloorDb: m.noiseFloorDb } : {}) });
    m.port.onmessage = (ev: MessageEvent<{ type: 'pcm'; data: Float32Array }>) => {
      if (!tuner || ev.data?.type !== 'pcm') return;
      const d = ev.data.data;
      for (let i = 0; i < d.length; i += BLOCK) {
        const r = tuner.push(d.subarray(i, Math.min(d.length, i + BLOCK)));
        if (r) (self as unknown as Worker).postMessage({ type: 'result', result: r });
      }
    };
  } else if (m.type === 'config' && tuner) {
    if (m.tuning) tuner.setTuning(m.tuning);
    if (m.a4) tuner.setA4(m.a4);
  } else if (m.type === 'lock') {
    // 줄 고정(개발팀 A 2차 재작업 API). 1~4 또는 null(자동)
    tuner?.setLockedString(m.string);
  } else if (m.type === 'reset') {
    tuner?.reset();
  }
};
