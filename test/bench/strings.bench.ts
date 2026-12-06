// P3-4 안 울린 줄 벤치(11_plan 4.1~4.3). reports/accuracy-strings.json 기록. 목표 미달이어도 종료 코드 0(수치 보고 항목).
//   npx tsx test/bench/strings.bench.ts           30코드 × [정상, 1줄 뮤트×4, 2줄 뮤트×2] × 다운/업 × 시드 10 = 4,200 스트로크
//   npx tsx test/bench/strings.bench.ts --quick   시드 4개
// 판정 단위 = 기대 운지에서 울려야 하는 줄 하나. 양성 = 안 울림(muted).
//   판정 가능 기준 정확도 = 맞힘 / (판정 불가 아닌 줄), 전체 기준 = 맞힘 / 전체(판정 불가 = 오답).
import { writeFileSync, mkdirSync } from 'node:fs';
import { createChordMatcher } from '../../src/dsp/eval/chordmatch.ts';
import { analyzeStrings, DEFAULT_STRING_PARAMS, type StringParams, type StringsResult } from '../../src/dsp/eval/strings.ts';
import { observedChroma } from '../../src/dsp/eval/chroma.ts';
import { buildSamples, renderSample, isTrain, detectedOnset, envFor, gitHash, pct, type Sample } from './eval-set.ts';
import type { MuteKind } from '../gen/strum.ts';

const quick = process.argv.includes('--quick');
const grid = process.argv.includes('--grid');
const T0 = Date.now();
void createChordMatcher;

interface Row { s: Sample; string: number; truthMuted: boolean; muteKind: MuteKind; relDb: number | null; group: 'single' | 'unison'; overlap: string | null; confidence: string | null; noOnset: boolean; chord: string; gapMs: number }

const seeds = grid ? [0, 1, 2, 3, 4] : quick ? [0, 1, 5, 6] : undefined;
const variants: [string, Partial<StringParams>][] = grid
  ? [['h3 w0.5', { harmonics: 3, hWeight: 0.5 }], ['h1 tol35', { harmonics: 1, hWeight: 1 }], ['h1 tol25', { harmonics: 1, hWeight: 1, tolCents: 25 }], ['h1 tol50', { harmonics: 1, hWeight: 1, tolCents: 50 }], ['h2 w0.3', { harmonics: 2, hWeight: 0.3 }]]
  : [['shipped', {}]];
const gridRows = new Map<string, Row[]>(variants.map(([k]) => [k, []]));
const samples = buildSamples({ seeds, kinds: ['normal', 'mute1', 'mute2'] });
for (const s of samples) {
  const r = renderSample(s);
  const on = detectedOnset(r.x, r.cal, r.onsetSample);
  const obs = on !== null ? observedChroma(r.x, on, r.cal) : null;
  for (const [vk, vp] of variants) {
  let res: StringsResult | null = null;
  if (obs) res = analyzeStrings(obs, r.frets, r.cal, { ...DEFAULT_STRING_PARAMS, ...vp, tauDb: 0, tauMediumDb: 0 });
  const rows = gridRows.get(vk)!;
  r.frets.forEach((f, i) => {
    if (f < 0) return;
    const g = res?.groups.find((gg) => gg.strings.includes(i));
    rows.push({
      s, string: i, truthMuted: s.muted[i], muteKind: r.mute[i], relDb: res ? res.relDb[i] : null, group: g?.kind ?? 'single',
      overlap: g?.overlap ?? null, confidence: res ? res.confidence[i] : null, noOnset: on === null, chord: s.expected, gapMs: r.gapMs,
    });
  });
  }
}
const rows = gridRows.get(variants[0][0])!;

type Pred = 'ok' | 'muted' | 'undetermined';
function predict(x: Row, p: StringParams): Pred {
  if (x.noOnset || x.relDb === null || x.group === 'unison') return 'undetermined';
  const tau = x.overlap ? p.tauMediumDb : p.tauDb;
  if (Math.abs(x.relDb + tau) < p.marginDb) return 'undetermined';
  return x.relDb < -tau ? 'muted' : 'ok';
}
function metrics(list: Row[], p: StringParams) {
  let tp = 0, fp = 0, tn = 0, fn = 0, und = 0, undMuted = 0, structural = 0;
  for (const x of list) {
    const v = predict(x, p);
    if (v === 'undetermined') { und++; if (x.truthMuted) undMuted++; if (x.group === 'unison') structural++; continue; }
    if (v === 'muted') { if (x.truthMuted) tp++; else fp++; } else { if (x.truthMuted) fn++; else tn++; }
  }
  const det = tp + fp + tn + fn;
  const prec = tp + fp ? tp / (tp + fp) : null, rec = tp + fn ? tp / (tp + fn) : null;
  const totalMuted = tp + fn + undMuted;
  return {
    n: list.length, determinable: det,
    accuracyDeterminable: pct(tp + tn, det), accuracyOverall: pct(tp + tn, list.length),
    precision: prec === null ? null : Math.round(prec * 1000) / 10, recallDeterminable: rec === null ? null : Math.round(rec * 1000) / 10,
    recallOverall: pct(tp, totalMuted), f1: prec && rec ? Math.round(((2 * prec * rec) / (prec + rec)) * 1000) / 10 : null,
    undeterminedRate: pct(und, list.length), structuralUndeterminedRate: pct(structural, list.length),
    falseMutedRateOnSoundingStrings: pct(fp, fp + tn), counts: { tp, fp, tn, fn, und },
  };
}
/** 학습용: 신뢰도별로 판정 가능 기준 정확도 최대가 되는 τ(마진 0)를 따로 고른다 */
function fit(list: Row[], base: StringParams = DEFAULT_STRING_PARAMS): StringParams {
  const pickTau = (sub: Row[], key: 'tauDb' | 'tauMediumDb') => {
    let best = base[key], bv = -1;
    for (let tau = 3; tau <= 40; tau += 0.5) {
      const a = metrics(sub, { ...base, tauDb: tau, tauMediumDb: tau, marginDb: 0 }).accuracyDeterminable ?? 0;
      if (a > bv) { bv = a; best = tau; }
    }
    return best;
  };
  return { ...base, marginDb: 0, tauDb: pickTau(list.filter((x) => !x.overlap), 'tauDb'), tauMediumDb: pickTau(list.filter((x) => !!x.overlap), 'tauMediumDb') };
}
if (grid) {
  for (const [vk, vp] of variants) {
    const base = { ...DEFAULT_STRING_PARAMS, ...vp };
    const f = fit(gridRows.get(vk)!, base);
    const m = metrics(gridRows.get(vk)!, f);
    console.log(vk.padEnd(10), 'τ', f.tauDb, 'τmed', f.tauMediumDb, 'train accDet', m.accuracyDeterminable, 'prec', m.precision, 'rec', m.recallDeterminable, 'falseMuted', m.falseMutedRateOnSoundingStrings);
  }
  process.exit(0);
}

const train = rows.filter((x) => isTrain(x.s.seed));
const evalRows = rows.filter((x) => !isTrain(x.s.seed));
const fitted = fit(train);
const shipped = DEFAULT_STRING_PARAMS;
const by = <K extends string>(key: (x: Row) => K) => {
  const ks = [...new Set(evalRows.map(key))];
  return Object.fromEntries(ks.map((k) => [k, metrics(evalRows.filter((x) => key(x) === k), shipped)]));
};
const report = {
  bench: 'strings', date: new Date().toISOString(), commit: gitHash(), quick, seconds: 0,
  set: { chords: 30, kinds: ['normal', 'mute1×4', 'mute2×2'], dirs: ['down', 'up'], trainSeeds: '0-4', evalSeeds: '5-9', mute: '안 울림 = absent(아예 없음) 또는 damped(손가락에 닿아 약 10~30ms 안에 사라짐) 50:50', snr: '각 표본 30 또는 20dB' },
  params: { shipped, fittedOnTrain: fitted, trainWithFitted: metrics(train, fitted), trainWithShipped: metrics(train, shipped) },
  eval: metrics(evalRows, shipped),
  evalByOverlap: by((x) => (x.group === 'unison' ? 'unison' : x.overlap ?? 'none')),
  evalByConfidence: by((x) => x.confidence ?? 'none'),
  evalByMuteKind: by((x) => (x.truthMuted ? x.muteKind : 'sounding')),
  evalByKind: by((x) => x.s.kind),
  evalBySnr: by((x) => String(x.s.snrDb)),
  evalByTuning: by((x) => envFor(x.s.seed).tuning),
  evalByChord: Object.fromEntries(Object.entries(by((x) => x.chord)).map(([k, v]) => [k, { acc: v.accuracyDeterminable, und: v.undeterminedRate, prec: v.precision, rec: v.recallDeterminable }])),
  target: { accuracyDeterminableMin: 80, note: '목표 미달이어도 실패로 보지 않음(00_brief)' },
};
report.seconds = Math.round((Date.now() - T0) / 1000);
mkdirSync('reports', { recursive: true });
writeFileSync('reports/accuracy-strings.json', JSON.stringify(report, null, 2));
const e = report.eval;
console.log(JSON.stringify({ eval: { accDet: e.accuracyDeterminable, accAll: e.accuracyOverall, prec: e.precision, recDet: e.recallDeterminable, recAll: e.recallOverall, f1: e.f1, und: e.undeterminedRate, falseMuted: e.falseMutedRateOnSoundingStrings, n: e.n }, fitted: fitted.tauDb, shipped: shipped.tauDb, trainAccDet: report.params.trainWithFitted.accuracyDeterminable, seconds: report.seconds }));
process.exit(0);
