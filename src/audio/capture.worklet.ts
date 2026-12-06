// AudioWorklet: collects 128-sample render quanta of channel 0 and forwards them in
// chunks of CHUNK samples to a MessagePort (connected directly to the DSP worker).
/// <reference lib="webworker" />

declare const sampleRate: number;
declare const currentTime: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
  constructor();
}
declare function registerProcessor(name: string, ctor: unknown): void;

const CHUNK = 1024;

class CaptureProcessor extends AudioWorkletProcessor {
  private out: MessagePort | null = null;
  private buf = new Float32Array(CHUNK);
  private n = 0;
  /** 묶음 첫 샘플의 AudioContext 시각(연습 평가 박 맞추기용) */
  private t0 = 0;
  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent) => {
      if (e.data?.type === 'port') this.out = e.data.port as MessagePort;
    };
    this.port.postMessage({ type: 'ready', sampleRate });
  }
  process(inputs: Float32Array[][]): boolean {
    const ch = inputs[0]?.[0];
    if (ch && this.out) {
      for (let i = 0; i < ch.length; i++) {
        if (this.n === 0) this.t0 = currentTime + i / sampleRate;
        this.buf[this.n++] = ch[i];
        if (this.n === CHUNK) {
          const data = this.buf;
          this.out.postMessage({ type: 'pcm', data, t: this.t0 }, [data.buffer]);
          this.buf = new Float32Array(CHUNK);
          this.n = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('capture', CaptureProcessor);
