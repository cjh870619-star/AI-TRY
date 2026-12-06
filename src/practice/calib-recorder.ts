/**
 * 보정 녹음 진행(순수 TS, 워커·Node 시험에서 같은 코드): PCM 블록을 쌓으며
 *  ① 조용한 2초 찾기(0.25초 조각 8개의 RMS 차이 ≤ 6dB, 10초 넘으면 가장 조용한 2초)
 *  ② 줄별 튕김 2회(YIN으로 음높이를 재 가장 가까운 개방현 ±90센트로 어느 줄인지 판별 → D 엔진 measurePluck)
 *  ③ 루프백 지연(D 엔진 measureLatencyLoopback)
 *  → D 엔진 buildCalibration.
 */
import {
  buildCalibration, measureLatencyLoopback, measureNoiseFloor, measurePluck, findPlucks, nominalOpenHz,
  type EvalCalibration, type LatencyResult, type NoiseFloor, type PluckMeasure, type Tuning,
} from '../dsp/eval/index.ts';
import { yinFrame } from '../dsp/pitch.ts';
import { matchExpected } from './tune-check.ts';

const CHUNK_S = 0.25;
const QUIET_CHUNKS = 8; // 2초
const QUIET_SPREAD_DB = 6;
const QUIET_TIMEOUT_S = 10;
const STRING_TOL_CENTS = 90;
const MAX_APERIODICITY = 0.2;
const TUNE_LIMIT_CENTS = 50;
const PLUCKS_PER_STRING = 2;

export interface StringState {
  plucks: PluckMeasure[];
  /** 가장 최근 튕김의 명목음 대비 센트 */
  cents: number | null;
  needsTuning: boolean;
  done: boolean;
}

export interface CalibStatus {
  levelDb: number;
  noiseDb: number | null;
  quietDone: boolean;
  quietNoisy: boolean;
  strings: StringState[];
  /** 줄을 알 수 없는 튕김 수(다른 줄이거나 반음 이상 어긋남) */
  strayPlucks: number;
}

const db = (p: number) => 10 * Math.log10(p + 1e-20);

/**
 * 튕김 하나가 어느 개방현인지: 온셋 0.12초 뒤 4096점 YIN → 가장 가까운 개방현(±90센트).
 * YIN 옥타브 오류(절반·두 배)도 후보로 본다(44.1 kHz 합성음에서 G4를 G3로 잡는 경우 확인).
 */
export function identifyString(x: Float32Array, sr: number, on: number, nominal: number[]): { stringIdx: number | null; cents: number } {
  const fr = x.subarray(on + Math.round(0.12 * sr), on + Math.round(0.12 * sr) + 4096);
  const y = yinFrame(fr, sr, { fMin: 150, fMax: 1000 });
  // 잡음 덩어리(마이크 켜질 때 튐 등)는 주기성이 낮다: 비주기도 0.2 넘으면 줄 소리로 보지 않음(e2e에서 시작 직후 오판정 확인)
  if (!y.frequency || y.aperiodicity > MAX_APERIODICITY) return { stringIdx: null, cents: 0 };
  let bestC = Infinity, idx = -1;
  for (const f of [y.frequency, y.frequency * 2, y.frequency / 2]) {
    nominal.forEach((n, i) => {
      const c = 1200 * Math.log2(f / n);
      if (Math.abs(c) < Math.abs(bestC)) { bestC = c; idx = i; }
    });
  }
  return Math.abs(bestC) > STRING_TOL_CENTS ? { stringIdx: null, cents: bestC } : { stringIdx: idx, cents: bestC };
}

export class CalibRecorder {
  private chunks: Float32Array[] = [];
  private total = 0;
  private buf: Float32Array = new Float32Array(0);
  private dirty = false;
  private chunkPow: number[] = [];
  private acc = 0;
  private accN = 0;
  private firstTime: number | null = null;
  private quiet: { start: number; end: number; noise: NoiseFloor; noisy: boolean } | null = null;
  private strings: StringState[] = [0, 1, 2, 3].map(() => ({ plucks: [], cents: null, needsTuning: false, done: false }));
  private resetAt = [0, 0, 0, 0];
  private measured = new Map<number, { stringIdx: number | null; m: PluckMeasure | null; cents: number }>();
  private stray = 0;
  readonly nominal: number[];

  constructor(readonly sampleRate: number, readonly tuning: Tuning, readonly a4 = 440) {
    this.nominal = nominalOpenHz(tuning, a4);
  }

  /** 첫 블록의 입력 시계 시각(초) */
  get startTime(): number { return this.firstTime ?? 0; }
  get length(): number { return this.total; }

  push(block: Float32Array, time: number): void {
    if (this.firstTime === null) this.firstTime = time;
    this.chunks.push(block.slice());
    this.total += block.length;
    this.dirty = true;
    const per = Math.round(CHUNK_S * this.sampleRate);
    for (let i = 0; i < block.length; i++) {
      this.acc += block[i] * block[i];
      if (++this.accN === per) { this.chunkPow.push(this.acc / per); this.acc = 0; this.accN = 0; }
    }
  }

  private all(): Float32Array {
    if (this.dirty) {
      const out = new Float32Array(this.total);
      let o = 0;
      for (const c of this.chunks) { out.set(c, o); o += c.length; }
      this.chunks = [out];
      this.buf = out;
      this.dirty = false;
    }
    return this.buf;
  }

  private levelDb(): number {
    const p = this.chunkPow[this.chunkPow.length - 1];
    return p === undefined ? -120 : db(p);
  }

  /** 단계 ①: 조용한 2초. 찾았으면 true */
  stepQuiet(): boolean {
    if (this.quiet) return true;
    const n = this.chunkPow.length;
    if (n < QUIET_CHUNKS) return false;
    const per = Math.round(CHUNK_S * this.sampleRate);
    const win = (s: number) => this.chunkPow.slice(s, s + QUIET_CHUNKS).map(db);
    const pick = (s: number, noisy: boolean) => {
      const x = this.all().subarray(s * per, (s + QUIET_CHUNKS) * per);
      this.quiet = { start: s * per, end: (s + QUIET_CHUNKS) * per, noise: measureNoiseFloor(x, this.sampleRate), noisy };
      this.resetAt = this.resetAt.map(() => this.quiet!.end);
      return true;
    };
    const last = win(n - QUIET_CHUNKS);
    if (Math.max(...last) - Math.min(...last) <= QUIET_SPREAD_DB) return pick(n - QUIET_CHUNKS, false);
    if (n * CHUNK_S >= QUIET_TIMEOUT_S) {
      let best = 0, bv = Infinity;
      for (let s = 0; s + QUIET_CHUNKS <= n; s++) {
        const m = win(s).reduce((a, b) => a + b, 0);
        if (m < bv) { bv = m; best = s; }
      }
      return pick(best, true);
    }
    return false;
  }

  /** 단계 ②: 쌓인 소리에서 튕김을 찾아 줄별로 나눈다 */
  stepStrings(): void {
    if (!this.quiet) return;
    const sr = this.sampleRate;
    const x = this.all();
    const from = Math.min(...this.resetAt);
    const seg = x.subarray(from);
    const onsets = findPlucks(seg, sr, 64).map((o) => o + from);
    for (const on of onsets) {
      if (this.measured.has(on) || on + Math.round(1.05 * sr) > x.length) continue;
      // 화면이 지시한 줄(아직 안 끝난 첫 줄)을 기대 줄로 ±250센트까지 받는다(QA r2 신3: 많이 풀린 줄도 '튜너로 맞추세요'가 나오게)
      const cur = this.strings.findIndex((st) => !st.done);
      if (cur < 0) break;
      const approx = on >= this.resetAt[cur]! ? matchExpected(x, sr, on, this.nominal[cur]!) : null;
      if (approx === null) {
        const id = identifyString(x, sr, on, this.nominal);
        if (id.stringIdx === null || id.stringIdx !== cur) this.stray++;
        this.measured.set(on, { stringIdx: null, m: null, cents: 0 });
        continue;
      }
      const m = measurePluck(x, sr, on, approx);
      const cents = 1200 * Math.log2(m.f0 / this.nominal[cur]!);
      this.measured.set(on, { stringIdx: cur, m, cents });
      const st = this.strings[cur]!;
      st.cents = cents;
      if (Math.abs(cents) > TUNE_LIMIT_CENTS) { st.needsTuning = true; continue; }
      st.needsTuning = false;
      st.plucks.push(m);
      if (st.plucks.length >= PLUCKS_PER_STRING) st.done = true;
    }
  }

  /** 이 줄 다시 하기: 지금 이후 튕김만 셈 */
  resetString(i: number): void {
    this.strings[i] = { plucks: [], cents: null, needsTuning: false, done: false };
    this.resetAt[i] = this.total;
  }

  status(): CalibStatus {
    return {
      levelDb: this.levelDb(),
      noiseDb: this.quiet ? this.quiet.noise.noiseRmsDb : null,
      quietDone: !!this.quiet,
      quietNoisy: !!this.quiet?.noisy,
      strings: this.strings.map((s) => ({ ...s, plucks: [...s.plucks] })),
      strayPlucks: this.stray,
    };
  }

  /** 단계 ③: clickTimes(입력과 같은 시계, 초)에 낸 클릭을 되받았는지 */
  loopback(template: Float32Array, clickTimes: number[]): LatencyResult {
    const rel = clickTimes.map((t) => t - this.startTime);
    return measureLatencyLoopback(this.all(), template, rel, this.sampleRate);
  }

  build(latency: { latencyMs: number; method: 'loopback' | 'tap' | 'none' }): EvalCalibration | null {
    if (!this.quiet || this.strings.some((s) => !s.done)) return null;
    const strings = this.strings.map((s) => {
      const p = s.plucks;
      const f0 = Math.pow(2, p.reduce((a, q) => a + Math.log2(q.f0), 0) / p.length);
      const hr = [0, 1, 2, 3, 4, 5].map((h) => p.reduce((a, q) => a + (q.harmonicRatios[h] ?? 0), 0) / p.length);
      const levelDb = p.reduce((a, q) => a + q.levelDb, 0) / p.length;
      return { f0, levelDb, harmonicRatios: hr };
    });
    return buildCalibration({ sampleRate: this.sampleRate, tuning: this.tuning, a4: this.a4, noise: this.quiet.noise, strings, latency });
  }
}
