/** 마이크(공유 AudioContext) → eval.worker 연결. 보정·연습·검증 기록 화면이 함께 쓴다 */
import { WebMicSource } from '../audio/web-mic-source.ts';
import type { SourceState } from '../audio/source.ts';
import type { EvalIn, EvalOut } from '../audio/eval.worker.ts';
import type { Tuning } from '../dsp/eval/index.ts';

export class EvalMic {
  private worker: Worker | null = null;
  private source: WebMicSource;
  private handlers = new Set<(m: EvalOut) => void>();
  firstTime: Promise<number>;
  private resolveFirst!: (t: number) => void;

  constructor(readonly ctx: AudioContext, onState: (s: SourceState, d?: string) => void) {
    this.source = new WebMicSource(ctx);
    this.source.onState(onState);
    this.firstTime = new Promise((r) => (this.resolveFirst = r));
  }

  async start(mode: 'calib' | 'practice' | 'tune' | 'chordcheck', tuning: Tuning, a4: number): Promise<void> {
    const ch = new MessageChannel();
    const w = new Worker(new URL('../audio/eval.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<EvalOut>) => {
      if (e.data.type === 'first') this.resolveFirst(e.data.time);
      for (const h of this.handlers) h(e.data);
    };
    this.worker = w;
    let info;
    try {
      info = await this.source.start(ch.port1);
    } catch (e) {
      w.terminate();
      this.worker = null;
      throw e;
    }
    this.post({ type: 'init', mode, sampleRate: info.sampleRate, port: ch.port2, tuning, a4 }, [ch.port2]);
  }

  on(h: (m: EvalOut) => void): () => void {
    this.handlers.add(h);
    return () => this.handlers.delete(h);
  }

  post(m: EvalIn, t: Transferable[] = []): void { this.worker?.postMessage(m, t); }

  /** 다음 특정 응답 하나를 기다린다 */
  wait<T extends EvalOut['type']>(type: T, timeoutMs = 10_000): Promise<Extract<EvalOut, { type: T }>> {
    return new Promise((resolve, reject) => {
      const to = setTimeout(() => { off(); reject(new Error(`${type} 응답 없음`)); }, timeoutMs);
      const off = this.on((m) => {
        if (m.type === type) { clearTimeout(to); off(); resolve(m as Extract<EvalOut, { type: T }>); }
      });
    });
  }

  async stop(): Promise<void> {
    await this.source.stop().catch(() => undefined);
    this.worker?.terminate();
    this.worker = null;
    this.handlers.clear();
  }
}

export function newAudioContext(): AudioContext {
  const AC: typeof AudioContext = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  return new AC({ latencyHint: 'interactive' });
}

/** 보정 지연 측정용 클릭(2 kHz 감쇠 사인 15ms) — 루프백 상관의 기준 파형과 같음 */
export function clickTemplate(sr: number): Float32Array {
  const n = Math.round(0.015 * sr);
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) { const t = i / sr; y[i] = Math.exp(-t / 0.003) * Math.sin(2 * Math.PI * 2000 * t); }
  return y;
}

export function scheduleClicks(ctx: AudioContext, wave: Float32Array, times: number[], gain = 0.8): void {
  const buf = ctx.createBuffer(1, wave.length, ctx.sampleRate);
  buf.copyToChannel(wave as Float32Array<ArrayBuffer>, 0);
  const g = ctx.createGain();
  g.gain.value = gain;
  g.connect(ctx.destination);
  for (const t of times) {
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.connect(g);
    s.start(t);
  }
}

/** e2e 시험 전용 박 맞추기(가짜 마이크 WAV는 클릭을 듣지 못하므로 파일 시간축에 박 0을 둔다) */
export function e2eBeat0(): number | null {
  const v = (window as unknown as { __ukeE2E?: { beat0FileSec?: number } }).__ukeE2E?.beat0FileSec;
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}
