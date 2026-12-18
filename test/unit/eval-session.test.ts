import { describe, it, expect } from 'vitest';
import { createPracticeSession, type Judgment } from '../../src/dsp/eval/session.ts';
import { defaultCalibration, measureStringPlucks, nominalOpenHz } from '../../src/dsp/eval/calibration.ts';
import { bestShape } from '../../src/music/shapes.ts';
import type { EvalCalibration } from '../../src/dsp/eval/types.ts';
import { karplusStrong } from '../gen/index.ts';
import { strumNotes, renderNotes, augment, clickWave, addAt, type NoteEvent } from '../gen/strum.ts';

const SR = 48000;
const LAT = 0.1; // 입력 지연(루프백 보정값)
const BPM = 100;
const BEAT = 60 / BPM;
const START = 1.0; // 박 0의 출력 시각

function calibrated(): EvalCalibration {
  const cal = defaultCalibration(SR, 'standard');
  cal.strings = nominalOpenHz('standard').map((f0, s) => {
    const lead = Math.round(0.3 * SR);
    const a = karplusStrong({ f0, sampleRate: SR, duration: 1.2, seed: 70 + s, pickPos: 0.2 });
    const x = new Float32Array(lead + a.length); x.set(a, lead);
    return measureStringPlucks(x, SR, f0, 1).string;
  });
  cal.latencyMs = LAT * 1000;
  cal.latencyMethod = 'loopback';
  return cal;
}

const CHORDS = ['C', 'C', 'Am', 'Am', 'F', 'F', 'G7', 'G7'];
/** offsetsMs[i] = 연주 어긋남(null = 안 침). 입력 오디오는 연주보다 LAT 늦게 들어온다. */
function performance(offsetsMs: (number | null)[], clicks = false): Float32Array {
  const notes: NoteEvent[] = [];
  CHORDS.forEach((c, i) => {
    const off = offsetsMs[i];
    if (off === null) return;
    const t = START + i * BEAT + off / 1000 + LAT;
    notes.push(...strumNotes({ frets: [...bestShape(c)!.frets], tuning: 'standard', direction: i % 2 ? 'up' : 'down', gapMs: 12, levelsDb: [1, -2, 0, -1] }, t, i + 11));
  });
  const total = START + CHORDS.length * BEAT + 1;
  let x = renderNotes(notes, SR, total, 5);
  x = augment(x, SR, { snrDb: 30, noiseKind: 'pink', rt60: null, mic: true, seed: 6 }, [Math.round(START * SR), x.length]);
  if (clicks) {
    const cw = clickWave(SR);
    for (let b = -4; b < CHORDS.length; b++) addAt(x, cw, Math.round((START + b * BEAT + LAT) * SR), 0.08);
  }
  return x;
}

function run(x: Float32Array, extra: Partial<Parameters<typeof createPracticeSession>[0]> = {}) {
  const s = createPracticeSession({
    sampleRate: SR, calibration: calibrated(), tuning: 'standard', bpm: BPM, startTime: START,
    events: CHORDS.map((c, i) => ({ beat: i, chord: c })), ...extra,
  });
  const out: Judgment[] = [];
  const t0 = 0.0; // 첫 블록의 입력 시계 시각
  for (let i = 0; i < x.length; i += 128) out.push(...s.push(x.subarray(i, Math.min(x.length, i + 128)), t0 + i / SR));
  out.push(...s.finish());
  return { s, out };
}

describe('실시간 세션', () => {
  it('정확히 친 8박 → 박자 ok·코드 일치, 판정 지연 ≤ 0.25초', () => {
    const { out } = run(performance([0, 10, -15, 5, 20, -5, 0, 12]));
    expect(out.length).toBe(8);
    expect(out.map((j) => j.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(out.every((j) => j.timing === 'ok')).toBe(true);
    expect(out.filter((j) => j.chord === 'match').length).toBeGreaterThanOrEqual(7);
    expect(out.filter((j) => j.chord === 'mismatch').length).toBe(0);
    if (process.env.DBG) console.log(out.map((j) => `${j.index}:${j.onsetOffsetMs?.toFixed(1)}:${j.chord}:${j.latencyMs?.toFixed(0)}`).join(' '));
    for (const j of out) {
      expect(Math.abs(j.onsetOffsetMs! - [0, 10, -15, 5, 20, -5, 0, 12][j.index])).toBeLessThan(15); // 기준(p95 ≤10ms)은 onset.bench에서
      expect(j.latencyMs!).toBeLessThanOrEqual(250);
    }
  });

  it('누락·빠름·느림', () => {
    const { out, s } = run(performance([0, null, -90, 80, 0, 0, null, 0]));
    expect(out.map((j) => j.timing)).toEqual(['ok', 'missed', 'early', 'late', 'ok', 'ok', 'missed', 'ok']);
    expect(out[1].chord).toBeNull();
    const sum = s.summary();
    expect(sum.timingOkRate).toBeCloseTo(4 / 8, 6);
  });

  it('메트로놈 클릭 가림: 클릭만 있는 박은 누락으로 남고, 친 박은 그대로', () => {
    const offs = [0, null, 0, null, 0, 0, null, 0];
    const { out } = run(performance(offs, true), { clickTimes: Array.from({ length: 12 }, (_, i) => START + (i - 4) * BEAT), maskClicks: true });
    if (process.env.DBG) console.log(out.map((j) => `${j.index}:${j.timing}:${j.onsetOffsetMs?.toFixed(1)}`).join(' '));
    expect(out.map((j) => j.timing)).toEqual(['ok', 'missed', 'ok', 'missed', 'ok', 'ok', 'missed', 'ok']);
  });

  it('검증 모드 훅: 원음과 판정을 함께 내보냄', () => {
    const x = performance([0, 0, 0, 0, 0, 0, 0, 0]);
    const { s, out } = run(x, { record: true });
    const rec = s.getRecording()!;
    expect(rec.pcm.length).toBe(x.length);
    expect(rec.sampleRate).toBe(SR);
    expect(rec.firstBlockTime).toBe(0);
    expect(rec.judgments.length).toBe(out.length);
    expect(rec.calibration.latencyMs).toBe(100);
  });
});

describe('지연 자동 미세 보정(2차 재작업)', () => {
  const N = 36;
  const prog = ['C', 'Am', 'F', 'G7'];
  function perf(offsMs: number[]) {
    const notes: NoteEvent[] = [];
    offsMs.forEach((off, i) => {
      const t = START + i * BEAT + off / 1000 + LAT;
      notes.push(...strumNotes({ frets: [...bestShape(prog[Math.floor(i / 4) % 4])!.frets], tuning: 'standard', direction: 'down', gapMs: 12 }, t, i + 101));
    });
    let x = renderNotes(notes, SR, START + N * BEAT + 1, 9);
    x = augment(x, SR, { snrDb: 30, noiseKind: 'pink', rt60: null, mic: true, seed: 9 }, [Math.round(START * SR), x.length]);
    return x;
  }
  function go(x: Float32Array, calLatMs: number, auto = true) {
    const cal = calibrated();
    cal.latencyMs = calLatMs;
    const s = createPracticeSession({ sampleRate: SR, calibration: cal, tuning: 'standard', bpm: BPM, startTime: START, events: Array.from({ length: N }, (_, i) => ({ beat: i, chord: null })), autoLatency: auto });
    const out: Judgment[] = [];
    for (let i = 0; i < x.length; i += 128) out.push(...s.push(x.subarray(i, Math.min(x.length, i + 128)), i / SR));
    out.push(...s.finish());
    return { out, sum: s.summary(), rec: s };
  }
  const jitter = (i: number) => [0, 10, -10, 20, -20, 5, -5][i % 7];

  it('보정값이 실제보다 30ms 크면 −30ms 안팎으로 보정하고 고정, 보정 뒤 박은 어긋남 오차 ≤10ms', () => {
    const offs = Array.from({ length: N }, (_, i) => jitter(i));
    const { out, sum } = go(perf(offs), LAT * 1000 + 30);
    expect(sum.latencyAdjustState).toBe('fixed');
    expect(Math.abs(sum.latencyAdjustMs + 30)).toBeLessThan(8);
    expect(sum.latencyUsedMs).toBeCloseTo(LAT * 1000 + 30 + sum.latencyAdjustMs, 6);
    for (const j of out.filter((j) => j.index >= 24)) expect(Math.abs(j.onsetOffsetMs! - offs[j.index])).toBeLessThan(10);
  });

  it('고정 뒤(25박~) 사용자가 실제로 100ms 늦게 치면 늦음으로 판정(보정이 따라가지 않음)', () => {
    const offs = Array.from({ length: N }, (_, i) => (i >= 26 ? 100 : jitter(i)));
    const { out, sum } = go(perf(offs), LAT * 1000);
    expect(Math.abs(sum.latencyAdjustMs)).toBeLessThan(8);
    expect(out.filter((j) => j.index >= 26).every((j) => j.timing === 'late')).toBe(true);
  });

  it('기본값은 끔(실험 기능, 채택 전)', () => {
    const cal = calibrated();
    const s = createPracticeSession({ sampleRate: SR, calibration: cal, tuning: 'standard', bpm: BPM, startTime: START, events: [{ beat: 0, chord: null }] });
    expect(s.summary().latencyAdjustState).toBe('off');
  });

  it('끄면 보정량 0, 상태 off', () => {
    const { sum, out } = go(perf(Array.from({ length: N }, () => 0)), LAT * 1000 + 30, false);
    expect(sum.latencyAdjustMs).toBe(0);
    expect(sum.latencyAdjustState).toBe('off');
    expect(out.every((j) => j.latencyAdjustMs === 0)).toBe(true);
  });

  it('상한 ±60ms: 보정값이 100ms 어긋나면 capped(재보정 권장)', () => {
    const { sum } = go(perf(Array.from({ length: N }, (_, i) => jitter(i))), LAT * 1000 + 100);
    expect(sum.latencyAdjustState).toBe('capped');
    expect(Math.abs(sum.latencyAdjustMs)).toBeLessThanOrEqual(60);
  });
});
