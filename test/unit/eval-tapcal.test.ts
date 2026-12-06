// 탭 보정 일관성 검사(2차 재작업, QA 2차 신4): 퍼짐이 기준 안일 때만 보정값 확정, 아니면 '더'/'다시' + 예상 오차.
import { describe, it, expect } from 'vitest';
import { evaluateTapCalibration, TAP_CALIBRATION_DEFAULTS } from '../../src/dsp/eval/calibration.ts';
import { mulberry32 } from '../gen/index.ts';

const IOI = 0.6;
const clicks = (n: number) => Array.from({ length: n }, (_, i) => 1 + i * IOI);
function gauss(r: () => number) { let u = 0; while (u <= 1e-12) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }
/** 지연 latMs, 탭마다 오차 N(0, sdMs) */
function taps(n: number, latMs: number, sdMs: number, seed: number) {
  const r = mulberry32(seed);
  return clicks(n).map((c) => c + (latMs + sdMs * gauss(r)) / 1000);
}

describe('탭 보정 일관성 검사 evaluateTapCalibration', () => {
  it('기본값: 최소 8탭, 예상 오차(95%) ≤15ms, 창 20탭, 최대 32탭', () => {
    expect(TAP_CALIBRATION_DEFAULTS).toMatchObject({ minTaps: 8, maxExpectedErrorMs: 15, windowTaps: 20, maxTotalTaps: 32 });
  });

  it('탭이 8개 미만이면 more(아직 확정 안 함)', () => {
    const r = evaluateTapCalibration(taps(5, 100, 3, 1), clicks(32));
    expect(r.status).toBe('more');
    expect(r.ok).toBe(false);
    expect(r.nTaps).toBe(5);
  });

  it('일관된 탭(표준편차 5ms) 8개 → ok, 보정값 ±5ms, 예상 오차 작음', () => {
    const r = evaluateTapCalibration(taps(8, 100, 5, 2), clicks(32));
    expect(r.status).toBe('ok');
    expect(r.ok).toBe(true);
    expect(Math.abs(r.latencyMs - 100)).toBeLessThan(5);
    expect(r.expectedErrorMs).toBeGreaterThan(0);
    expect(r.expectedErrorMs).toBeLessThan(8);
    expect(r.spreadMs).toBeGreaterThan(1);
  });

  it('퍼진 탭(표준편차 25ms) 8개는 more, 20개 모이면 ok이고 예상 오차 ≤15ms', () => {
    const t = taps(20, 100, 25, 3);
    const r8 = evaluateTapCalibration(t.slice(0, 8), clicks(32));
    expect(r8.status).toBe('more');
    expect(r8.expectedErrorMs).toBeGreaterThan(15);
    const r20 = evaluateTapCalibration(t, clicks(32));
    expect(r20.status).toBe('ok');
    expect(r20.expectedErrorMs).toBeLessThanOrEqual(15);
  });

  it('아주 퍼진 탭(표준편차 60ms)은 최대 32탭이 되면 retry(다시)와 이유', () => {
    const r = evaluateTapCalibration(taps(32, 100, 60, 4), clicks(32));
    expect(r.status).toBe('retry');
    expect(r.ok).toBe(false);
    expect(r.reason).toBeTruthy();
  });

  it('딴짓 탭(한 번 300ms 늦음)은 이상치로 빼고 확정', () => {
    const t = taps(10, 100, 4, 5);
    t[4] += 0.3;
    const r = evaluateTapCalibration(t, clicks(32));
    expect(r.outliers).toBe(1);
    expect(r.status).toBe('ok');
    expect(Math.abs(r.latencyMs - 100)).toBeLessThan(5);
  });

  it('창: 처음 탭이 엉망이어도 최근 20탭이 일관되면 ok(리듬 게임처럼 계속 누르면 됨)', () => {
    const r = mulberry32(6);
    const t = clicks(28).map((c, i) => c + (i < 8 ? 0.1 + 0.08 * gauss(r) : 0.1 + 0.005 * gauss(r)));
    const res = evaluateTapCalibration(t, clicks(32));
    expect(res.nUsed).toBeLessThanOrEqual(20);
    expect(res.status).toBe('ok');
    expect(Math.abs(res.latencyMs - 100)).toBeLessThan(5);
  });

  it('지연이 0~400ms 밖이면 retry', () => {
    const r = evaluateTapCalibration(taps(10, -60, 3, 7), clicks(32));
    expect(r.status).toBe('retry');
  });

  it('한 클릭에 두 번 누르면 첫 탭만 쓴다', () => {
    const t = taps(10, 100, 3, 8);
    const dup = [...t.slice(0, 3), t[2] + 0.05, ...t.slice(3)];
    const r = evaluateTapCalibration(dup, clicks(32));
    expect(r.nTaps).toBe(10);
    expect(r.status).toBe('ok');
  });

  it('예상 오차는 실제 오차의 95% 범위를 대체로 덮는다(표준편차 25ms, 400회)', () => {
    let covered = 0, n = 0;
    for (let s = 0; s < 400; s++) {
      const t = taps(20, 100, 25, 1000 + s);
      const res = evaluateTapCalibration(t, clicks(32));
      if (res.status !== 'ok') continue;
      n++;
      if (Math.abs(res.latencyMs - 100) <= res.expectedErrorMs) covered++;
    }
    expect(n).toBeGreaterThan(300);
    expect(covered / n).toBeGreaterThan(0.9);
  });
});
