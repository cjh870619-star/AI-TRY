/**
 * 마이크 탭(개발팀 C 3차): 책상·우쿨렐레 몸통을 두드린 소리를 개발팀 D의 온셋 검출기(src/dsp/eval/onset.ts,
 * 수정 없이 사용)로 찾아 AudioContext 시각으로 돌려준다. 화면 터치 지연이 섞이지 않고, 연주와 같은
 * '스피커 출력 + 마이크 입력' 경로를 잰다.
 */
import { createOnsetDetector, type OnsetDetector } from '../dsp/eval/index.ts';

/** 두드림으로 볼 최소 에너지 상승(5ms 전 대비 dB) */
export const MIN_RISE_DB = 6;

interface Blk { start: number; t: number }

export class MicTapDetector {
  private det: OnsetDetector;
  private blocks: Blk[] = [];
  private n = 0;
  private readonly keep: number;

  constructor(private readonly sr: number) {
    // 기본 설정 그대로(대역 80Hz~4kHz, 최소 간격 60ms, 상대 세기 거름). 잡음 속 작은 흔들림(5ms 상승 1dB 안팎)은
    // 두드림(합성 시험에서 약 40dB)과 확연히 달라 MIN_RISE_DB로 거른다.
    this.det = createOnsetDetector({ sampleRate: sr });
    this.keep = Math.round(3 * sr); // 온셋 재조정이 보는 범위(1.4초)보다 넉넉히
  }

  /** block: 마이크 PCM, t: 그 블록 첫 샘플의 AudioContext 시각. 새로 찾은 두드림 시각(초) */
  push(block: Float32Array, t: number): number[] {
    this.blocks.push({ start: this.n, t });
    this.n += block.length;
    while (this.blocks.length > 1 && this.blocks[1]!.start < this.n - this.keep) this.blocks.shift();
    return this.det.push(block).filter((o) => o.riseDb >= MIN_RISE_DB).map((o) => this.timeOf(o.sample));
  }

  private timeOf(sample: number): number {
    let b = this.blocks[0]!;
    for (const x of this.blocks) { if (x.start <= sample) b = x; else break; }
    return b.t + (sample - b.start) / this.sr;
  }
}
