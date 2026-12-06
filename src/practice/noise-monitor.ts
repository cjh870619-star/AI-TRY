/** 소음 감시(11_plan 1.6 '소음 +20dB 지속 경고'): 카운트인 동안 0.1초 RMS의 최근 1초 최솟값이 보정 잡음 +20dB를 넘으면 경고 */
export class NoiseMonitor {
  private recent: number[] = [];
  noisy = false;
  constructor(private readonly noiseRmsDb: number, private readonly countInEnd: number, private readonly marginDb = 20) {}
  /** chunkDb = 0.1초 RMS(dBFS), t = 그 조각의 입력 시각. 상태가 바뀌면 새 값, 아니면 null */
  push(chunkDb: number, t: number): boolean | null {
    if (t >= this.countInEnd - 0.1) return null; // 연주 중에는 줄 울림 때문에 재지 않음
    this.recent.push(chunkDb);
    if (this.recent.length > 10) this.recent.shift();
    if (this.recent.length < 10) return null;
    const on = Math.min(...this.recent) > this.noiseRmsDb + this.marginDb;
    if (on === this.noisy) return null;
    this.noisy = on;
    return on;
  }
}
