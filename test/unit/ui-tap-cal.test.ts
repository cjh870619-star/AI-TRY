// 개발팀 C 3차: 탭 보정 화면 연결(D evaluateTapCalibration) — 클릭 예약·탭마다 판정·끝 처리, 마이크 두드림 온셋
import { describe, it, expect } from 'vitest';
import { TapRun, TAP_INTERVAL_S, TAP_MAX_CLICKS, TAP_RETRY_LIMIT, tapProgress } from '../../src/practice/tap-cal.ts';
import { MicTapDetector } from '../../src/practice/mic-tap.ts';
import { evaluateTapCalibration } from '../../src/dsp/eval/index.ts';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}

describe('TapRun: 0.6초 간격 최대 32회, 탭마다 판정', () => {
  it('클릭은 0.6초 간격 32개 계획, 앞을 내다본 만큼만 차례로 예약', () => {
    const r = new TapRun(10);
    expect(TAP_INTERVAL_S).toBe(0.6);
    expect(TAP_MAX_CLICKS).toBe(32);
    expect(r.clickTimes.length).toBe(32);
    expect(r.clickTimes[1]! - r.clickTimes[0]!).toBeCloseTo(0.6, 9);
    expect(r.due(9.5, 0.3)).toEqual([]);
    expect(r.due(9.8, 0.3)).toEqual([10]);
    expect(r.due(9.9, 0.3)).toEqual([]); // 같은 클릭을 두 번 예약하지 않음
    expect(r.due(11.0, 0.3)).toEqual([10.6, 11.2]);
    r.stop();
    expect(r.due(30, 0.3)).toEqual([]); // 멈춘 뒤 예약 없음
  });

  it('일정한 탭(클릭 + 90ms, ±8ms) → 8탭 이상에서 ok, 지연 ≈ 90ms', () => {
    const r = new TapRun(0);
    const rnd = rng(7);
    let res = null as ReturnType<TapRun['tap']> | null;
    let k = 0;
    for (; k < 32; k++) {
      res = r.tap(r.clickTimes[k]! + 0.09 + (rnd() - 0.5) * 0.016);
      if (res.status !== 'more') break;
    }
    expect(res!.status).toBe('ok');
    expect(k + 1).toBeGreaterThanOrEqual(8);
    expect(Math.abs(res!.latencyMs - 90)).toBeLessThan(6);
    expect(r.done).toBe(true); // ok가 나오면 클릭 예약 멈춤
    expect(r.due(100, 0.3)).toEqual([]);
  });

  it('들쭉날쭉한 탭(클릭 + 0~300ms 무작위) → 32탭 안에 ok 없이 retry', () => {
    const r = new TapRun(0);
    const rnd = rng(3);
    const seen = new Set<string>();
    let last = null as ReturnType<TapRun['tap']> | null;
    for (let k = 0; k < 32 && !r.done; k++) { last = r.tap(r.clickTimes[k]! + rnd() * 0.3); seen.add(last.status); }
    expect(seen.has('ok')).toBe(false);
    const end = last!.status === 'retry' ? last! : r.finish();
    expect(end.status).toBe('retry');
    expect(end.reason).toBeTruthy();
  });

  it('클릭이 끝날 때까지 탭이 모자라면(more) finish()는 retry와 이유를 준다', () => {
    const r = new TapRun(0);
    for (let k = 0; k < 4; k++) r.tap(r.clickTimes[k]! + 0.1);
    const f = r.finish();
    expect(f.status).toBe('retry');
    expect(f.reason).toMatch(/충분히|다시/);
  });

  it('진행 표시: nUsed/8, ±예상 오차 ms', () => {
    expect(tapProgress({ nUsed: 3, expectedErrorMs: Infinity } as never)).toBe('3 / 8');
    expect(tapProgress({ nUsed: 9, expectedErrorMs: 21.4 } as never)).toBe('9 / 8 · ±21ms');
    expect(TAP_RETRY_LIMIT).toBe(3);
  });
});

/** 책상 두드림 흉내: 3ms 짜리 감쇠 잡음 + 200Hz 감쇠 사인 */
function knock(sr: number, rnd: () => number): Float32Array {
  const n = Math.round(0.08 * sr);
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    y[i] = 0.5 * Math.exp(-t / 0.004) * (rnd() * 2 - 1) + 0.3 * Math.exp(-t / 0.02) * Math.sin(2 * Math.PI * 200 * t);
  }
  return y;
}

describe('MicTapDetector: 마이크로 들린 두드림 시각(AudioContext 시각)', () => {
  for (const sr of [48000, 44100]) {
    it(`${sr} Hz: 클릭 + 120ms(±10ms) 두드림 20번 → 온셋 시각 오차 ≤5ms, D 판정 ok ≈120ms`, () => {
      const rnd = rng(11);
      const T0 = 5.25; // 스트림 첫 블록의 AudioContext 시각
      const dur = 16;
      const x = new Float32Array(Math.round(dur * sr));
      for (let i = 0; i < x.length; i++) x[i] = (rnd() * 2 - 1) * 0.003; // 잡음 바닥 약 −55 dBFS
      const clicks = Array.from({ length: 20 }, (_, i) => T0 + 1 + i * 0.6);
      const truth: number[] = [];
      for (const c of clicks) {
        const t = c + 0.12 + (rnd() - 0.5) * 0.02;
        truth.push(t);
        const k = knock(sr, rnd);
        const s0 = Math.round((t - T0) * sr);
        for (let i = 0; i < k.length; i++) x[s0 + i] += k[i]!;
      }
      const det = new MicTapDetector(sr);
      const got: number[] = [];
      for (let s = 0; s < x.length; s += 128) got.push(...det.push(x.subarray(s, Math.min(x.length, s + 128)), T0 + s / sr));
      expect(got.length).toBe(truth.length);
      got.forEach((g, i) => expect(Math.abs(g - truth[i]!) * 1000).toBeLessThanOrEqual(5));
      const r = evaluateTapCalibration(got, clicks);
      expect(r.status).toBe('ok');
      expect(Math.abs(r.latencyMs - 120)).toBeLessThan(8);
    });
  }

  it('블록 시각이 건너뛰어도(스트림 끊김) 그 블록의 시각으로 환산', () => {
    const sr = 48000, rnd = rng(5);
    const det = new MicTapDetector(sr);
    const got: number[] = [];
    const silent = new Float32Array(128).map(() => (rnd() * 2 - 1) * 0.003);
    let t = 1;
    for (let b = 0; b < 400; b++) { got.push(...det.push(silent, t)); t += 128 / sr; }
    t += 0.5; // 0.5초 끊김
    const blk = new Float32Array(sr);
    for (let i = 0; i < blk.length; i++) blk[i] = (rnd() * 2 - 1) * 0.003;
    const k = knock(sr, rnd);
    for (let i = 0; i < k.length; i++) blk[4800 + i] += k[i]!;
    for (let s = 0; s < blk.length; s += 128) got.push(...det.push(blk.subarray(s, s + 128), t + s / sr));
    expect(got.length).toBe(1);
    expect(Math.abs(got[0]! - (t + 0.1)) * 1000).toBeLessThanOrEqual(5);
  });
});
