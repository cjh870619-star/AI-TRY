// U3·U4 한 번 치기 코드 확인 정확도 벤치(개발팀 G). 실시간 스트리밍 경로: createChordCheck에 128샘플 블록으로 넣는다.
// reports/accuracy-chordcheck.json 기록, 기준 미달 시 종료 코드 1.
//   npx tsx test/bench/chordcheck.bench.ts           전체
//   npx tsx test/bench/chordcheck.bench.ts --quick   시드 학습 0·1 / 평가 5·6
//   npx tsx test/bench/chordcheck.bench.ts --fit     학습 시드(0~4)만 돌려 모듈 임계값 격자 출력(평가 시드는 보지 않음)
// 세트: 기초 코드 20개 × [정상, 혼동 코드×2, 줄 하나 뮤트×4] × 다운 스트럼 × 표준·로우G × SNR 30/20dB × 시드 10
//   (eval-set.ts의 합성기·시드별 환경·환경별 보정·혼동 짝을 그대로 쓰되, 튜닝은 모든 시드에서 둘 다, SNR은 둘 다).
//   클립 2.0초(앞 0.3초 잡음 → 스트럼 → 1.7초 울림): 울림 중 가짜 재판정도 센다. 정상 클립의 잡음 성분만 따로 넣어 '잡음만' 오작동도 센다.
// 기준(평가 시드 5~9): 정상 오거부(불일치) ≤5%, 정상 일치 ≥90%, 혼동 코드 '맞음' 수용 ≤10%, 줄 하나 뮤트 탐지율(판정 가능 기준) ≥80%,
//   유령 결과율 0%(재작업 1: 끊김·잔향·감쇠·다시 치기 세트 + 한 번 치기 추가 결과 + 잡음만 결과).
//   - 정상 일치율·오거부의 분모 = 정상 클립 전체(결과 없음 = 일치 아님).
//   - 줄 하나 뮤트 탐지율(판정 가능 기준) = 뮤트한 줄이 'muted' / (그 줄이 'muted' 또는 'rang'). 'unknown'(유니즌 등 구조상 구분 불가)과
//     결과 없음은 분모에서 뺀다(전체 기준 탐지율도 함께 기록). 이 클립의 코드 판정은 '맞음'이어도 된다(정답이 같은 코드이므로).
import { writeFileSync, mkdirSync } from 'node:fs';
import { createChordCheck, decideCheck, CHORDCHECK_PARAMS, type ChordCheckParams, type ChordCheckResult, type CheckRaw } from '../../src/dsp/eval/chordcheck.ts';
import { createChordMatcher, type ChordMatcher } from '../../src/dsp/eval/chordmatch.ts';
import { defaultCalibration } from '../../src/dsp/eval/calibration.ts';
import { BASIC_CHORDS } from '../../src/music/howto.ts';
import { addNoise, mulberry32 } from '../gen/index.ts';
import { strumNotes, renderNotes, augment, uniform, type MuteKind, type Tuning } from '../gen/strum.ts';
import { envFor, shapeOf, stringsCalibration, confusionPairs, gitHash, pct, LEAD, CLIP, type Env } from './eval-set.ts';
import { renderGhost } from './ghost-set.ts';

const quick = process.argv.includes('--quick');
const fitMode = process.argv.includes('--fit');
const T0 = Date.now();
const CHORDS = [...BASIC_CHORDS];
const TUNINGS: Tuning[] = ['standard', 'lowG'];
const SNRS = [30, 20];
const TRAIN = quick ? [0, 1] : [0, 1, 2, 3, 4];
const EVAL = fitMode ? [] : quick ? [5, 6] : [5, 6, 7, 8, 9];
const TOTAL = 2.0;
const BLOCK = 128;
/** 개발용: --window=0.3 → 분석 창 길이를 바꿔 학습 격자(--fit)를 돌린다 */
const WIN_ARG = process.argv.find((a) => a.startsWith('--window='));
const RUN_PARAMS: Partial<ChordCheckParams> = WIN_ARG ? { windowS: Number(WIN_ARG.split('=')[1]) } : {};

type Kind = 'normal' | 'confusion' | 'mute1';
interface Clip { id: string; seed: number; tuning: Tuning; snr: number; expected: string; played: string; kind: Kind; mutedString: number | null }
interface Rec {
  c: Clip; train: boolean;
  /** 스트럼에 해당하는 결과(온셋 −30~+100ms). 없으면 null */
  r: ChordCheckResult | null;
  /** 스트럼 밖의 추가 결과(울림 중 가짜 온셋) */
  extras: ChordCheckResult[];
  /** 잡음 성분만 넣었을 때의 결과 수(정상 클립만) */
  noiseOnly: number | null;
  noiseRise: number[];
}

const pairs = { standard: confusionPairs('standard'), lowG: confusionPairs('lowG') };

function clips(seed: number): Clip[] {
  const out: Clip[] = [];
  for (const tuning of TUNINGS) for (const snr of SNRS) for (const name of CHORDS) {
    const base = `${seed}-${tuning}-${snr}-${name}`;
    out.push({ id: `${base}-n`, seed, tuning, snr, expected: name, played: name, kind: 'normal', mutedString: null });
    for (const alt of pairs[tuning].get(name)!) out.push({ id: `${base}-c-${alt}`, seed, tuning, snr, expected: name, played: alt, kind: 'confusion', mutedString: null });
    for (let s = 0; s < 4; s++) out.push({ id: `${base}-m1-${s}`, seed, tuning, snr, expected: name, played: name, kind: 'mute1', mutedString: s });
  }
  return out;
}

/** eval-set.ts renderSample과 같은 합성(다운 스트럼, 줄 간격 8~40ms, 레벨 ±6dB, 디튠 ±5센트, 세기 −6~0dB, 뮤트 absent/damped 50:50) */
function render(c: Clip): { x: Float32Array; noise: Float32Array; env: Env } {
  const env: Env = { ...envFor(c.seed), tuning: c.tuning };
  const sr = env.sr;
  let h = 2166136261;
  for (let i = 0; i < c.id.length; i++) h = Math.imul(h ^ c.id.charCodeAt(i), 16777619);
  const r = mulberry32(h >>> 0);
  const mute: MuteKind[] = [0, 1, 2, 3].map((s) => (s === c.mutedString ? (r() < 0.5 ? 'absent' : 'damped') : 'none'));
  const notes = strumNotes({
    frets: shapeOf(c.played), tuning: c.tuning, direction: 'down', gapMs: uniform(r, 8, 40),
    levelsDb: [0, 1, 2, 3].map(() => uniform(r, -6, 6)), detuneCents: [0, 1, 2, 3].map(() => uniform(r, -5, 5)),
    velocityDb: uniform(r, -6, 0), mute,
  }, LEAD, h >>> 0);
  const clean = renderNotes(notes, sr, TOTAL, (h >>> 0) + 1);
  const a = { snrDb: c.snr, noiseKind: env.noiseKind, rt60: env.rt60, mic: env.mic, seed: (h >>> 0) + 2 };
  const pre = augment(clean, sr, { ...a, snrDb: null });
  // SNR 기준 구간은 eval-set과 같게(스트럼 ~ 0.9초)
  const { mixed, noise } = addNoise(pre, { snrDb: c.snr, kind: env.noiseKind, seed: a.seed, refRange: [Math.round(LEAD * sr), Math.round(CLIP * sr)] });
  return { x: mixed, noise, env };
}

const matchers = new Map<string, ChordMatcher>();
function matcherFor(key: string, make: () => ChordMatcher) {
  let m = matchers.get(key);
  if (!m) { m = make(); matchers.set(key, m); }
  return m;
}

function stream(x: Float32Array, sr: number, chord: string, cal: ReturnType<typeof stringsCalibration> | null, tuning: Tuning, params: Partial<ChordCheckParams>, mkey: string): ChordCheckResult[] {
  const calibration = cal ?? defaultCalibration(sr, tuning);
  const matcher = matcherFor(mkey, () => createChordMatcher({ calibration, params: CHORDCHECK_PARAMS.chord }));
  const chk = createChordCheck({ sampleRate: sr, calibration: cal ?? undefined, tuning, chord, matcher, params });
  const out: ChordCheckResult[] = [];
  for (let i = 0; i < x.length; i += BLOCK) out.push(...chk.push(x.subarray(i, Math.min(x.length, i + BLOCK))));
  return out;
}

function run(seeds: number[], params: Partial<ChordCheckParams>, opts: { noiseOnly: boolean; uncalibrated?: boolean; kinds?: Kind[] }): Rec[] {
  const recs: Rec[] = [];
  for (const seed of seeds) for (const c of clips(seed)) {
    if (opts.kinds && !opts.kinds.includes(c.kind)) continue;
    const { x, noise, env } = render(c);
    const sr = env.sr;
    const cal = opts.uncalibrated ? null : stringsCalibration(env);
    const mkey = `${opts.uncalibrated ? 'def' : 'cal'}|${seed}|${c.tuning}|${sr}`;
    const res = stream(x, sr, c.expected, cal, c.tuning, params, mkey);
    const truth = Math.round(LEAD * sr);
    const isStrum = (q: ChordCheckResult) => q.onsetSample >= truth - 0.03 * sr && q.onsetSample <= truth + 0.1 * sr;
    const r = res.find(isStrum) ?? null;
    const extras = res.filter((q) => q !== r);
    const nres = opts.noiseOnly && c.kind === 'normal' ? stream(noise, sr, c.expected, cal, c.tuning, params, mkey) : null;
    recs.push({ c, train: TRAIN.includes(seed), r, extras, noiseOnly: nres ? nres.length : null, noiseRise: nres ? nres.map((q) => q.onsetRiseDb) : [] });
  }
  return recs;
}

/** 원자료로 판정을 다시 계산(같은 decideCheck) — 모듈 임계값 격자용 */
const decide = (x: Rec, p: ChordCheckParams) => (x.r ? decideCheck(x.r.raw as CheckRaw, p) : null);

function metrics(list: Rec[], p: ChordCheckParams) {
  const normal = list.filter((x) => x.c.kind === 'normal');
  const conf = list.filter((x) => x.c.kind === 'confusion');
  const mute = list.filter((x) => x.c.kind === 'mute1');
  const v = (x: Rec) => decide(x, p)?.verdict ?? 'none';
  const cnt = (l: Rec[], k: string) => l.filter((x) => v(x) === k).length;
  // 줄 하나 뮤트
  let mDet = 0, mMiss = 0, mUnk = 0, mNone = 0, otherFalse = 0, otherN = 0;
  for (const x of mute) {
    const d = decide(x, p);
    if (!d) { mNone++; continue; }
    const st = d.strings[x.c.mutedString!];
    if (st === 'muted') mDet++; else if (st === 'rang') mMiss++; else mUnk++;
    d.strings.forEach((s, i) => { if (i !== x.c.mutedString && x.r!.frets[i]! >= 0) { otherN++; if (s === 'muted') otherFalse++; } });
  }
  // 정상 클립의 줄 오표시(울린 줄을 '안 울림')
  let nStrFalse = 0, nStrN = 0, nClipFalse = 0;
  for (const x of normal) {
    const d = decide(x, p);
    if (!d) continue;
    let any = false;
    d.strings.forEach((s, i) => { if (x.r!.frets[i]! >= 0 && s !== 'unknown') { nStrN++; if (s === 'muted') { nStrFalse++; any = true; } } });
    if (any) nClipFalse++;
  }
  const muteVerdicts = { match: cnt(mute, 'match'), uncertain: cnt(mute, 'uncertain'), mismatch: cnt(mute, 'mismatch'), none: cnt(mute, 'none') };
  return {
    nNormal: normal.length, nConfusion: conf.length, nMute1: mute.length,
    normalMatch: pct(cnt(normal, 'match'), normal.length),
    falseReject: pct(cnt(normal, 'mismatch'), normal.length),
    normalUncertain: pct(cnt(normal, 'uncertain'), normal.length),
    normalNoResult: pct(cnt(normal, 'none'), normal.length),
    confusionFalseAccept: pct(cnt(conf, 'match'), conf.length),
    confusionDetected: pct(cnt(conf, 'mismatch'), conf.length),
    confusionUncertain: pct(cnt(conf, 'uncertain') + cnt(conf, 'none'), conf.length),
    /** 불일치일 때 '비슷한 코드'가 실제로 친 코드인 비율 */
    confusionLikelyCorrect: pct(conf.filter((x) => v(x) === 'mismatch' && decide(x, p)!.likely === x.c.played).length, cnt(conf, 'mismatch')),
    muteDetectDeterminable: pct(mDet, mDet + mMiss),
    muteDetectOverall: pct(mDet, mute.length),
    muteUndeterminable: pct(mUnk + mNone, mute.length),
    muteOtherStringFalseMuted: pct(otherFalse, otherN),
    muteChordVerdicts: muteVerdicts,
    muteChordMismatch: pct(muteVerdicts.mismatch, mute.length),
    normalStringFalseMuted: pct(nStrFalse, nStrN),
    normalClipAnyFalseMuted: pct(nClipFalse, normal.length),
    counts: { mDet, mMiss, mUnk, mNone },
  };
}

function extraMetrics(list: Rec[]) {
  const normal = list.filter((x) => x.noiseOnly !== null);
  return {
    clips: list.length,
    clipsWithExtraResult: pct(list.filter((x) => x.extras.length > 0).length, list.length),
    noiseOnlyClips: normal.length,
    noiseOnlyFalseTrigger: pct(normal.filter((x) => (x.noiseOnly ?? 0) > 0).length, normal.length),
    onsetLatencyMsP95: (() => {
      const l = list.filter((x) => x.r).map((x) => ((x.r!.emittedSample - x.r!.onsetSample) / envFor(x.c.seed).sr) * 1000).sort((a, b) => a - b);
      return l.length ? Math.round(l[Math.min(l.length - 1, Math.ceil(0.95 * l.length) - 1)]!) : null;
    })(),
  };
}

// ---------- 유령 결과 세트(재작업 1) ----------
// 보정 있음·없음 × 시드 × 튜닝 × 기초 20코드 × 4종(SNR 30/20 무작위). 첫 스트럼(0.3초) 뒤:
//   cut       0.6~2.5초 뒤 손바닥으로 끊김(페이드 0~20ms), 잔향은 시드 환경 그대로 → 1.0~2.0초 뒤 진짜 스트럼
//   cutReverb 위와 같되 잔향 0.6초 강제(끊긴 뒤 잔향)
//   decay     끊지 않고 6초 자연 감쇠(KS 감쇠 0.999) → 6.3초에 진짜 스트럼
//   restrum   울리는 중 0.8~2.0초 뒤 다시 치기(세기 −6~0dB)
// 진짜 스트럼 = 두 번 모두 기대 코드를 정상으로. 유령 결과 = 진짜 스트럼(−30~+100ms) 밖에서 나온 결과.
type GhostKind = 'cut' | 'cutReverb' | 'decay' | 'restrum';
const GHOST_KINDS: GhostKind[] = ['cut', 'cutReverb', 'decay', 'restrum'];
interface GhostRec { cal: 'cal' | 'none'; seed: number; train: boolean; tuning: Tuning; chord: string; kind: GhostKind; snr: number; strums: number[]; results: ChordCheckResult[]; ghosts: ChordCheckResult[]; second: ChordCheckResult | null; firstR: ChordCheckResult | null }
function runGhost(seeds: number[], params: Partial<ChordCheckParams>): GhostRec[] {
  const out: GhostRec[] = [];
  for (const calMode of ['cal', 'none'] as const) for (const seed of seeds) for (const tuning of TUNINGS) for (const chord of CHORDS) for (const kind of GHOST_KINDS) {
    const env: Env = { ...envFor(seed), tuning };
    const sr = env.sr;
    const id = `g-${seed}-${tuning}-${chord}-${kind}`;
    let h = 2166136261;
    for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
    const r = mulberry32(h >>> 0);
    const snr = r() < 0.5 ? 30 : 20;
    const frets = shapeOf(chord);
    const strum = (at: number, vel = 0) => ({ at, frets, gapMs: uniform(r, 8, 40), levelsDb: [0, 1, 2, 3].map(() => uniform(r, -6, 6)), velocityDb: vel });
    const t1 = LEAD;
    let ending: Parameters<typeof renderGhost>[0]['ending'];
    let t2: number;
    let decay: number | undefined;
    if (kind === 'cut' || kind === 'cutReverb') { const tc = t1 + uniform(r, 0.6, 2.5); ending = { kind: 'cut', at: tc, fadeMs: uniform(r, 0, 20) }; t2 = tc + uniform(r, 1.0, 2.0); }
    else if (kind === 'decay') { ending = { kind: 'decay' }; t2 = t1 + 6.0; decay = 0.999; }
    else { ending = { kind: 'decay' }; t2 = t1 + uniform(r, 0.8, 2.0); }
    const total = t2 + 1.2;
    const dry = renderGhost({ sr, tuning, total, seed: h >>> 0, decay, first: strum(t1, uniform(r, -6, 0)), ending, second: strum(t2, uniform(r, -6, 0)) });
    const a = { snrDb: null, noiseKind: env.noiseKind, rt60: kind === 'cutReverb' ? 0.6 : env.rt60, mic: env.mic, seed: (h >>> 0) + 2 };
    const pre = augment(dry, sr, a);
    const x = addNoise(pre, { snrDb: snr, kind: env.noiseKind, seed: (h >>> 0) + 3, refRange: [Math.round(t1 * sr), Math.round((t1 + 0.6) * sr)] }).mixed;
    // 보정 있음(환경별 보정) / 없음(기본 보정, 온셋 잡음 바닥 적응 추정 — F 재현 사례 조건) 둘 다
    const cal = calMode === 'cal' ? stringsCalibration(env) : null;
    const res = stream(x, sr, chord, cal, tuning, params, `${calMode === 'cal' ? 'cal' : 'def'}|${seed}|${tuning}|${sr}`);
    const near = (q: ChordCheckResult, t: number) => q.onsetSample >= (t - 0.03) * sr && q.onsetSample <= (t + 0.1) * sr;
    out.push({
      cal: calMode, seed, train: TRAIN.includes(seed), tuning, chord, kind, snr, strums: [t1, t2], results: res,
      ghosts: res.filter((q) => !near(q, t1) && !near(q, t2)), firstR: res.find((q) => near(q, t1)) ?? null, second: res.find((q) => near(q, t2)) ?? null,
    });
  }
  return out;
}
function ghostMetrics(list: GhostRec[]) {
  const sub = (l: GhostRec[]) => ({
    clips: l.length,
    ghostRate: pct(l.filter((x) => x.ghosts.length > 0).length, l.length),
    ghostResults: l.reduce((a, x) => a + x.ghosts.length, 0),
    realStrumMissed: pct(l.reduce((a, x) => a + (x.firstR ? 0 : 1) + (x.second ? 0 : 1), 0), 2 * l.length),
    secondMatch: pct(l.filter((x) => x.second?.verdict === 'match').length, l.length),
    secondFalseReject: pct(l.filter((x) => x.second?.verdict === 'mismatch').length, l.length),
  });
  return { all: sub(list), byCalibration: { cal: sub(list.filter((x) => x.cal === 'cal')), none: sub(list.filter((x) => x.cal === 'none')) }, byKind: Object.fromEntries(GHOST_KINDS.map((k) => [k, sub(list.filter((x) => x.kind === k))])), ghostList: list.filter((x) => x.ghosts.length).slice(0, 30).map((x) => ({ id: `${x.cal}-${x.seed}-${x.tuning}-${x.chord}-${x.kind}`, at: x.ghosts.map((g) => +(g.onsetSample / envFor(x.seed).sr).toFixed(3)), gainDb: x.ghosts.map((g) => +g.onsetGainDb.toFixed(1)), verdict: x.ghosts.map((g) => g.verdict) })) };
}

// ---------- 학습 시드 격자(--fit) — 선택 규칙은 평가 시드를 보기 전에 정했다 ----------
// 1단계(줄 문턱): 학습 뮤트 탐지율(판정 가능) ≥ 85%(목표 80%에 5%p 여유)인 후보 중 정상 클립 줄 오표시율 최소(같으면 τ 작은 쪽).
// 2단계(코드): 1단계 문턱 고정. 학습 오거부 ≤ 1%, 혼동 수용 ≤ 5%(기준의 절반), 정상 일치율이 최대값 −0.5%p 이내,
//   혼동 코드 '다른 코드' 안내율 ≥ 85%인 후보 중 mismatchMargin 큰 쪽(정상·줄 하나 뮤트를 '다른 코드'로 잘못 안내하는 일을 최소화)
//   → 혼동 수용 작은 쪽 → 일치 마진 큰 쪽 → 재확인·구제 끔 우선.
// 3단계(재작업 1, 소리 커짐 문턱 minGainDb): 문턱 없이 돌린 학습 결과에서 진짜 스트럼 손실 ≤ 0.5%, 울리는 중 다시 치기 손실 ≤ 5%인
//   가장 큰 값(학습 유령 결과를 모두 없애는지 확인) → 4dB.
// 0단계(분석 창): 0.17·0.3·0.5·0.8초를 학습 시드로 비교(--window=…) → 0.5초(정상 일치·줄 오표시 모두 가장 좋음, 0.8초는 개선 없음).
const TAUS = [22.5, 25, 27.5, 30, 32.5, 35, 37.5, 40];
const TAUS_MED = [25, 27.5, 30, 32.5, 35, 40];
const MARGINS = Array.from({ length: 13 }, (_, i) => Math.round(i * 5) / 1000); // 0~0.06
const MATCH_MARGINS = [0, 0.005, 0.01, 0.015, 0.02];
function fit(train: Rec[]) {
  const stageA: { tauDb: number; tauMediumDb: number; det: number; fm: number }[] = [];
  for (const tauDb of TAUS) for (const tauMediumDb of TAUS_MED) {
    const m = metrics(train, { ...CHORDCHECK_PARAMS, strings: { ...CHORDCHECK_PARAMS.strings, tauDb, tauMediumDb } });
    stageA.push({ tauDb, tauMediumDb, det: m.muteDetectDeterminable ?? 0, fm: m.normalStringFalseMuted ?? 100 });
  }
  const okA = stageA.filter((x) => x.det >= 85).sort((x, y) => x.fm - y.fm || x.tauDb - y.tauDb || x.tauMediumDb - y.tauMediumDb);
  const a = okA[0] ?? { tauDb: CHORDCHECK_PARAMS.strings.tauDb, tauMediumDb: CHORDCHECK_PARAMS.strings.tauMediumDb, det: 0, fm: 0 };
  const strings = { ...CHORDCHECK_PARAMS.strings, tauDb: a.tauDb, tauMediumDb: a.tauMediumDb };
  const rows: { p: ChordCheckParams; m: ReturnType<typeof metrics> }[] = [];
  for (const mutedRecheck of [false, true]) for (const rescue of [false, true]) for (const margin of MATCH_MARGINS) for (const mismatchMargin of MARGINS) {
    const p = { ...CHORDCHECK_PARAMS, strings, mutedRecheck, rescue, mismatchMargin, chord: { ...CHORDCHECK_PARAMS.chord, margin } };
    rows.push({ p, m: metrics(train, p) });
  }
  const feas = rows.filter((r) => (r.m.falseReject ?? 100) <= 1 && (r.m.confusionFalseAccept ?? 100) <= 5);
  const best = Math.max(...feas.map((r) => r.m.normalMatch ?? 0));
  const ok = feas.filter((r) => (r.m.normalMatch ?? 0) >= best - 0.5 && (r.m.confusionDetected ?? 0) >= 85);
  ok.sort((x, y) => y.p.mismatchMargin - x.p.mismatchMargin || (x.m.confusionFalseAccept ?? 0) - (y.m.confusionFalseAccept ?? 0) || y.p.chord.margin - x.p.chord.margin || Number(x.p.mutedRecheck) - Number(y.p.mutedRecheck) || Number(x.p.rescue) - Number(y.p.rescue));
  return { stageA: stageA.sort((x, y) => x.fm - y.fm), chosenA: a, rows, chosen: ok[0] ?? null, top: ok.slice(0, 15) };
}

if (fitMode) {
  const train = run(TRAIN, { ...RUN_PARAMS, minGainDb: -Infinity }, { noiseOnly: true });
  const f = fit(train);
  console.log('1단계 줄 문턱(오표시 오름차순 상위 12):');
  for (const x of f.stageA.slice(0, 12)) console.log(`  τ ${x.tauDb} τmed ${x.tauMediumDb}  muteDet ${x.det}  normalStrFalse ${x.fm}`);
  console.log('  선택:', JSON.stringify(f.chosenA));
  const fmt = (r: { p: ChordCheckParams; m: ReturnType<typeof metrics> }) => `recheck=${r.p.mutedRecheck ? 1 : 0} rescue=${r.p.rescue ? 1 : 0} m=${r.p.chord.margin} mm=${r.p.mismatchMargin.toFixed(3)}  nMatch ${r.m.normalMatch} FR ${r.m.falseReject} nUnc ${r.m.normalUncertain} none ${r.m.normalNoResult} | cFA ${r.m.confusionFalseAccept} cDet ${r.m.confusionDetected} | muteDet ${r.m.muteDetectDeterminable} muteMis ${r.m.muteChordMismatch} | nStrFalse ${r.m.normalStringFalseMuted} clipFalse ${r.m.normalClipAnyFalseMuted}`;
  console.log('2단계 상위 15:');
  for (const r of f.top) console.log('  ' + fmt(r));
  console.log('기본 규칙만(구제·재확인 끔, m 0.01, mm 0.01, 엔진 기본 τ):', fmt({ p: { ...CHORDCHECK_PARAMS, rescue: false, mutedRecheck: false, mismatchMargin: 0.01 }, m: metrics(train, { ...CHORDCHECK_PARAMS, rescue: false, mutedRecheck: false, mismatchMargin: 0.01 }) }));
  console.log('선택:', f.chosen ? fmt(f.chosen) : '없음', JSON.stringify(f.chosen?.p));
  console.log(JSON.stringify(extraMetrics(train)));
  const strum = train.filter((x) => x.r).map((x) => x.r!.onsetRiseDb).sort((a, b) => a - b);
  const ex = train.flatMap((x) => x.extras.map((e) => e.onsetRiseDb)).sort((a, b) => a - b);
  const q = (a: number[], f: number) => (a.length ? +a[Math.min(a.length - 1, Math.floor(f * a.length))]!.toFixed(1) : null);
  if (process.env.CONF) {
    const P1 = { ...CHORDCHECK_PARAMS };
    for (const conf of ['high', 'medium']) {
      let nf = 0, nn = 0, md = 0, mm = 0, rel120n = 0, rel120m = 0;
      for (const x of train) {
        if (!x.r) continue;
        const d = decide(x, P1)!;
        x.r.raw.confidence.forEach((c, i) => {
          if (c !== conf || d.strings[i] === 'unknown') return;
          const deep = (x.r!.raw.relDb[i] ?? 0) < -100;
          if (x.c.kind === 'normal') { nn++; if (d.strings[i] === 'muted') { nf++; if (deep) rel120n++; } }
          if (x.c.kind === 'mute1' && i === x.c.mutedString) { mm++; if (d.strings[i] === 'muted') { md++; if (deep) rel120m++; } }
        });
      }
      console.log(conf, 'normal false', nf, '/', nn, '(deep', rel120n, ')  mute det', md, '/', mm, '(deep', rel120m, ')');
    }
  }
  if (process.env.DUMP) {
    const P0 = CHORDCHECK_PARAMS;
    const show = (x: Rec) => { const d = decide(x, P0)!; return `${x.c.id} ${d.verdict} sE ${x.r!.raw.base.sExp.toFixed(3)} sA ${x.r!.raw.base.sAlt.toFixed(3)} ${x.r!.raw.base.bestAlt} [${d.strings.join(',')}] rel [${x.r!.raw.relDb.map((v) => v === null ? '-' : v.toFixed(0)).join(',')}]`; };
    for (const x of train.filter((x) => x.c.kind === 'normal' && x.r && decide(x, P0)!.verdict !== 'match')) console.log('N', show(x));
    for (const x of train.filter((x) => x.c.kind === 'confusion' && x.r && decide(x, P0)!.verdict !== 'mismatch')) console.log('C', show(x));
    const states = (k: Kind, v: string) => { const m = new Map<string, number>(); for (const x of train.filter((x) => x.c.kind === k && x.r && decide(x, P0)!.verdict === v)) { const d = decide(x, P0)!; const key = d.strings.includes('muted') ? 'hasMuted' : `rang${d.strings.filter((q) => q === 'rang').length}`; m.set(key, (m.get(key) ?? 0) + 1); } return Object.fromEntries(m); };
    console.log('normal-uncertain', states('normal', 'uncertain'), 'conf-uncertain', states('confusion', 'uncertain'), 'conf-mismatch', states('confusion', 'mismatch'));
  }
  console.log('riseDb strum p0/p1/p5', q(strum, 0), q(strum, 0.01), q(strum, 0.05), ' extras n', ex.length, 'p50/p95/max', q(ex, 0.5), q(ex, 0.95), q(ex, 1));
  const nr = train.flatMap((x) => x.noiseRise).sort((a, b) => a - b);
  const gt = runGhost(TRAIN, { ...RUN_PARAMS, minGainDb: -Infinity });
  const gReal = [...gt.flatMap((x) => [x.firstR, x.second].filter((q): q is ChordCheckResult => !!q).map((q) => q.onsetGainDb)), ...train.filter((x) => x.r).map((x) => x.r!.onsetGainDb)].sort((a, b) => a - b);
  const gGhost = gt.flatMap((x) => x.ghosts.map((g) => g.onsetGainDb)).sort((a, b) => a - b);
  const gRe = gt.filter((x) => x.kind === 'restrum' && x.second).map((x) => x.second!.onsetGainDb).sort((a, b) => a - b);
  console.log('소리 커짐(dB) 진짜 스트럼 n', gReal.length, 'min/p1/p5', q(gReal, 0), q(gReal, 0.01), q(gReal, 0.05), '| 울리는 중 다시 치기 min/p1/p5', q(gRe, 0), q(gRe, 0.01), q(gRe, 0.05), '| 유령 n', gGhost.length, 'max/p99/p95', q(gGhost, 1), q(gGhost, 0.99), q(gGhost, 0.95));
  console.log('문턱별(dB): ', [0, 1, 2, 3, 4, 5, 6, 8, 10].map((g) => `${g}: 유령 남음 ${gGhost.filter((v) => v >= g).length}, 진짜 잃음 ${pct(gReal.filter((v) => v < g).length, gReal.length)}%(다시치기 ${pct(gRe.filter((v) => v < g).length, gRe.length)}%)`).join(' | '));
  console.log('잡음만 결과 riseDb n', nr.length, 'max', q(nr, 1), ' | 문턱별 잃는 스트럼 비율(%):', [1, 1.5, 2, 2.5, 3].map((g) => `${g}dB ${pct(strum.filter((v) => v < g).length, strum.length)} (가짜 남음 ${ex.filter((v) => v >= g).length + nr.filter((v) => v >= g).length})`).join(', '));
  process.exit(0);
}

const all = run([...TRAIN, ...EVAL], {}, { noiseOnly: true });
const train = all.filter((x) => x.train);
const evalSet = all.filter((x) => !x.train);
const P = CHORDCHECK_PARAMS;
const evalM = metrics(evalSet, P);
const by = (key: (x: Rec) => string) => Object.fromEntries([...new Set(evalSet.map(key))].map((k) => [k, metrics(evalSet.filter((x) => key(x) === k), P)]));
const byChord = Object.fromEntries(CHORDS.map((ch) => {
  const m = metrics(evalSet.filter((x) => x.c.expected === ch), P);
  return [ch, { normalMatch: m.normalMatch, falseReject: m.falseReject, confusionFalseAccept: m.confusionFalseAccept, muteDetectDeterminable: m.muteDetectDeterminable, normalStringFalseMuted: m.normalStringFalseMuted }];
}));
const failures = {
  falseRejects: evalSet.filter((x) => x.c.kind === 'normal' && decide(x, P)?.verdict === 'mismatch').map((x) => ({ id: x.c.id, sExp: +x.r!.sExp.toFixed(3), sAlt: +x.r!.sAlt.toFixed(3), likely: x.r!.likely })),
  confusionAccepts: evalSet.filter((x) => x.c.kind === 'confusion' && decide(x, P)?.verdict === 'match').map((x) => ({ id: x.c.id, sExp: +x.r!.sExp.toFixed(3), sAlt: +x.r!.sAlt.toFixed(3), recheck: x.r!.mutedRecheck })),
};
const ghostAll = runGhost([...TRAIN, ...EVAL], {});
const ghostEval = ghostMetrics(ghostAll.filter((x) => !x.train));
const ghostTrain = ghostMetrics(ghostAll.filter((x) => x.train));
// 참고: 보정 없이(기본 보정) — 평가 시드, 정상·혼동만
const uncal = quick ? null : run(EVAL, {}, { noiseOnly: true, uncalibrated: true, kinds: ['normal', 'confusion'] });
const uncalM = uncal ? { ...metrics(uncal, P), extra: extraMetrics(uncal) } : null;

const evalExtraAll = extraMetrics(evalSet);
const criteria = { falseRejectMax: 5, normalMatchMin: 90, confusionFalseAcceptMax: 10, muteDetectDeterminableMin: 80, ghostRateMax: 0 };
const checks = {
  falseReject: (evalM.falseReject ?? 100) <= criteria.falseRejectMax,
  normalMatch: (evalM.normalMatch ?? 0) >= criteria.normalMatchMin,
  confusionFalseAccept: (evalM.confusionFalseAccept ?? 100) <= criteria.confusionFalseAcceptMax,
  muteDetectDeterminable: (evalM.muteDetectDeterminable ?? 0) >= criteria.muteDetectDeterminableMin,
  ghostRate: (ghostEval.all.ghostRate ?? 100) <= criteria.ghostRateMax && (evalExtraAll.clipsWithExtraResult ?? 100) <= criteria.ghostRateMax && (evalExtraAll.noiseOnlyFalseTrigger ?? 100) <= criteria.ghostRateMax,
};
const pass = Object.values(checks).every(Boolean);
const report = {
  bench: 'chordcheck', date: new Date().toISOString(), commit: gitHash(), quick, seconds: Math.round((Date.now() - T0) / 1000),
  path: '실시간 스트리밍: createChordCheck.push(128샘플 블록) — 온셋 검출 → 온셋 후 30~200ms 분석 → 판정(앱 워커와 같은 경로)',
  set: {
    chords: CHORDS, kinds: ['normal', 'confusion×2(eval-set confusionPairs, 30코드 중 템플릿 유사 상위 2)', 'mute1×4(absent/damped 50:50)'], dir: 'down',
    tunings: TUNINGS, snrDb: SNRS, trainSeeds: TRAIN, evalSeeds: EVAL, clipSec: TOTAL, blockSamples: BLOCK,
    augment: 'eval-set과 같음: 줄 간격 U(8,40)ms, 줄 레벨 U(±6)dB, 디튠 U(±5)센트, 세기 U(−6,0)dB, 시드별 환경(44.1/48k, 마이크 근사, 잔향, 백색/분홍), 환경별 보정 1회',
    nEval: evalSet.length, nTrain: train.length,
  },
  definitions: {
    normalMatch: '정상 클립 중 맞음(결과 없음·불확실·불일치는 맞음 아님)', falseReject: '정상 클립 중 불일치(다른 코드 같음)',
    confusionFalseAccept: '다른 코드를 쳤는데 맞음', muteDetectDeterminable: '줄 하나 뮤트 클립에서 뮤트한 줄이 muted / (muted + rang). unknown(유니즌 등)·결과 없음 제외',
    muteDetectOverall: '뮤트한 줄이 muted / 줄 하나 뮤트 클립 전체', normalStringFalseMuted: '정상 클립에서 판정 가능한 울린 줄을 muted로 표시한 비율',
    clipsWithExtraResult: '스트럼 한 번에 결과가 2개 이상 나온 클립(울림 중 가짜 온셋)', noiseOnlyFalseTrigger: '잡음만 2초 넣었을 때 결과가 나온 비율',
    ghostRate: '유령 결과 세트(끊김·끊긴 뒤 잔향·6초 감쇠·울리는 중 다시 치기)에서 진짜 스트럼(−30~+100ms) 밖 결과가 하나라도 나온 클립 비율. 기준 0%(유령 결과율 = 이것·한 번 치기 추가 결과·잡음만 결과 모두 0)',
    realStrumMissed: '유령 결과 세트의 진짜 스트럼(첫·두 번째) 중 결과가 없는 비율', secondMatch: '두 번째(진짜) 스트럼이 맞음인 비율',
  },
  params: P,
  trainWithShipped: metrics(train, P),
  eval: evalM, evalExtra: evalExtraAll,
  evalGhost: ghostEval, trainGhost: ghostTrain,
  evalByTuning: by((x) => x.c.tuning), evalBySnr: by((x) => String(x.c.snr)), evalByTuningSnr: by((x) => `${x.c.tuning}-${x.c.snr}`),
  evalByChord: byChord,
  evalUncalibratedInfo: uncalM,
  evalFailures: failures,
  criteria, checks, pass,
};
mkdirSync('reports', { recursive: true });
writeFileSync('reports/accuracy-chordcheck.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify({
  eval: { normalMatch: evalM.normalMatch, falseReject: evalM.falseReject, normalUncertain: evalM.normalUncertain, normalNoResult: evalM.normalNoResult, confusionFalseAccept: evalM.confusionFalseAccept, confusionDetected: evalM.confusionDetected, muteDetectDeterminable: evalM.muteDetectDeterminable, muteDetectOverall: evalM.muteDetectOverall, normalStringFalseMuted: evalM.normalStringFalseMuted },
  extra: report.evalExtra, ghost: { all: ghostEval.all, byKind: Object.fromEntries(Object.entries(ghostEval.byKind).map(([k, v]) => [k, [v.ghostRate, v.realStrumMissed, v.secondMatch, v.secondFalseReject]])) }, byTuning: Object.fromEntries(Object.entries(report.evalByTuning).map(([k, m]) => [k, [m.normalMatch, m.falseReject, m.confusionFalseAccept, m.muteDetectDeterminable]])),
  uncalibrated: uncalM && { normalMatch: uncalM.normalMatch, falseReject: uncalM.falseReject, confusionFalseAccept: uncalM.confusionFalseAccept, noiseOnlyFalseTrigger: uncalM.extra.noiseOnlyFalseTrigger },
  checks, pass, seconds: report.seconds,
}));
process.exit(pass ? 0 : 1);
