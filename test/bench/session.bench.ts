// 실시간 세션 경로 벤치(정식 지표, PM 결정 2026. 12. 6.): 앱과 같은 createPracticeSession 경로, 박마다 다운 1회(4분음표).
// reports/accuracy-session.json 기록, 기준 미달 시 종료 코드 1.
//   npx tsx test/bench/session.bench.ts           BPM 40·60·90·120 × SNR 30/20 × 표준·로우G × 시드 10(학습 300~304 / 평가 305~309) × 48박
//   npx tsx test/bench/session.bench.ts --quick   시드 학습 300·평가 305
// 박마다: 정상(기대 코드) 75% / 혼동 코드(기대 코드의 혼동 짝) 25%. 박자 어긋남 {0, ±10, ±20, ±30, ±60, ±80ms}, 누락 5%.
// 앞 박 코드의 잔향이 이어지는 연속 연주, 입력 지연 120ms, 보정(줄·잡음 바닥)은 환경별 1회.
// 지표(평가용 시드만): 정상 연주 일치율(= 1 − 오거부 − 불확실), 정상 불일치(오거부), 혼동 적발률, 균형 정확도, 박자 p95(BPM×SNR별).
// 기준: 정상 불일치 ≤5%, 정상 일치율 ≥90%, 혼동 적발 ≥90%, 박자 온셋 p95 ≤10ms(각 BPM×SNR 조건), 경계 밖 판정 ≥95%,
//       (2차) 일관성 검사 통과 탭 보정 조건의 BPM별 경계 밖 판정 ≥95%. 보정 오차·자동 미세 보정·160/200 BPM은 아래 설명.
//   npx tsx test/bench/session.bench.ts --quick --lat-train   지연 조건을 학습 시드로(개발용, /tmp에 씀)
// 임계값(θ, m)은 학습용 시드로만 고른다(--fit 출력, src/dsp/eval/chordmatch.ts DEFAULT_CHORD_PARAMS에 반영).
import { writeFileSync, mkdirSync } from 'node:fs';
import { createPracticeSession, type Judgment, type SongEvent } from '../../src/dsp/eval/session.ts';
import { classifyOffset } from '../../src/dsp/eval/timing.ts';
import { evaluateTapCalibration, TAP_CALIBRATION_DEFAULTS } from '../../src/dsp/eval/calibration.ts';
import { decideScores, DEFAULT_CHORD_PARAMS, type ChordParams } from '../../src/dsp/eval/chordmatch.ts';
import type { EvalCalibration } from '../../src/dsp/eval/types.ts';
import { addNoise, mulberry32 } from '../gen/index.ts';
import { strumNotes, renderNotes, augment, uniform, pick, type NoteEvent, type Tuning } from '../gen/strum.ts';
import { CHORDS30, envFor, shapeOf, stringsCalibration, confusionPairs, gitHash, pct, type Env } from './eval-set.ts';

const quick = process.argv.includes('--quick');
const T0 = Date.now();
const BPMS = [40, 60, 90, 120];
const SNRS = [30, 20];
const TUNINGS: Tuning[] = ['standard', 'lowG'];
const TRAIN = quick ? [300] : [300, 301, 302, 303, 304];
const EVAL = quick ? [305] : [305, 306, 307, 308, 309];
const BEATS = 48;
const LAT = 0.12;
const OFFS = [0, 0, 10, -10, 20, -20, 30, -30, 60, -60, 80, -80];
// ── 2차 재작업(QA 2차 신4·신8·하14) — 아래 조건·기준은 실행 전에 고정했다(2026. 12. 6. 08:30) ──
// [보정 지연 오차] SNR 20dB, 박자만(코드 판정 없음 — 박자 경로는 코드와 무관), 같은 오디오에 보정값만 바꿈.
//   고정 오차: 보정값 = 실제 지연 + {0, ±10, ±25, ±50}ms.
//   'tap': evaluateTapCalibration 검사를 통과한 탭 보정의 잔여 오차(아래 사람 탭 모형). 통과 못 하면 최대 3회 다시.
//   사람 탭 모형(가정): 탭마다 오차 = μ + N(0, σ), σ ~ U(15, 40)ms(탭 동기화 연구의 비동기 표준편차 '수십 ms' 범위,
//   Repp 2005·Repp & Su 2013 리뷰), 5% 탭은 딴짓 U(−250, +250)ms 추가. μ(음의 평균 비동기, 수십 ms)는 연주할 때도
//   같은 쏠림으로 나타난다고 보고 상쇄되며, 탭과 연주의 쏠림 차 δ ~ U(−10, +10)ms만 보정 오차로 남긴다(가정 — 실측 없음).
//   → 보정 오차 = (탭 추정값 − 참값의 통계 오차) + δ. 클릭 간격 0.6초, 최대 32탭.
// [사용자 실제 쏠림 ③] 보정은 정확(오차 0)하고 사용자가 모든 박을 일정하게 +40/−40ms 늦게/빠르게 침.
//   같은 오디오에서 startTime을 ∓40ms 옮겨 만든다(엔진 입력은 실제 쏠림과 똑같음). 정답 어긋남 = 계획 어긋남 + 쏠림.
// [자동 미세 보정 채택 조건 — 셋 다 만족할 때만 채택, 평가 시드로 1회 판정]
//   ① 보정 오차 ±25ms + 자동 켬: BPM별 경계 밖 판정 정확도 최저 ≥95%
//   ② 오차 0: 켬이 끔보다 경계 밖 정확도 0.5%p 넘게, 온셋 p95 0.5ms 넘게 나빠지지 않음
//   ③ 쏠림 ±40ms: 켬의 경계 밖 정확도 ≥ 끔 − 1%p, 그리고 켬의 (측정 어긋남 − 정답 어긋남) 중앙값 |·| ≤ 10ms
// [합격 판정에 추가] 'tap'(검사 통과 탭 보정, 자동 끔) 조건의 BPM별 경계 밖 판정 정확도 최저 ≥95%.
//   ±10/±25/±50 고정 오차는 감도 확인용(합격 판정 외).
// [참고 지표, 합격 판정 외] 160·200 BPM 4분음표(앱은 코드 판정 없이 박자만): BPM×SNR별 온셋 p95·경계 밖 정확도.
// [하14] 코드 임계값 격자를 θ 0~0.95, m 0~0.30으로 넓혀 학습 시드 최적값이 격자 경계인지, 평탄 구간이 어디인지 보고.
const LAT_ERRS: (number | 'tap')[] = [0, 10, -10, 25, -25, 50, -50, 'tap'];
const AUTO_FOR = new Set<number | 'tap'>([0, 25, -25, 'tap']);
const BIASES = [40, -40];
const REF_BPMS = [160, 200];
interface LatRec { seed: number; train: boolean; bpm: number; tuning: Tuning; err: number | 'tap' | string; calErrMs: number; auto: boolean; truthOff: number | null; j: Judgment; adj: number }
const latRecs: LatRec[] = [];
interface TapSim { ok: boolean; attempts: number; taps: number; statErrMs: number; deltaMs: number; expectedErrMs: number; sdMs: number }
function gauss(r: () => number) { let u = 0; while (u <= 1e-12) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }
/** 사람 탭 보정 1회(최대 3번 시도). 반환 calErrMs = 보정값 − 실제 지연(통계 오차 + δ) */
function simulateTapCalibration(r: () => number, trueLatMs: number): TapSim {
  const sd = 15 + 25 * r(), mu = -10 - 40 * r(), delta = -10 + 20 * r();
  let taps = 0;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const clicks = Array.from({ length: TAP_CALIBRATION_DEFAULTS.maxTotalTaps }, (_, i) => 1 + i * 0.6);
    const t: number[] = [];
    for (let k = 0; k < clicks.length; k++) {
      const lapse = r() < 0.05 ? -250 + 500 * r() : 0;
      t.push(clicks[k] + (trueLatMs + mu + sd * gauss(r) + lapse) / 1000);
      taps++;
      const res = evaluateTapCalibration(t, clicks);
      if (res.status === 'ok') return { ok: true, attempts: attempt, taps, statErrMs: res.latencyMs - (trueLatMs + mu), deltaMs: delta, expectedErrMs: res.expectedErrorMs, sdMs: sd };
      if (res.status === 'retry') break;
    }
  }
  return { ok: false, attempts: 3, taps, statErrMs: NaN, deltaMs: delta, expectedErrMs: NaN, sdMs: sd };
}
const tapSims: TapSim[] = [];

interface Rec { seed: number; train: boolean; bpm: number; snr: number; tuning: Tuning; kind: 'normal' | 'confusion'; played: string | null; truthOff: number | null; j: Judgment }

const pairs = { standard: confusionPairs('standard'), lowG: confusionPairs('lowG') };

function runSeq(seed: number, tuning: Tuning, bpm: number): Rec[] {
  const env: Env = { ...envFor(seed), tuning };
  const sr = env.sr;
  const r = mulberry32(seed * 7907 + bpm * 13 + (tuning === 'lowG' ? 5 : 0));
  const beatSec = 60 / bpm;
  const startTime = 1.0 + 4 * beatSec;
  const plan: { expected: string; played: string | null; kind: 'normal' | 'confusion'; off: number | null }[] = [];
  let chord = pick(r, CHORDS30);
  for (let b = 0; b < BEATS; b++) {
    if (b % 4 === 0) chord = pick(r, CHORDS30);
    const conf = r() < 0.25;
    const played = conf ? pick(r, pairs[tuning].get(chord)!) : chord;
    const off = r() < 0.05 ? null : pick(r, OFFS);
    plan.push({ expected: chord, played: off === null ? null : played, kind: conf ? 'confusion' : 'normal', off });
  }
  const notes: NoteEvent[] = [];
  plan.forEach((p, i) => {
    if (p.off === null || p.played === null) return;
    const t = startTime + i * beatSec + p.off / 1000 + LAT;
    notes.push(...strumNotes({
      frets: shapeOf(p.played), tuning, direction: 'down', gapMs: uniform(r, 8, 40),
      levelsDb: [0, 1, 2, 3].map(() => uniform(r, -6, 6)), detuneCents: [0, 1, 2, 3].map(() => uniform(r, -5, 5)), velocityDb: uniform(r, -6, 0),
    }, t, seed * 100000 + bpm * 100 + i));
  });
  const total = startTime + (BEATS + 1) * beatSec + LAT;
  const clean = renderNotes(notes, sr, total, seed + bpm);
  const cal: EvalCalibration = { ...stringsCalibration(env), latencyMs: LAT * 1000, latencyMethod: 'loopback' };
  const out: Rec[] = [];
  for (const snr of SNRS) {
    const a = { snrDb: snr, noiseKind: env.noiseKind, rt60: env.rt60, mic: env.mic, seed: seed * 31 + snr + bpm };
    const pre = augment(clean, sr, { ...a, snrDb: null });
    const x = addNoise(pre, { snrDb: snr, kind: env.noiseKind, seed: a.seed, refRange: [Math.round(startTime * sr), pre.length] }).mixed;
    // 120 BPM 초과는 앱처럼 박자만 판정(PM 결정)
    const events: SongEvent[] = plan.map((p, i) => ({ beat: i, chord: REF_BPMS.includes(bpm) ? null : p.expected, bar: Math.floor(i / 4) }));
    const sess = createPracticeSession({ sampleRate: sr, calibration: cal, tuning, events, bpm, startTime });
    const js: Judgment[] = [];
    for (let i = 0; i < x.length; i += 128) js.push(...sess.push(x.subarray(i, Math.min(x.length, i + 128)), i / sr));
    js.push(...sess.finish());
    for (const j of js) {
      const p = plan[j.index];
      out.push({ seed, train: TRAIN.includes(seed), bpm, snr, tuning, kind: p.kind, played: p.played, truthOff: p.off, j });
    }
    if (snr !== 20 || REF_BPMS.includes(bpm)) continue;
    // 보정 지연 오차 조건: 같은 오디오, 보정값만 바꿔 박자만 판정
    const tEvents: SongEvent[] = plan.map((_, i) => ({ beat: i, chord: null }));
    const rr = mulberry32(seed * 104729 + bpm * 7 + (tuning === 'lowG' ? 3 : 0));
    const runLat = (calMs: number, st: number, auto: boolean) => {
      const c2: EvalCalibration = { ...cal, latencyMs: calMs };
      const s2 = createPracticeSession({ sampleRate: sr, calibration: c2, tuning, events: tEvents, bpm, startTime: st, autoLatency: auto });
      const j2: Judgment[] = [];
      for (let i = 0; i < x.length; i += 128) j2.push(...s2.push(x.subarray(i, Math.min(x.length, i + 128)), i / sr));
      j2.push(...s2.finish());
      return { j2, adj: s2.summary().latencyAdjustMs };
    };
    for (const err of LAT_ERRS) {
      let calErr: number;
      if (err === 'tap') {
        let sim: TapSim | null = null;
        // 실패(3번 시도 모두 retry)면 사용자가 다시 보정한다고 보고 새 사용자 모형으로 다시(최대 5명) — 실패율은 따로 보고
        for (let k = 0; k < 5 && !(sim && sim.ok); k++) { sim = simulateTapCalibration(rr, LAT * 1000); tapSims.push(sim); }
        if (!sim || !sim.ok) continue;
        calErr = sim.statErrMs + sim.deltaMs;
      } else calErr = err;
      for (const auto of AUTO_FOR.has(err) ? [false, true] : [false]) {
        const { j2, adj } = runLat(LAT * 1000 + calErr, startTime, auto);
        for (const j of j2) latRecs.push({ seed, train: TRAIN.includes(seed), bpm, tuning, err, calErrMs: calErr, auto, truthOff: plan[j.index].off, j, adj });
      }
    }
    // ③ 사용자 실제 쏠림 ±40ms(보정 정확): 기대 박을 −쏠림만큼 옮기면 엔진 입력은 실제 쏠림과 같다
    for (const bias of BIASES) for (const auto of [false, true]) {
      const { j2, adj } = runLat(LAT * 1000, startTime - bias / 1000, auto);
      for (const j of j2) { const o0 = plan[j.index].off; latRecs.push({ seed, train: TRAIN.includes(seed), bpm, tuning, err: `bias${bias > 0 ? '+' : ''}${bias}`, calErrMs: 0, auto, truthOff: o0 === null ? null : o0 + bias, j, adj }); }
    }
  }
  return out;
}

const verdictOf = (x: Rec, p: ChordParams) =>
  x.j.chordScore === null ? (x.j.chord ?? 'uncertain') : x.j.chord === 'uncertain' && x.j.chordAltScore === 0 ? 'uncertain' : decideScores(x.j.chordScore, x.j.chordAltScore ?? -1, p);

function chordMetrics(list: Rec[], p: ChordParams) {
  // 실제로 친 박만(누락 박은 코드 판정 대상 아님)
  const played = list.filter((x) => x.played !== null && x.j.timing !== 'missed');
  const normal = played.filter((x) => x.kind === 'normal');
  const conf = played.filter((x) => x.kind === 'confusion');
  const v = (l: Rec[], k: string) => l.filter((x) => verdictOf(x, p) === k).length;
  const nm = pct(v(normal, 'match'), normal.length), nmis = pct(v(normal, 'mismatch'), normal.length), nu = pct(v(normal, 'uncertain'), normal.length);
  const cd = pct(v(conf, 'mismatch'), conf.length), cfa = pct(v(conf, 'match'), conf.length);
  return {
    nNormal: normal.length, nConfusion: conf.length,
    normalMatchRate: nm, normalMismatch: nmis, normalUncertain: nu, confusionDetected: cd, confusionFalseAccept: cfa,
    balancedAccuracy: nm !== null && cd !== null ? Math.round(((nm + cd) / 2) * 10) / 10 : null,
  };
}
const q = (a: number[], p: number) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  return Math.round(s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))] * 10) / 10;
};
function timingMetrics(list: Rec[]) {
  const det = list.filter((x) => x.truthOff !== null && x.j.onsetOffsetMs !== null);
  const err = det.map((x) => Math.abs((x.j.onsetOffsetMs as number) - (x.truthOff as number)));
  const truthV = (x: Rec) => (x.truthOff === null ? 'missed' : classifyOffset(x.truthOff));
  const outside = list.filter((x) => x.truthOff === null || Math.abs(x.truthOff) < 40 || Math.abs(x.truthOff) > 60);
  const lat = list.filter((x) => x.j.latencyMs !== null).map((x) => x.j.latencyMs as number);
  return {
    n: list.length, onsetErrP50: q(err, 0.5), onsetErrP95: q(err, 0.95), onsetErrMax: q(err, 1),
    decisionAccuracyOutsideBoundary: pct(outside.filter((x) => x.j.timing === truthV(x)).length, outside.length),
    /** 참고: 경계(40~60ms) 안 박까지 포함한 정답 판정 일치율 */
    decisionAccuracyAll: pct(list.filter((x) => x.j.timing === truthV(x)).length, list.length),
    detectedRate: pct(det.length, list.filter((x) => x.truthOff !== null).length), latencyP95: q(lat, 0.95),
  };
}

/** 학습용: 정상 불일치 ≤5% 안에서 균형 정확도 최대, 그 −1%p 안에서 마진 큰 것(같으면 θ 작은 것).
 *  하14: 격자 θ 0~0.95(0.01), m 0~0.30(0.005). 고른 마진에서 θ 평탄 구간(균형 정확도 최고 −0.5%p 이내, 불일치 ≤5%)도 보고. */
const TH_GRID = Array.from({ length: 96 }, (_, i) => i / 100);
const MG_GRID = Array.from({ length: 61 }, (_, i) => Math.round(i * 5) / 1000);
function fit(list: Rec[]) {
  const c: { p: ChordParams; m: ReturnType<typeof chordMetrics> }[] = [];
  for (const theta of TH_GRID) for (const margin of MG_GRID) {
    const p = { theta, margin };
    const m = chordMetrics(list, p);
    if ((m.normalMismatch ?? 100) <= 5) c.push({ p, m });
  }
  const best = Math.max(...c.map((x) => x.m.balancedAccuracy ?? 0));
  const ok = c.filter((x) => (x.m.balancedAccuracy ?? 0) >= best - 1).sort((a, b) => b.p.margin - a.p.margin || a.p.theta - b.p.theta);
  const pick = ok[0];
  const atM = c.filter((x) => x.p.margin === pick.p.margin);
  const bestAtM = Math.max(...atM.map((x) => x.m.balancedAccuracy ?? 0));
  const flat = atM.filter((x) => (x.m.balancedAccuracy ?? 0) >= bestAtM - 0.5).map((x) => x.p.theta);
  const thetaCurve = Object.fromEntries([0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95].map((th) => [th, chordMetrics(list, { theta: th, margin: pick.p.margin }).balancedAccuracy]));
  const marginCurve = Object.fromEntries([0, 0.005, 0.01, 0.02, 0.03, 0.05, 0.1, 0.2, 0.3].map((mg) => { const m = chordMetrics(list, { theta: DEFAULT_CHORD_PARAMS.theta, margin: mg }); return [mg, { balanced: m.balancedAccuracy, normalMismatch: m.normalMismatch, normalMatch: m.normalMatchRate }]; }));
  const atGridEdge = { thetaLow: pick.p.theta === TH_GRID[0], thetaHigh: pick.p.theta === TH_GRID[TH_GRID.length - 1], marginLow: pick.p.margin === MG_GRID[0], marginHigh: pick.p.margin === MG_GRID[MG_GRID.length - 1] };
  const normalSExp = list.filter((x) => x.kind === 'normal' && x.played && x.j.chordScore !== null).map((x) => x.j.chordScore as number);
  const normalDiff = list.filter((x) => x.kind === 'normal' && x.played && x.j.chordScore !== null && x.j.chordAltScore !== null).map((x) => (x.j.chordScore as number) - (x.j.chordAltScore as number));
  const qq = (a: number[], p: number) => { const t = [...a].sort((x, y) => x - y); return +t[Math.min(t.length - 1, Math.max(0, Math.ceil(p * t.length) - 1))].toFixed(3); };
  return {
    p: pick.p, m: pick.m, grid: 'θ 0~0.95(0.01), m 0~0.30(0.005)', atGridEdge,
    thetaFlatAtFittedMargin: { from: Math.min(...flat), to: Math.max(...flat), bestBalanced: bestAtM }, thetaCurve, marginCurveAtShippedTheta: marginCurve,
    normalSExp: { p1: qq(normalSExp, 0.01), p5: qq(normalSExp, 0.05), p50: qq(normalSExp, 0.5) },
    normalExpMinusAlt: { p1: qq(normalDiff, 0.01), p5: qq(normalDiff, 0.05), p10: qq(normalDiff, 0.1), p50: qq(normalDiff, 0.5) },
  };
}

const recsAll: Rec[] = [];
for (const seed of [...TRAIN, ...EVAL]) for (const tuning of TUNINGS) for (const bpm of [...BPMS, ...REF_BPMS]) recsAll.push(...runSeq(seed, tuning, bpm));
const recs = recsAll.filter((x) => BPMS.includes(x.bpm));
const refRecs = recsAll.filter((x) => REF_BPMS.includes(x.bpm) && !x.train);
const train = recs.filter((x) => x.train);
const ev = recs.filter((x) => !x.train);
const fitted = fit(train);
const shipped = DEFAULT_CHORD_PARAMS;
const chordEval = chordMetrics(ev, shipped);
const groups = (keyf: (x: Rec) => string, f: (l: Rec[]) => unknown) => {
  const ks = [...new Set(ev.map(keyf))];
  return Object.fromEntries(ks.map((k) => [k, f(ev.filter((x) => keyf(x) === k))]));
};
const chordByBpm = groups((x) => String(x.bpm), (l) => chordMetrics(l, shipped));
const chordBySnr = groups((x) => String(x.snr), (l) => chordMetrics(l, shipped));
const chordByTuning = groups((x) => x.tuning, (l) => chordMetrics(l, shipped));
const chordByExpected = groups((x) => x.j.expected ?? '-', (l) => { const m = chordMetrics(l, shipped); return { n: m.nNormal, match: m.normalMatchRate, mis: m.normalMismatch, unc: m.normalUncertain }; });
const timingByCond = groups((x) => `${x.bpm}bpm/snr${x.snr}`, (l) => timingMetrics(l));
const timingAll = timingMetrics(ev);
const timingWorstP95 = Math.max(...Object.values(timingByCond).map((t) => (t as { onsetErrP95: number }).onsetErrP95));
const timingWorstAcc = Math.min(...Object.values(timingByCond).map((t) => (t as { decisionAccuracyOutsideBoundary: number }).decisionAccuracyOutsideBoundary));
const normalMismatches = ev.filter((x) => x.kind === 'normal' && x.played && x.j.timing !== 'missed' && verdictOf(x, shipped) !== 'match')
  .map((x) => ({ seed: x.seed, bpm: x.bpm, snr: x.snr, tuning: x.tuning, beat: x.j.index, expected: x.j.expected, v: verdictOf(x, shipped), sExp: x.j.chordScore && +x.j.chordScore.toFixed(3), sAlt: x.j.chordAltScore && +x.j.chordAltScore.toFixed(3), bestAlt: x.j.bestAlt, prevPlayed: x.j.index > 0 ? recs.find((y) => y.seed === x.seed && y.bpm === x.bpm && y.snr === x.snr && y.tuning === x.tuning && y.j.index === x.j.index - 1)?.played ?? null : null }));

const timingWorst = ev.filter((x) => x.truthOff !== null && x.j.onsetOffsetMs !== null)
  .map((x) => ({ seed: x.seed, bpm: x.bpm, snr: x.snr, tuning: x.tuning, beat: x.j.index, truthOff: x.truthOff, measured: +(x.j.onsetOffsetMs as number).toFixed(1), err: +Math.abs((x.j.onsetOffsetMs as number) - (x.truthOff as number)).toFixed(1), prevMissed: x.j.index > 0 && ev.some((y) => y.seed === x.seed && y.bpm === x.bpm && y.snr === x.snr && y.tuning === x.tuning && y.j.index === x.j.index - 1 && y.truthOff === null) }))
  .sort((a, b) => b.err - a.err).slice(0, 15);
function latMetrics(l: LatRec[]) {
  const asRec = l.map((x) => ({ ...x, snr: 20, kind: 'normal', played: null } as unknown as Rec));
  const det = l.filter((x) => x.truthOff !== null && x.j.onsetOffsetMs !== null);
  const signed = det.map((x) => (x.j.onsetOffsetMs as number) - (x.truthOff as number));
  return { ...timingMetrics(asRec), signedErrMedian: q(signed, 0.5) };
}
// --lat-train: 학습 시드로 지연 조건 확인(개발용, 보고 파일 안 씀)
const latTrainMode = process.argv.includes('--lat-train');
const latEval = latRecs.filter((x) => (latTrainMode ? x.train : !x.train));
const latTable: Record<string, ReturnType<typeof latMetrics> & { worstBpmAccuracy: number; byBpm: Record<string, ReturnType<typeof latMetrics>>; calErrMs: { absP50: number | null; absP95: number | null; absMax: number | null }; adjustMs: { p50: number | null; min: number | null; max: number | null } }> = {};
const keys = [...new Set(latEval.map((x) => `${x.err}|${x.auto}`))];
for (const k of keys) {
  const [err, auto] = k.split('|');
  const l = latEval.filter((x) => String(x.err) === err && String(x.auto) === auto);
  const byBpm = Object.fromEntries(BPMS.map((b) => [b, latMetrics(l.filter((x) => x.bpm === b))]));
  const perSeq = [...new Map(l.map((x) => [`${x.seed}|${x.bpm}|${x.tuning}`, x])).values()];
  latTable[`err=${err}/auto=${auto === 'true' ? 'on' : 'off'}`] = {
    ...latMetrics(l), worstBpmAccuracy: Math.min(...Object.values(byBpm).map((m) => m.decisionAccuracyOutsideBoundary ?? 0)), byBpm,
    calErrMs: { absP50: q(perSeq.map((x) => Math.abs(x.calErrMs)), 0.5), absP95: q(perSeq.map((x) => Math.abs(x.calErrMs)), 0.95), absMax: q(perSeq.map((x) => Math.abs(x.calErrMs)), 1) },
    adjustMs: { p50: q(perSeq.map((x) => x.adj), 0.5), min: q(perSeq.map((x) => x.adj), 0), max: q(perSeq.map((x) => x.adj), 1) },
  };
}
const T = (k: string) => latTable[k];
// 자동 미세 보정 채택 조건(실행 전 고정)
const c1 = Math.min(T('err=25/auto=on').worstBpmAccuracy, T('err=-25/auto=on').worstBpmAccuracy);
const c2 = { accDrop: (T('err=0/auto=off').decisionAccuracyOutsideBoundary ?? 0) - (T('err=0/auto=on').decisionAccuracyOutsideBoundary ?? 0), p95Rise: (T('err=0/auto=on').onsetErrP95 ?? 0) - (T('err=0/auto=off').onsetErrP95 ?? 0) };
const c3 = BIASES.map((b) => { const kb = `bias${b > 0 ? '+' : ''}${b}`; const off = T(`err=${kb}/auto=off`), on = T(`err=${kb}/auto=on`); return { bias: b, accOff: off.decisionAccuracyOutsideBoundary, accOn: on.decisionAccuracyOutsideBoundary, signedErrMedianOn: on.signedErrMedian, signedErrMedianOff: off.signedErrMedian, ok: (on.decisionAccuracyOutsideBoundary ?? 0) >= (off.decisionAccuracyOutsideBoundary ?? 0) - 1 && Math.abs(on.signedErrMedian ?? 99) <= 10 }; });
const autoDecision = { c1WorstAt25: c1, c1ok: c1 >= 95, c2, c2ok: c2.accDrop <= 0.5 && c2.p95Rise <= 0.5, c3, c3ok: c3.every((x) => x.ok) };
const adoptAuto = autoDecision.c1ok && autoDecision.c2ok && autoDecision.c3ok;
// 탭 보정 모형 요약(이 실행에서 시뮬레이션한 모든 사용자)
const okSims = tapSims.filter((t) => t.ok);
const tapSummary = {
  users: tapSims.length, passRate: pct(okSims.length, tapSims.length),
  attemptsP50: q(okSims.map((t) => t.attempts), 0.5), tapsP50: q(okSims.map((t) => t.taps), 0.5), tapsP95: q(okSims.map((t) => t.taps), 0.95),
  statErrAbsMs: { p50: q(okSims.map((t) => Math.abs(t.statErrMs)), 0.5), p95: q(okSims.map((t) => Math.abs(t.statErrMs)), 0.95), max: q(okSims.map((t) => Math.abs(t.statErrMs)), 1) },
  totalErrAbsMs: { p50: q(okSims.map((t) => Math.abs(t.statErrMs + t.deltaMs)), 0.5), p95: q(okSims.map((t) => Math.abs(t.statErrMs + t.deltaMs)), 0.95), max: q(okSims.map((t) => Math.abs(t.statErrMs + t.deltaMs)), 1) },
  expectedErrCoverage: pct(okSims.filter((t) => Math.abs(t.statErrMs) <= t.expectedErrMs).length, okSims.length),
  failBySd: { 'σ<25': pct(tapSims.filter((t) => t.sdMs < 25 && !t.ok).length, tapSims.filter((t) => t.sdMs < 25).length), 'σ25~32': pct(tapSims.filter((t) => t.sdMs >= 25 && t.sdMs < 32 && !t.ok).length, tapSims.filter((t) => t.sdMs >= 25 && t.sdMs < 32).length), 'σ≥32': pct(tapSims.filter((t) => t.sdMs >= 32 && !t.ok).length, tapSims.filter((t) => t.sdMs >= 32).length) },
};
// 잔여 오차 분포(몬테카를로 2,000명, 오디오 없이 검사기만 — 시드 고정)
const mcR = mulberry32(20261206);
const mc = Array.from({ length: quick ? 500 : 2000 }, () => simulateTapCalibration(mcR, LAT * 1000));
const mcOk = mc.filter((t) => t.ok);
const tapModelMC = {
  users: mc.length, passRate: pct(mcOk.length, mc.length), firstAttemptPass: pct(mc.filter((t) => t.ok && t.attempts === 1).length, mc.length),
  tapsP50: q(mcOk.map((t) => t.taps), 0.5), tapsP95: q(mcOk.map((t) => t.taps), 0.95),
  statErrAbsMs: { p50: q(mcOk.map((t) => Math.abs(t.statErrMs)), 0.5), p95: q(mcOk.map((t) => Math.abs(t.statErrMs)), 0.95), p99: q(mcOk.map((t) => Math.abs(t.statErrMs)), 0.99), max: q(mcOk.map((t) => Math.abs(t.statErrMs)), 1) },
  totalErrAbsMs: { p50: q(mcOk.map((t) => Math.abs(t.statErrMs + t.deltaMs)), 0.5), p95: q(mcOk.map((t) => Math.abs(t.statErrMs + t.deltaMs)), 0.95), p99: q(mcOk.map((t) => Math.abs(t.statErrMs + t.deltaMs)), 0.99), max: q(mcOk.map((t) => Math.abs(t.statErrMs + t.deltaMs)), 1) },
  over25ms: pct(mcOk.filter((t) => Math.abs(t.statErrMs + t.deltaMs) > 25).length, mcOk.length),
  expectedErrCoverage: pct(mcOk.filter((t) => Math.abs(t.statErrMs) <= t.expectedErrMs).length, mcOk.length),
  expectedErrP50: q(mcOk.map((t) => t.expectedErrMs), 0.5),
  failBySd: { 'σ<25': pct(mc.filter((t) => t.sdMs < 25 && !t.ok).length, mc.filter((t) => t.sdMs < 25).length), 'σ25~32': pct(mc.filter((t) => t.sdMs >= 25 && t.sdMs < 32 && !t.ok).length, mc.filter((t) => t.sdMs >= 25 && t.sdMs < 32).length), 'σ≥32': pct(mc.filter((t) => t.sdMs >= 32 && !t.ok).length, mc.filter((t) => t.sdMs >= 32).length) },
};
const tapWorst = T('err=tap/auto=off').worstBpmAccuracy;
// 참고 지표: 160·200 BPM(합격 판정 외)
const refByCond = Object.fromEntries([...new Set(refRecs.map((x) => `${x.bpm}bpm/snr${x.snr}`))].map((k) => [k, timingMetrics(refRecs.filter((x) => `${x.bpm}bpm/snr${x.snr}` === k))]));
const pass = (chordEval.normalMismatch ?? 100) <= 5 && (chordEval.normalMatchRate ?? 0) >= 90 && (chordEval.confusionDetected ?? 0) >= 90 && timingWorstP95 <= 10 && timingWorstAcc >= 95 && tapWorst >= 95;
const report = {
  bench: 'session', date: new Date().toISOString(), commit: gitHash(), quick, seconds: Math.round((Date.now() - T0) / 1000),
  set: { path: 'createPracticeSession(128샘플 블록)', pattern: '4분음표 다운(박마다 1회)', bpms: BPMS, refBpms: REF_BPMS, snrs: SNRS, tunings: TUNINGS, trainSeeds: TRAIN, evalSeeds: EVAL, beatsPerSequence: BEATS, confusionShare: 0.25, missShare: 0.05, offsetsMs: OFFS, latencyMs: LAT * 1000, calibration: '환경별 1회(줄 4×2회 + 잡음 바닥 2초, 보정 때 잡음 = 기준 스트로크 −25dB)', augment: '줄 간격 U(8,40)ms, 줄 레벨 ±6dB, 디튠 ±5센트, 세기 U(−6,0)dB, 시드별 44.1/48k·마이크 근사·잔향·백색/분홍' },
  params: { shipped, fittedOnTrain: fitted.p, grid14: fitted, trainWithFitted: fitted.m, trainWithShipped: chordMetrics(train, shipped) },
  chord: chordEval, chordByBpm, chordBySnr, chordByTuning, chordByExpected,
  timing: timingAll, timingByCondition: timingByCond, timingWorstConditionP95: timingWorstP95, timingWorstConditionAccuracy: timingWorstAcc,
  referenceFastBpm: { note: '참고 지표(합격 판정 외): 160·200 BPM 4분음표, 박자만 판정, 평가 시드. QA 2차 신8 제안 기준(p95 ≤30ms)과 비교만', byCondition: refByCond },
  latencyError: {
    note: 'SNR 20dB, 4분음표 40~120 BPM, ' + (latTrainMode ? '학습' : '평가') + ' 시드. 보정값만 실제 지연과 다르게(tap = 일관성 검사 통과 탭 보정 모형), bias = 보정 정확·사용자가 일정하게 늦게/빠르게 침',
    table: latTable, tapModel: tapSummary, tapModelMC, tapConditionWorstBpmAccuracy: tapWorst,
    autoLatency: { decision: autoDecision, adopted: adoptAuto },
  },
  criteria: { normalMismatchMax: 5, normalMatchRateMin: 90, confusionDetectedMin: 90, onsetP95MaxPerCondition: 10, decisionAccuracyOutsideMinPerCondition: 95, tapCalibratedWorstBpmAccuracyMin: 95 }, pass,
};
mkdirSync('reports', { recursive: true });
writeFileSync(latTrainMode ? '/tmp/session-lattrain.json' : 'reports/accuracy-session.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify({ lat: Object.fromEntries(Object.entries(latTable).map(([k, v]) => [k, [v.decisionAccuracyOutsideBoundary, v.worstBpmAccuracy, v.onsetErrP95, v.signedErrMedian, v.decisionAccuracyAll]])), autoDecision, adoptAuto, tap: tapSummary, tapMC: tapModelMC, tapWorst, ref: Object.fromEntries(Object.entries(refByCond).map(([k, v]) => [k, [v.onsetErrP95, v.decisionAccuracyOutsideBoundary]])), chord: chordEval, fitted: { p: fitted.p, edge: fitted.atGridEdge, flat: fitted.thetaFlatAtFittedMargin }, trainFitted: fitted.m, shipped, timingWorstP95, timingWorstAcc, timingAll, seconds: report.seconds, pass }));
process.exit(pass ? 0 : 1);
