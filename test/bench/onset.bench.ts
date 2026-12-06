// P3-2 온셋·박자 벤치(11_plan 4.1~4.3). 실시간 세션 API(createPracticeSession)로 끝에서 끝까지 측정.
// reports/accuracy-onset.json 기록. 합격 판정 = 앱 사용 범위(4분음표·≤120 BPM) BPM×SNR 조건별 p95 ≤10ms·경계 밖 ≥95%, 미달 시 종료 코드 1.
//   npx tsx test/bench/onset.bench.ts          BPM 40·60·90·120·160·200 × 패턴 4 × 시드 5, 64스트로크 = 7,680 스트로크 × 조건 4
//   npx tsx test/bench/onset.bench.ts --quick  BPM 6 × 패턴 2 × 시드 1
// 조건: SNR 30 / SNR 20 (합격 판정) / SNR 10 / SNR 20 + 메트로놈 클릭 유입(가림 켬) (참고).
// 오프셋: 스트로크마다 {0, ±20, ±40, ±60, ±80, ±120ms, 누락} 중 무작위(인접 간격의 45% 미만만).
// 정답 온셋 = 스트로크 첫 줄. 입력 = 연주 + 지연 120ms(보정값 120ms).
// 지표: 온셋 오차 |측정 오프셋 − 실제 오프셋| p50·p95·최대, 판정 정확도(|오프셋| 40~60ms 경계 밖 / 경계 안 따로), 판정 지연.
// 이 벤치의 시드(100~)는 개발 중 온셋 검출기 조정에 쓰지 않은 새 데이터다.
import { writeFileSync, mkdirSync } from 'node:fs';
import { createPracticeSession, type Judgment, type SongEvent } from '../../src/dsp/eval/session.ts';
import { classifyOffset } from '../../src/dsp/eval/timing.ts';
import type { EvalCalibration } from '../../src/dsp/eval/types.ts';
import { addNoise, mulberry32 } from '../gen/index.ts';
import { strumNotes, renderNotes, augment, clickWave, addAt, uniform, pick, type NoteEvent } from '../gen/strum.ts';
import { CHORDS30, envFor, shapeOf, stringsCalibration, gitHash, pct } from './eval-set.ts';

const quick = process.argv.includes('--quick');
const T0 = Date.now();
const BPMS = [40, 60, 90, 120, 160, 200];
const PATTERNS: Record<string, number[]> = {
  quarters: [0, 1, 2, 3],
  island: [0, 1, 1.5, 2.5, 3, 3.5],
  eighths: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
  calypso: [0, 0.5, 1, 2, 2.5, 3],
};
const PATTERN_KEYS = quick ? ['quarters', 'eighths'] : Object.keys(PATTERNS);
const argSeeds = process.argv.find((a) => a.startsWith('--seeds='));
// --seeds=200,201 : 개발용(조정용) 시드. 보고는 기본 시드(100~104)로만
const SEEDS = argSeeds ? argSeeds.slice(8).split(',').map(Number) : quick ? [100] : [100, 101, 102, 103, 104];
const devRun = !!argSeeds;
const OFFSETS: (number | null)[] = [0, 20, -20, 40, -40, 60, -60, 80, -80, 120, -120, null];
const LAT = 0.12;
const LEAD = 1.0; // 박 0 전 여유(카운트인 4박은 이보다 앞이 될 수 있어 아래에서 계산)
const STROKES = 64;

interface Cond { label: string; snr: number; clicks: boolean; gate: boolean }
const CONDS: Cond[] = [
  { label: 'snr30', snr: 30, clicks: false, gate: true },
  { label: 'snr20', snr: 20, clicks: false, gate: true },
  { label: 'snr10', snr: 10, clicks: false, gate: false },
  { label: 'snr20+click', snr: 20, clicks: true, gate: false },
];

interface Stroke { beat: number; offMs: number | null; chord: string }
interface Rec { cond: string; bpm: number; pattern: string; seed: number; truthOff: number | null; boundary: boolean; j: Judgment; gapMs: number }

function sequence(bpm: number, pat: string, seed: number) {
  const r = mulberry32(seed * 7919 + bpm * 31 + pat.length);
  const pos = PATTERNS[pat];
  const strokes: Stroke[] = [];
  let bar = 0;
  let chord = pick(r, CHORDS30);
  while (strokes.length < STROKES) {
    if (bar % 1 === 0) chord = pick(r, CHORDS30);
    for (const p of pos) if (strokes.length < STROKES) strokes.push({ beat: bar * 4 + p, offMs: 0, chord });
    bar++;
  }
  const beatSec = 60 / bpm;
  // 오프셋: 인접 기대 간격의 45% 미만, 실제 인접 간격이 기대 간격의 60% 이상 되도록
  for (let i = 0; i < strokes.length; i++) {
    const gPrev = i > 0 ? (strokes[i].beat - strokes[i - 1].beat) * beatSec : beatSec;
    const gNext = i + 1 < strokes.length ? (strokes[i + 1].beat - strokes[i].beat) * beatSec : beatSec;
    const lim = 0.45 * Math.min(gPrev, gNext, beatSec) * 1000;
    for (let tries = 0; tries < 50; tries++) {
      const o = pick(r, OFFSETS);
      if (o !== null && Math.abs(o) >= lim) continue;
      if (o !== null && i > 0 && strokes[i - 1].offMs !== null) {
        const actual = gPrev * 1000 + o - (strokes[i - 1].offMs as number);
        if (actual < 0.6 * gPrev * 1000) continue;
      }
      strokes[i].offMs = o;
      break;
    }
  }
  return { strokes, r };
}

function renderSequence(bpm: number, pat: string, seed: number) {
  const env = envFor(seed);
  const sr = env.sr;
  const { strokes, r } = sequence(bpm, pat, seed);
  const beatSec = 60 / bpm;
  const startTime = LEAD + 4 * beatSec; // 카운트인 4박
  const notes: NoteEvent[] = [];
  const gaps: number[] = [];
  strokes.forEach((s, i) => {
    const spacing = i + 1 < strokes.length ? (strokes[i + 1].beat - s.beat) * beatSec : beatSec;
    const gap = uniform(r, 8, Math.max(8.5, Math.min(40, (spacing * 1000) / 10)));
    gaps.push(gap);
    if (s.offMs === null) return;
    const t = startTime + s.beat * beatSec + s.offMs / 1000 + LAT;
    notes.push(...strumNotes({
      frets: shapeOf(s.chord), tuning: env.tuning, direction: Number.isInteger(s.beat) ? 'down' : 'up', gapMs: gap,
      levelsDb: [0, 1, 2, 3].map(() => uniform(r, -6, 6)), detuneCents: [0, 1, 2, 3].map(() => uniform(r, -5, 5)), velocityDb: uniform(r, -6, 0),
    }, t, seed * 100000 + i));
  });
  const total = startTime + (strokes[strokes.length - 1].beat + 2) * beatSec + LAT;
  const clean = renderNotes(notes, sr, total, seed);
  return { env, sr, strokes, startTime, clean, gaps, beatSec, total };
}

function runCond(seq: ReturnType<typeof renderSequence>, c: Cond, bpm: number, pat: string, seed: number): Rec[] {
  const { env, sr, strokes, startTime, clean, beatSec } = seq;
  const a = { snrDb: c.snr, noiseKind: env.noiseKind, rt60: env.rt60, mic: env.mic, seed: seed * 13 + c.snr };
  const pre = augment(clean, sr, { ...a, snrDb: null });
  const ref: [number, number] = [Math.round(startTime * sr), pre.length];
  const x = addNoise(pre, { snrDb: c.snr, kind: env.noiseKind, seed: a.seed, refRange: ref }).mixed;
  const clickTimes: number[] = [];
  if (c.clicks) {
    // 클릭: 카운트인 4박 + 매 박. 스피커 유입 레벨 = 스트로크 평균 진폭 대비 약 −12dB(피크 기준)
    let pk = 0;
    for (let i = ref[0]; i < x.length; i++) pk = Math.max(pk, Math.abs(clean[i]));
    const cw = clickWave(sr, seed);
    const lastBeat = Math.ceil(strokes[strokes.length - 1].beat);
    for (let b = -4; b <= lastBeat; b++) {
      const t = startTime + b * beatSec;
      clickTimes.push(t);
      addAt(x, cw, Math.round((t + LAT) * sr), 0.25 * pk);
    }
  }
  // 잡음 바닥: 환경별 보정값 하나(표본마다 재지 않음)
  const cal: EvalCalibration = { ...stringsCalibration(env), latencyMs: LAT * 1000, latencyMethod: 'loopback' };
  const events: SongEvent[] = strokes.map((s) => ({ beat: s.beat, chord: s.chord }));
  const sess = createPracticeSession({ sampleRate: sr, calibration: cal, tuning: env.tuning, events, bpm, startTime, clickTimes: c.clicks ? clickTimes : undefined, maskClicks: c.clicks });
  const js: Judgment[] = [];
  const t0 = 0.0;
  for (let i = 0; i < x.length; i += 128) js.push(...sess.push(x.subarray(i, Math.min(x.length, i + 128)), t0 + i / sr));
  js.push(...sess.finish());
  return js.map((j) => {
    const off = strokes[j.index].offMs;
    return { cond: c.label, bpm, pattern: pat, seed, truthOff: off, boundary: off !== null && Math.abs(off) >= 40 && Math.abs(off) <= 60, j, gapMs: seq.gaps[j.index] };
  });
}

const q = (a: number[], p: number) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  return Math.round(s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))] * 10) / 10;
};
function metrics(rs: Rec[]) {
  const played = rs.filter((r) => r.truthOff !== null);
  const det = played.filter((r) => r.j.onsetOffsetMs !== null);
  const err = det.map((r) => Math.abs((r.j.onsetOffsetMs as number) - (r.truthOff as number)));
  const signed = det.map((r) => (r.j.onsetOffsetMs as number) - (r.truthOff as number));
  const truthVerdict = (r: Rec) => (r.truthOff === null ? 'missed' : classifyOffset(r.truthOff));
  const outside = rs.filter((r) => !r.boundary);
  const inside = rs.filter((r) => r.boundary);
  const acc = (l: Rec[]) => pct(l.filter((r) => r.j.timing === truthVerdict(r)).length, l.length);
  const lat = rs.filter((r) => r.j.latencyMs !== null).map((r) => r.j.latencyMs as number);
  const conf: Record<string, Record<string, number>> = {};
  for (const r of outside) { const t = truthVerdict(r); conf[t] ??= {}; conf[t][r.j.timing] = (conf[t][r.j.timing] ?? 0) + 1; }
  return {
    strokes: rs.length, played: played.length, detectedRate: pct(det.length, played.length),
    onsetErrMs: { p50: q(err, 0.5), p95: q(err, 0.95), max: q(err, 1), signedP5: q(signed, 0.05), signedP50: q(signed, 0.5), signedP95: q(signed, 0.95) },
    decisionAccuracyOutsideBoundary: acc(outside), decisionAccuracyBoundary: acc(inside), nOutside: outside.length, nBoundary: inside.length,
    confusionOutside: conf,
    judgmentLatencyMs: { p50: q(lat, 0.5), p95: q(lat, 0.95), max: q(lat, 1) },
    chordVerdicts: { match: rs.filter((r) => r.j.chord === 'match').length, mismatch: rs.filter((r) => r.j.chord === 'mismatch').length, uncertain: rs.filter((r) => r.j.chord === 'uncertain').length },
  };
}

const recs: Rec[] = [];
for (const seed of SEEDS) for (const bpm of BPMS) for (const pat of PATTERN_KEYS) {
  const seq = renderSequence(bpm, pat, seed);
  for (const c of CONDS) recs.push(...runCond(seq, c, bpm, pat, seed));
}
const byCond = Object.fromEntries(CONDS.map((c) => [c.label, metrics(recs.filter((r) => r.cond === c.label))]));
const gated = recs.filter((r) => CONDS.find((c) => c.label === r.cond)!.gate);
const gateM = metrics(gated);
const byBpm = Object.fromEntries(BPMS.map((b) => [b, metrics(gated.filter((r) => r.bpm === b))]));
const byPattern = Object.fromEntries(PATTERN_KEYS.map((p) => [p, metrics(gated.filter((r) => r.pattern === p))]));
// 앱 사용 범위(PM 결정 2026. 12. 6.: 박마다 다운 1회 = 4분음표, 코드 판정 ≤120 BPM) 안에서 BPM×SNR 조건마다 판정.
// 그 밖(8분음표 등 패턴, 160·200 BPM, SNR 10, 클릭 유입)은 참고 수치.
const appRecs = gated.filter((r) => r.pattern === 'quarters' && r.bpm <= 120);
const appByCond = Object.fromEntries([...new Set(appRecs.map((r) => `${r.bpm}bpm/${r.cond}`))].map((k) => [k, metrics(appRecs.filter((r) => `${r.bpm}bpm/${r.cond}` === k))]));
const appWorstP95 = Math.max(...Object.values(appByCond).map((m) => m.onsetErrMs.p95 ?? 99));
const appWorstAcc = Math.min(...Object.values(appByCond).map((m) => m.decisionAccuracyOutsideBoundary ?? 0));
const pass = appWorstP95 <= 10 && appWorstAcc >= 95;
const report = {
  bench: 'onset', date: new Date().toISOString(), commit: gitHash(), quick, seconds: Math.round((Date.now() - T0) / 1000),
  set: { bpms: BPMS, patterns: Object.fromEntries(PATTERN_KEYS.map((k) => [k, PATTERNS[k]])), seeds: SEEDS, strokesPerSequence: STROKES, offsetsMs: OFFSETS, latencyMs: LAT * 1000, gapMs: 'U(8, min(40, 간격/10))', augment: '줄 레벨 ±6dB, 디튠 ±5센트, 세기 U(−6,0)dB, 시드별 환경(44.1/48k, 마이크 근사, 잔향, 백색/분홍)' },
  gate: { conditions: CONDS.filter((c) => c.gate).map((c) => c.label), ...gateM },
  appRange: { scope: '4분음표, BPM ≤120, SNR 30·20 각각', byCondition: appByCond, worstP95: appWorstP95, worstAccuracyOutside: appWorstAcc },
  referenceFastTempo: {
    note: '참고 지표 — 합격 판정 외. 앱은 120 BPM 초과에서 코드 판정은 하지 않고 박자만 판정한다(PM 결정). 160·200 BPM 4분음표·SNR 30/20 조건별 수치',
    byCondition: Object.fromEntries([160, 200].flatMap((b) => ['snr30', 'snr20'].map((c) => [`${b}bpm/${c}/quarters`, metrics(recs.filter((r) => r.bpm === b && r.cond === c && r.pattern === 'quarters'))]))),
    allPatterns: Object.fromEntries([160, 200].map((b) => [b, metrics(gated.filter((r) => r.bpm === b))])),
  },
  byCondition: byCond, gatedByBpm: byBpm, gatedByPattern: byPattern,
  criteria: { onsetErrP95MaxMs: 10, decisionAccuracyOutsideBoundaryMin: 95, judgedOn: 'appRange 조건별(최악 조건). gate·byCondition·gatedByBpm은 전체 범위 참고' }, pass,
};
mkdirSync('reports', { recursive: true });
writeFileSync(devRun ? '/tmp/onset-dev.json' : 'reports/accuracy-onset.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify({
  gate: { p95: gateM.onsetErrMs.p95, accOut: gateM.decisionAccuracyOutsideBoundary, accBoundary: gateM.decisionAccuracyBoundary, det: gateM.detectedRate, latency: gateM.judgmentLatencyMs },
  byCond: Object.fromEntries(Object.entries(byCond).map(([k, v]) => [k, { p95: v.onsetErrMs.p95, accOut: v.decisionAccuracyOutsideBoundary, accB: v.decisionAccuracyBoundary, det: v.detectedRate }])),
  appRange: { worstP95: appWorstP95, worstAcc: appWorstAcc },
  seconds: report.seconds, pass,
}));
process.exit(pass ? 0 : 1);
