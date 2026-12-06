// Wires an AudioSource to the DSP worker and exposes results/state to the UI.
import type { AudioSource, SourceInfo, SourceState } from './source.ts';
import type { TunerResult } from '../dsp/tuner.ts';
import type { Tuning } from '../dsp/tuning.ts';
import type { WorkerIn } from './dsp.worker.ts';

export interface TunerSessionEvents {
  onResult(r: TunerResult): void;
  onState(s: SourceState, detail?: string): void;
}

export class TunerSession {
  private worker: Worker | null = null;
  info: SourceInfo | null = null;
  constructor(private readonly source: AudioSource, private readonly ev: TunerSessionEvents) {
    source.onState((s, d) => ev.onState(s, d));
  }

  /** noiseFloorDb: 기기 보정의 잡음 RMS(dBFS). 없으면 엔진의 적응형 잡음 바닥 */
  async start(tuning: Tuning, a4: number, noiseFloorDb?: number): Promise<void> {
    const ch = new MessageChannel();
    const worker = new Worker(new URL('./dsp.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ type: 'result'; result: TunerResult }>) => {
      if (e.data?.type === 'result') this.ev.onResult(e.data.result);
    };
    this.worker = worker;
    try {
      this.info = await this.source.start(ch.port1);
    } catch (e) {
      worker.terminate();
      this.worker = null;
      throw e;
    }
    const init: WorkerIn = { type: 'init', sampleRate: this.info.sampleRate, tuning, a4, port: ch.port2, ...(noiseFloorDb !== undefined ? { noiseFloorDb } : {}) };
    worker.postMessage(init, [ch.port2]);
  }

  configure(tuning: Tuning, a4: number): void {
    this.worker?.postMessage({ type: 'config', tuning, a4 } satisfies WorkerIn);
  }

  /** 줄 고정(1~4) 또는 null = 자동. 엔진(개발팀 A)에 setLockedString이 있으면 워커가 전달 */
  setLockedString(n: number | null): void {
    this.worker?.postMessage({ type: 'lock', string: n } satisfies WorkerIn);
  }

  resume(): Promise<void> { return this.source.resume(); }

  async stop(): Promise<void> {
    await this.source.stop();
    this.worker?.terminate();
    this.worker = null;
  }
}
