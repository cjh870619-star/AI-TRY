// P3-4 안 울린 줄(11_plan 3.3).
// 1) 줄별 기대 주파수 f_s(보정 f0 × 2^(fret/12))와 1~H배음 대역(±35센트) 에너지 E_s = Σ w^(h−1)·대역에너지.
// 2) 보정 템플릿(줄별 레벨·1~6배음 비율)으로 '줄 s가 이득 1로 울릴 때 줄 t의 대역에 생기는 에너지' 행렬 P를 만들고
//    E = P·g (g ≥ 0)를 비음수 최소제곱으로 푼다 → 줄별 이득 g_s. 옥타브·3배음 겹침도 이 행렬로 나눠진다.
// 3) 유니즌(같은 음 두 줄)은 행렬에서 구분할 수 없으므로 한 묶음으로 풀고 '판정 불가'(줄 번호 없음).
//    묶음 이득이 두 줄 기대치보다 크게 낮으면 pairWeak = true('하나 이상 약함').
// 4) r_s = 10·log10(g_s). 기준 = 판정 대상 중 최대 r. r_s < 기준 − τ 이면 안 울림.
// 신뢰도: 겹침 없음 high / 옥타브·3배음 medium / 유니즌 low(판정 불가). 높음·중간만 줄 번호 표시.
import { bandSum, synthPower, type Spectrum } from './spectrum.ts';
import { shapePartials, type Observed } from './chroma.ts';
import type { Confidence, EvalCalibration, StringVerdict, Tuning } from './types.ts';

export interface StringParams {
  /** 기준 대비 이 dB 이상 낮으면 안 울림(겹침 없는 줄) */
  tauDb: number;
  /** 옥타브·3배음 겹침 줄(신뢰도 중간)의 문턱 */
  tauMediumDb: number;
  /** 줄 에너지에 쓰는 배음 수와 가중(h번째 배음 가중 = hWeight^(h−1)) */
  harmonics: number;
  hWeight: number;
  /** 문턱 ± 이 dB 안이면(애매) 판정 불가 */
  marginDb: number;
  /** 대역 반폭(센트) */
  tolCents: number;
}
/** strings.bench.ts --grid(학습용 시드 0~4)로 고른 값: 기본음 대역만, ±35센트, τ 22.5 / 겹침 줄 25dB */
export const DEFAULT_STRING_PARAMS: StringParams = { tauDb: 22.5, tauMediumDb: 25, harmonics: 1, hWeight: 1, marginDb: 0, tolCents: 35 };

export interface StringGroup {
  strings: number[];
  kind: 'single' | 'unison';
  /** 다른 줄과 옥타브·3배음 관계로 겹치는가 */
  overlap: 'octave' | 'harmonic3' | null;
}

/** 운지 → 줄 묶음(유니즌 ±15센트는 한 묶음), 옥타브·3배음 겹침 표시. 11_plan 3.1 겹침 지도와 같은 규칙 */
export function stringGroups(frets: readonly number[], tuning: Tuning, tolCents = 15): StringGroup[] {
  const open = tuning === 'lowG' ? [55, 60, 64, 69] : [67, 60, 64, 69];
  const midi = frets.map((f, i) => (f < 0 ? null : open[i] + f));
  const groups: StringGroup[] = [];
  const used = new Set<number>();
  for (let a = 0; a < 4; a++) {
    if (midi[a] === null || used.has(a)) continue;
    const g = [a];
    for (let b = a + 1; b < 4; b++) if (midi[b] !== null && Math.abs(midi[b]! - midi[a]!) * 100 <= tolCents) { g.push(b); used.add(b); }
    used.add(a);
    groups.push({ strings: g, kind: g.length > 1 ? 'unison' : 'single', overlap: null });
  }
  const h3 = 1200 * Math.log2(3);
  for (const g of groups) {
    const m = midi[g.strings[0]]!;
    for (const o of groups) {
      if (o === g) continue;
      const c = Math.abs(midi[o.strings[0]]! - m) * 100;
      if (Math.abs(c - 1200) <= tolCents || Math.abs(c - 2400) <= tolCents) g.overlap = 'octave';
      else if (Math.abs(c - h3) <= tolCents && g.overlap === null) g.overlap = 'harmonic3';
    }
  }
  return groups;
}

/** 작은 비음수 최소제곱(변수 ≤ 4): 활성 집합 전수 탐색 */
export function nnls(A: number[][], b: number[]): number[] {
  const n = A[0]?.length ?? 0, m = A.length;
  let best: number[] = new Array(n).fill(0), bestR = b.reduce((s, v) => s + v * v, 0);
  for (let mask = 1; mask < 1 << n; mask++) {
    const idx = [...Array(n).keys()].filter((i) => mask & (1 << i));
    const k = idx.length;
    // 정규방정식 (AᵀA) x = Aᵀb
    const M = idx.map((i) => idx.map((j) => { let s = 0; for (let r = 0; r < m; r++) s += A[r][i] * A[r][j]; return s; }));
    const v = idx.map((i) => { let s = 0; for (let r = 0; r < m; r++) s += A[r][i] * b[r]; return s; });
    const x = solve(M, v);
    if (!x || x.some((xi) => xi < 0)) continue;
    const full = new Array(n).fill(0);
    idx.forEach((i, t) => (full[i] = x[t]));
    let res = 0;
    for (let r = 0; r < m; r++) { let s = b[r]; for (let j = 0; j < n; j++) s -= A[r][j] * full[j]; res += s * s; }
    if (res < bestR - 1e-30 * Math.max(1, bestR) || (k > 0 && res <= bestR && best.every((v0) => v0 === 0))) { bestR = res; best = full; }
  }
  return best;
}

function solve(M: number[][], v: number[]): number[] | null {
  const n = v.length;
  const a = M.map((r, i) => [...r, v[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    if (Math.abs(a[p][c]) < 1e-300) return null;
    [a[c], a[p]] = [a[p], a[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = a[r][c] / a[c][c];
      for (let k = c; k <= n; k++) a[r][k] -= f * a[c][k];
    }
  }
  return a.map((r, i) => r[n] / r[i]);
}

export interface StringsResult {
  verdicts: StringVerdict[];
  confidence: (Confidence | null)[];
  /** 줄별 상대 레벨(dB, 기준 = 가장 큰 줄 0dB). 운지상 뮤트·유니즌은 묶음 값 */
  relDb: (number | null)[];
  /** 유니즌 묶음의 합이 두 줄 기대치보다 τ/2 이상 낮음 → 하나 이상 약함 */
  pairWeak: boolean[];
  groups: StringGroup[];
}

/**
 * observed: observedChroma 결과(잡음 차감 전력 스펙트럼 포함). frets: 기대 운지(−1 = 뮤트, 판정 제외).
 */
export function analyzeStrings(observed: Pick<Observed, 'power' | 'like'>, frets: readonly number[], cal: EvalCalibration, p: StringParams = DEFAULT_STRING_PARAMS): StringsResult {
  const groups = stringGroups(frets, cal.tuning);
  const like = observed.like as Pick<Spectrum, 'fftSize' | 'sampleRate' | 'winLen'>;
  // 묶음별 대역(대표 줄의 1~3배음)
  const bandsOf = (g: StringGroup) => {
    const s = g.strings[0];
    const f = cal.strings[s].f0 * Math.pow(2, frets[s] / 12);
    return Array.from({ length: p.harmonics }, (_, i) => f * (i + 1));
  };
  const feat = (power: Float64Array, g: StringGroup) => bandsOf(g).reduce((acc, f, i) => acc + Math.pow(p.hWeight, i) * bandSum(power, like, f, p.tolCents), 0);
  const E = groups.map((g) => feat(observed.power, g));
  // 묶음 g가 이득 1(보정 레벨)로 울릴 때의 예측 스펙트럼(유니즌은 두 줄 합)
  const P: number[][] = groups.map(() => groups.map(() => 0));
  groups.forEach((gt, t) => {
    const fr = frets.map((f, i) => (gt.strings.includes(i) ? f : -1));
    const pw = synthPower(shapePartials(fr, cal), like);
    groups.forEach((gs, s) => { P[s][t] = feat(pw, gs); });
  });
  // 행 정규화(각 묶음 대역을 같은 비중으로)
  const A = P.map((row, s) => row.map((v) => v / (P[s][s] || 1)));
  const b = E.map((v, s) => v / (P[s][s] || 1));
  const g = nnls(A, b);
  const rel = g.map((x) => 10 * Math.log10(x + 1e-12));
  const ref = Math.max(...rel.map((r, i) => r - (groups[i].kind === 'unison' ? 0 : 0)));
  const verdicts: StringVerdict[] = frets.map(() => 'undetermined');
  const confidence: (Confidence | null)[] = frets.map(() => null);
  const relDb: (number | null)[] = frets.map(() => null);
  const pairWeak = frets.map(() => false);
  groups.forEach((gr, i) => {
    const r = rel[i] - ref;
    for (const s of gr.strings) relDb[s] = r;
    if (gr.kind === 'unison') {
      for (const s of gr.strings) { verdicts[s] = 'undetermined'; confidence[s] = 'low'; pairWeak[s] = r < -p.tauDb / 2; }
      return;
    }
    const s = gr.strings[0];
    confidence[s] = gr.overlap ? 'medium' : 'high';
    const tau = gr.overlap ? p.tauMediumDb : p.tauDb;
    if (Math.abs(r + tau) < p.marginDb) verdicts[s] = 'undetermined';
    else verdicts[s] = r < -tau ? 'muted' : 'ok';
  });
  return { verdicts, confidence, relDb, pairWeak, groups };
}
