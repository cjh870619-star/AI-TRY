// P3-3 코드 일치 벤치(11_plan 4.1~4.3). reports/accuracy-chord.json 기록, 기준 미달 시 종료 코드 1.
//   npx tsx test/bench/chord.bench.ts           전체(30코드 × [정상, 혼동×2] × 다운/업 × 시드 10 = 1,800 + SNR 10dB 1,800)
//   npx tsx test/bench/chord.bench.ts --quick   시드 4개(학습 0·1, 평가 5·6), SNR 10dB 생략
//   npx tsx test/bench/chord.bench.ts --grid    학습용 세트에서 특징 옵션 격자 탐색(개발용, 평가 세트는 보지 않음)
// 정확도 = (정상→일치 + 혼동→불일치) / 전체, '불확실'은 오답(정상:혼동 = 1:2라 혼동 쪽 가중이 큼 → 정상 일치율·균형 정확도도 함께 기록).
// 오거부 = 정상인데 불일치. 정식 지표는 실시간 경로 벤치(session.bench.ts), 이 벤치는 단독 스트로크 참고.
import { writeFileSync, mkdirSync } from 'node:fs';
import { createChordMatcher, DEFAULT_CHORD_PARAMS, decideScores, type ChordParams } from '../../src/dsp/eval/chordmatch.ts';
import { DEFAULT_CHROMA, type ChromaOptions } from '../../src/dsp/eval/chroma.ts';
import { buildSamples, renderSample, isTrain, detectedOnset, envFor, gitHash, pct, type Sample } from './eval-set.ts';

const quick = process.argv.includes('--quick');
const grid = process.argv.includes('--grid');
const T0 = Date.now();

interface Scored { s: Sample; sExp: number; sAlt: number; bestAlt: string | null; noOnset: boolean; onsetErrMs: number | null }

function score(samples: Sample[], copt: ChromaOptions): Scored[] {
  const matchers = new Map<number, ReturnType<typeof createChordMatcher>>();
  const out: Scored[] = [];
  for (const s of samples) {
    const r = renderSample(s);
    // 템플릿은 줄 보정(f0·레벨·배음)에만 의존하므로 시드(환경) 단위로 매처를 공유한다.
    let m = matchers.get(s.seed);
    if (!m) { m = createChordMatcher({ calibration: r.cal, chroma: copt }); matchers.set(s.seed, m); }
    const on = detectedOnset(r.x, r.cal, r.onsetSample);
    if (on === null) { out.push({ s, sExp: 0, sAlt: 0, bestAlt: null, noOnset: true, onsetErrMs: null }); continue; }
    const res = m.evaluate(r.x, on, { name: s.expected, frets: r.frets }, undefined, r.cal); // r.cal = 환경별 보정(잡음 바닥 포함) 하나
    out.push({ s, sExp: res.sExp, sAlt: res.sAlt, bestAlt: res.bestAlt, noOnset: false, onsetErrMs: ((on - r.onsetSample) / r.cal.sampleRate) * 1000 });
  }
  return out;
}

function verdict(x: Scored, p: ChordParams) { return x.noOnset ? 'uncertain' : decideScores(x.sExp, x.sAlt, p); }
function metrics(list: Scored[], p: ChordParams) {
  let correct = 0, normal = 0, nMatch = 0, nMis = 0, nUnc = 0, conf = 0, cMis = 0, cMatch = 0, cUnc = 0, noOnset = 0;
  for (const x of list) {
    const v = verdict(x, p);
    if (x.noOnset) noOnset++;
    if (x.s.kind === 'normal') { normal++; if (v === 'match') { nMatch++; correct++; } else if (v === 'mismatch') nMis++; else nUnc++; }
    else { conf++; if (v === 'mismatch') { cMis++; correct++; } else if (v === 'match') cMatch++; else cUnc++; }
  }
  return {
    n: list.length, accuracy: pct(correct, list.length), falseReject: pct(nMis, normal), normalUncertain: pct(nUnc, normal), normalMatch: pct(nMatch, normal),
    confusionDetected: pct(cMis, conf), confusionFalseAccept: pct(cMatch, conf), confusionUncertain: pct(cUnc, conf), noOnset,
    balancedAccuracy: normal && conf ? Math.round(((nMatch / normal + cMis / conf) / 2) * 1000) / 10 : null,
    counts: { normal, nMatch, nMis, nUnc, conf, cMis, cMatch, cUnc },
  };
}

/**
 * 학습용 세트에서 임계값 선택: ① 오거부 ≤ 5% 안에서 정확도 최대값을 찾고
 * ② 정확도가 그 값 −1%p 이상인 후보 중 마진 m이 가장 큰 것(동률이면 θ 작은 것) — 실제 녹음과의 차이에 대비한 안전 여유.
 */
function fit(list: Scored[], targetFR = 5): { p: ChordParams; m: ReturnType<typeof metrics> } {
  const cands: { p: ChordParams; m: ReturnType<typeof metrics> }[] = [];
  for (let th = 0; th <= 0.981; th += 0.01) for (let mg = 0; mg <= 0.3001; mg += 0.005) {
    const p = { theta: Math.round(th * 100) / 100, margin: Math.round(mg * 1000) / 1000 };
    const m = metrics(list, p);
    if ((m.falseReject ?? 0) <= targetFR) cands.push({ p, m });
  }
  const bestAcc = Math.max(...cands.map((c) => c.m.accuracy ?? 0));
  const ok = cands.filter((c) => (c.m.accuracy ?? 0) >= bestAcc - 1);
  ok.sort((a, b) => b.p.margin - a.p.margin || a.p.theta - b.p.theta);
  return ok[0];
}
/** 하14 확인: 고른 마진에서 학습 지표가 같은 θ 구간(평평한 구간)과 정상 표본 s_exp 분포 */
function thetaFlat(list: Scored[], p: ChordParams) {
  const ref = metrics(list, p);
  const same: number[] = [];
  for (let th = 0; th <= 0.981; th += 0.01) {
    const m = metrics(list, { theta: Math.round(th * 100) / 100, margin: p.margin });
    if (m.accuracy === ref.accuracy && m.falseReject === ref.falseReject && m.normalUncertain === ref.normalUncertain) same.push(Math.round(th * 100) / 100);
  }
  const se = list.filter((x) => x.s.kind === 'normal' && !x.noOnset).map((x) => x.sExp).sort((a, b) => a - b);
  const qq = (f: number) => +se[Math.min(se.length - 1, Math.floor(f * se.length))].toFixed(3);
  return { flatThetaFrom: same[0], flatThetaTo: same[same.length - 1], normalSExp: { min: +se[0].toFixed(3), p1: qq(0.01), p5: qq(0.05), p50: qq(0.5) } };
}

const seeds = quick ? [0, 1, 5, 6] : undefined;
const kinds: Sample['kind'][] = ['normal', 'confusion'];

if (grid) {
  const train = buildSamples({ seeds: [0, 1, 2, 3, 4], kinds });
  const opts: [string, ChromaOptions][] = [];
  for (const fold of [true, false]) for (const gamma of [0.3, 0.5, 1]) for (const fRef of [700, 1500])
    opts.push([`fold=${fold} γ=${gamma} fRef=${fRef}`, { ...DEFAULT_CHROMA, fold, gamma, fRef }]);
  for (const [label, o] of opts) {
    const sc = score(train, o);
    const f = fit(sc);
    console.log(label.padEnd(30), 'train acc', f.m.accuracy, 'FR', f.m.falseReject, 'θ', f.p.theta, 'm', f.p.margin);
  }
  process.exit(0);
}

const samples = buildSamples({ seeds, kinds });
const scored = score(samples, DEFAULT_CHROMA);
const train = scored.filter((x) => isTrain(x.s.seed));
const evalSet = scored.filter((x) => !isTrain(x.s.seed));
const fitted = fit(train);
const flat = thetaFlat(train, fitted.p);
const shipped = DEFAULT_CHORD_PARAMS;
const evalM = metrics(evalSet, shipped);
const bySnr = Object.fromEntries([30, 20].map((snr) => [snr, metrics(evalSet.filter((x) => x.s.snrDb === snr), shipped)]));
const byTuning = Object.fromEntries(['standard', 'lowG'].map((t) => [t, metrics(evalSet.filter((x) => envFor(x.s.seed).tuning === t), shipped)]));
const byChord = Object.fromEntries([...new Set(evalSet.map((x) => x.s.expected))].map((c) => {
  const m = metrics(evalSet.filter((x) => x.s.expected === c), shipped);
  return [c, { accuracy: m.accuracy, falseReject: m.falseReject, normalUncertain: m.normalUncertain }];
}));
const falseRejects = evalSet.filter((x) => x.s.kind === 'normal' && verdict(x, shipped) === 'mismatch').map((x) => ({ id: x.s.id, sExp: +x.sExp.toFixed(3), sAlt: +x.sAlt.toFixed(3), bestAlt: x.bestAlt }));
const falseAccepts = evalSet.filter((x) => x.s.kind === 'confusion' && verdict(x, shipped) === 'match').map((x) => ({ id: x.s.id, sExp: +x.sExp.toFixed(3), sAlt: +x.sAlt.toFixed(3), bestAlt: x.bestAlt }));

let snr10: ReturnType<typeof metrics> | null = null;
if (!quick) {
  const s10 = score(buildSamples({ seeds: [5, 6, 7, 8, 9], kinds, snrOverride: 10 }), DEFAULT_CHROMA);
  snr10 = metrics(s10, shipped);
}

const pass = (evalM.accuracy ?? 0) >= 90 && (evalM.falseReject ?? 100) <= 5;
const report = {
  bench: 'chord', date: new Date().toISOString(), commit: gitHash(), quick, seconds: Math.round((Date.now() - T0) / 1000),
  set: { chords: 30, kinds, dirs: ['down', 'up'], seeds: seeds ?? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], trainSeeds: '0-4', evalSeeds: '5-9', snr: '각 표본 30 또는 20dB(무작위)', augment: '줄 간격 U(8,40)ms, 줄 레벨 U(±6)dB, 디튠 U(±5)센트, 세기 U(−6,0)dB, 시드별 환경: 44.1/48k, 마이크 근사 60%, 잔향 없음/0.3/0.6초, 백색/분홍, 시드 3·8 로우G' },
  chroma: DEFAULT_CHROMA,
  params: { shipped, fittedOnTrain: fitted.p, grid: 'θ 0~0.98(0.01), m 0~0.30(0.005)', trainThetaFlat: flat, trainMetricsWithFitted: fitted.m, trainMetricsWithShipped: metrics(train, shipped) },
  eval: evalM, evalBySnr: bySnr, evalByTuning: byTuning, evalByChord: byChord,
  evalSnr10Info: snr10,
  evalFalseRejects: falseRejects, evalFalseAccepts: falseAccepts,
  criteria: { accuracyMin: 90, falseRejectMax: 5 }, pass,
};
mkdirSync('reports', { recursive: true });
writeFileSync('reports/accuracy-chord.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify({ eval: { normalMatch: evalM.normalMatch, balancedAccuracy: evalM.balancedAccuracy, accuracy: evalM.accuracy, falseReject: evalM.falseReject, normalUncertain: evalM.normalUncertain, confusionDetected: evalM.confusionDetected, confusionFalseAccept: evalM.confusionFalseAccept, n: evalM.n, noOnset: evalM.noOnset }, fitted: fitted.p, shipped, trainAcc: fitted.m.accuracy, flat, snr10: snr10 && { accuracy: snr10.accuracy, falseReject: snr10.falseReject }, seconds: report.seconds, pass }));
process.exit(pass ? 0 : 1);
