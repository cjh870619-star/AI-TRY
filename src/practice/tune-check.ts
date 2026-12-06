/**
 * 연습 전 튜닝 점검(11_plan 3.5, 13_design 3.7, QA 중10·r2 신3·신6).
 * 화면이 '4번 줄 G를 튕기세요'처럼 줄을 하나씩 지시하고, 그 줄을 **기대 줄**로 삼아 ±250센트 안의 튕김을 그 줄로 본다
 * (예전에는 가장 가까운 개방현 ±90센트로 판별해 많이 풀린 줄을 못 알아보거나 다른 줄로 오인했다).
 * 측정이 끝나면 다음 줄로. ±15센트 밖이면 화면이 바로 '튜너로 맞추세요'를 띄운다.
 * 버퍼는 최근 4초만 유지하고 처리한 튕김은 다시 보지 않는다(오래 켜 두어도 일정한 계산량).
 * 분석: D 엔진 findPlucks·measurePluck, 음높이 추정은 A 엔진 yinFrame.
 */
import { findPlucks, measurePluck, nominalOpenHz, type Tuning } from '../dsp/eval/index.ts';
import { yinFrame } from '../dsp/pitch.ts';

export const TUNE_TOL_CENTS = 15;
/** 지시한 줄로 받아들이는 범위(±센트). 이웃 줄과는 최소 3반음(300센트) 떨어져 있음 */
export const TUNE_MATCH_CENTS = 250;
const WINDOW_S = 4;
const TAIL_S = 1.05;
const WARMUP_S = 0.3;
const MAX_APERIODICITY = 0.2;

export interface TuneStatus {
  /** 줄별 측정 센트(0 = 4번 줄 G). 아직이면 null */
  cents: (number | null)[];
  done: boolean;
  /** ±15센트 밖인 줄 인덱스 */
  off: number[];
  /** 지금 기다리는 줄(다 끝났으면 -1) */
  current: number;
  /** 지금 줄을 기다리는 동안 들렸지만 그 줄로 볼 수 없었던 튕김 수(다른 줄이거나 ±250센트 밖) */
  rejected: number;
}

/** 튕김 하나를 기대 줄과 비교: YIN(옥타브 오류 ×2·÷2 후보 포함) → ±tol 안이면 대략 주파수, 아니면 null */
export function matchExpected(x: Float32Array, sr: number, on: number, nominalHz: number, tolCents = TUNE_MATCH_CENTS): number | null {
  const st = on + Math.round(0.12 * sr);
  const y = yinFrame(x.subarray(st, st + 4096), sr, { fMin: 140, fMax: 1100 });
  if (!y.frequency || y.aperiodicity > MAX_APERIODICITY) return null;
  let best: number | null = null, bestC = Infinity;
  for (const f of [y.frequency, y.frequency * 2, y.frequency / 2]) {
    const c = 1200 * Math.log2(f / nominalHz);
    if (Math.abs(c) < Math.abs(bestC)) { bestC = c; best = f; }
  }
  return Math.abs(bestC) <= tolCents ? best : null;
}

export class TuneCheck {
  private chunks: Float32Array[] = [];
  private buf = new Float32Array(0);
  /** buf[0]의 절대 표본 위치 */
  private base = 0;
  private total = 0;
  /** 이 절대 위치까지의 튕김은 처리 끝 */
  private doneUpTo = -1;
  private cents: (number | null)[] = [null, null, null, null];
  private cur = 0;
  private rejectedNow = 0;
  totalRejected = 0;
  readonly nominal: number[];

  constructor(readonly sampleRate: number, tuning: Tuning, a4 = 440) {
    this.nominal = nominalOpenHz(tuning, a4);
  }

  /** 화면에서 특정 줄을 다시 재고 싶을 때(그 줄부터 지시) */
  setCurrent(i: number): void {
    this.cur = i;
    this.cents[i] = null;
    this.rejectedNow = 0;
  }

  get bufferedSeconds(): number { return (this.buf.length + this.chunks.reduce((a, c) => a + c.length, 0)) / this.sampleRate; }

  push(block: Float32Array): void {
    this.chunks.push(block.slice());
    this.total += block.length;
  }

  private compact(): Float32Array {
    if (this.chunks.length) {
      const n = this.buf.length + this.chunks.reduce((a, c) => a + c.length, 0);
      const keep = Math.min(n, Math.round(WINDOW_S * this.sampleRate));
      const all = new Float32Array(n);
      all.set(this.buf);
      let o = this.buf.length;
      for (const c of this.chunks) { all.set(c, o); o += c.length; }
      this.chunks = [];
      this.base += n - keep;
      this.buf = all.slice(n - keep);
    }
    return this.buf;
  }

  step(): TuneStatus {
    const sr = this.sampleRate;
    const x = this.compact();
    if (this.cur >= 0) {
      for (const on of findPlucks(x, sr, 64)) {
        const abs = this.base + on;
        if (abs <= this.doneUpTo) continue;
        if (on + Math.round(TAIL_S * sr) > x.length) break; // 뒤 1초가 아직 안 옴
        this.doneUpTo = abs;
        if (abs < Math.round(WARMUP_S * sr)) continue; // 마이크 켜진 직후
        const nominal = this.nominal[this.cur]!;
        const approx = matchExpected(x, sr, on, nominal);
        if (approx === null) {
          // 잡음 덩어리(주기성 없음)는 세지 않고, 줄 소리인데 범위 밖이면 센다
          const fr = x.subarray(on + Math.round(0.12 * sr), on + Math.round(0.12 * sr) + 4096);
          const y = yinFrame(fr, sr, { fMin: 140, fMax: 1100 });
          if (y.frequency && y.aperiodicity <= MAX_APERIODICITY) { this.rejectedNow++; this.totalRejected++; }
          continue;
        }
        const m = measurePluck(x, sr, on, approx);
        this.cents[this.cur] = 1200 * Math.log2(m.f0 / nominal);
        const next = this.cents.findIndex((c) => c === null);
        this.cur = next;
        this.rejectedNow = 0;
        if (next < 0) break;
      }
    }
    return this.status();
  }

  status(): TuneStatus {
    const off = this.cents.map((c, i) => (c !== null && Math.abs(c) > TUNE_TOL_CENTS ? i : -1)).filter((i) => i >= 0);
    return { cents: [...this.cents], done: this.cents.every((c) => c !== null), off, current: this.cur, rejected: this.rejectedNow };
  }
}
