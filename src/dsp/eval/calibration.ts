// P3-1 보정 엔진(11_plan 1.8·3.6): 잡음 바닥, 줄별 f0·1~6배음 비율·레벨, 지연(루프백 상호상관 / 탭).
import { fft } from '../fft.ts';
import { segmentSpectrum, bandMax, hann, db, median } from './spectrum.ts';
import type { EvalCalibration, StringCalibration, Tuning } from './types.ts';

export const NOISE_FFT = 8192;
/** 코드·줄 분석 창과 같은 구간: 온셋 후 30~200ms */
export const ANALYSIS_START_S = 0.03;
export const ANALYSIS_LEN_S = 0.17;
const OPEN_SEMIS: Record<Tuning, number[]> = { standard: [-2, -9, -5, 0], lowG: [-14, -9, -5, 0] };

export function nominalOpenHz(tuning: Tuning, a4 = 440): number[] {
  return OPEN_SEMIS[tuning].map((s) => a4 * Math.pow(2, s / 12));
}

// ---------- 잡음 바닥 ----------
export interface NoiseFloor { noiseFloorDb: Float32Array; noiseFftSize: number; noiseRmsDb: number }

/** 조용한 구간(약 2초)의 평균 PSD(Hann 창 에너지로 정규화, dB)와 RMS. 50% 겹침 프레임 평균. */
export function measureNoiseFloor(x: Float32Array, sampleRate: number, fftSize = NOISE_FFT): NoiseFloor {
  const half = fftSize / 2;
  const acc = new Float64Array(half + 1);
  let frames = 0;
  for (let s = 0; s + fftSize <= x.length; s += fftSize / 2) {
    const sp = segmentSpectrum(x, s, fftSize, fftSize, sampleRate);
    for (let k = 0; k <= half; k++) acc[k] += sp.power[k] / sp.winEnergy;
    frames++;
  }
  if (frames === 0) {
    const sp = segmentSpectrum(x, 0, Math.min(x.length, fftSize), fftSize, sampleRate);
    for (let k = 0; k <= half; k++) acc[k] += sp.power[k] / Math.max(1e-12, sp.winEnergy);
    frames = 1;
  }
  const out = new Float32Array(half + 1);
  for (let k = 0; k <= half; k++) out[k] = db(acc[k] / frames);
  let ss = 0;
  for (let i = 0; i < x.length; i++) ss += x[i] * x[i];
  return { noiseFloorDb: out, noiseFftSize: fftSize, noiseRmsDb: db(ss / Math.max(1, x.length)) };
}

// ---------- 튕김 찾기(보정 전용, 단순 에너지 포락) ----------
/** 10ms 포락에서 직전 60ms 최소보다 15dB 이상 오르는 지점. 반환: 샘플 위치(포락 −20dB 교차로 앞당김) */
export function findPlucks(x: Float32Array, sr: number, maxPlucks = 8): number[] {
  const hop = Math.round(0.002 * sr), win = Math.round(0.01 * sr);
  const env: number[] = [];
  for (let s = 0; s + win <= x.length; s += hop) {
    let e = 0;
    for (let i = 0; i < win; i++) e += x[s + i] * x[s + i];
    env.push(db(e / win));
  }
  const look = Math.round(0.06 / 0.002);
  const out: number[] = [];
  let i = look;
  while (i < env.length && out.length < maxPlucks) {
    let mn = Infinity;
    for (let j = i - look; j < i; j++) mn = Math.min(mn, env[j]);
    if (env[i] - mn >= 15) {
      // 봉우리까지 올라간 뒤 봉우리 −20dB 교차 시점을 온셋으로
      let pk = i;
      while (pk + 1 < env.length && env[pk + 1] >= env[pk]) pk++;
      let on = pk;
      while (on > 0 && env[on] > env[pk] - 20 && env[on - 1] < env[on] + 0.01) on--;
      out.push(on * hop);
      i = pk + Math.round(0.3 / 0.002); // 다음 튕김은 0.3초 뒤부터
    } else i++;
  }
  return out;
}

// ---------- 줄별 f0·배음 ----------
export interface PluckMeasure { onsetSample: number; f0: number; levelDb: number; harmonicRatios: number[] }

/** 고해상도 FFT(0 패딩 2^17) 로그 크기 포물선 보간으로 nominal ±80센트 안의 최대 봉우리. */
export function refineF0(x: Float32Array, start: number, len: number, sr: number, approx: number): number {
  const N = 1 << 17;
  const n = Math.min(len, x.length - start, N);
  const re = new Float64Array(N), im = new Float64Array(N);
  const w = hann(n);
  for (let i = 0; i < n; i++) re[i] = x[start + i] * w[i];
  fft(re, im);
  const mag = (k: number) => Math.log(Math.hypot(re[k], im[k]) + 1e-30);
  const lo = Math.floor((approx * Math.pow(2, -80 / 1200) * N) / sr);
  const hi = Math.ceil((approx * Math.pow(2, 80 / 1200) * N) / sr);
  let best = lo, bv = -Infinity;
  for (let k = lo; k <= hi; k++) {
    const v = mag(k);
    if (v > bv) { bv = v; best = k; }
  }
  const a = mag(best - 1), b = mag(best), c = mag(best + 1);
  const den = a - 2 * b + c;
  const p = den !== 0 ? (0.5 * (a - c)) / den : 0;
  return ((best + p) * sr) / N;
}

export function measurePluck(x: Float32Array, sr: number, onsetSample: number, nominalHz: number): PluckMeasure {
  const f0 = refineF0(x, onsetSample + Math.round(0.1 * sr), Math.round(0.9 * sr), sr, nominalHz);
  const st = onsetSample + Math.round(ANALYSIS_START_S * sr);
  const len = Math.round(ANALYSIS_LEN_S * sr);
  const sp = segmentSpectrum(x, st, len, NOISE_FFT, sr);
  const amps: number[] = [];
  for (let h = 1; h <= 6; h++) amps.push(Math.sqrt(bandMax(sp.power, sp, h * f0, 40)));
  const a1 = amps[0] || 1e-12;
  // 진폭 환산: |X| = a·N/4
  const levelDb = 20 * Math.log10((a1 * 4) / sp.winLen + 1e-30);
  return { onsetSample, f0, levelDb, harmonicRatios: amps.map((a) => a / a1) };
}

export interface StringMeasureResult {
  string: StringCalibration;
  plucks: PluckMeasure[];
  centsFromNominal: number;
  /** ±50센트 밖이면 튜너 안내(11_plan 1.8) */
  needsTuning: boolean;
  error?: string;
}

/** 한 줄을 여러 번(기본 2회) 튕긴 녹음 → 평균 보정값 */
export function measureStringPlucks(x: Float32Array, sr: number, nominalHz: number, maxPlucks = 2): StringMeasureResult {
  const onsets = findPlucks(x, sr, maxPlucks);
  const plucks = onsets.map((o) => measurePluck(x, sr, o, nominalHz));
  if (plucks.length === 0) {
    return { string: { f0: nominalHz, levelDb: -60, harmonicRatios: [1, 0, 0, 0, 0, 0] }, plucks, centsFromNominal: 0, needsTuning: false, error: '튕김을 찾지 못함' };
  }
  // f0는 로그 평균, 배음 비율·레벨은 평균
  const f0 = Math.pow(2, plucks.reduce((s, p) => s + Math.log2(p.f0), 0) / plucks.length);
  const hr = [0, 1, 2, 3, 4, 5].map((h) => plucks.reduce((s, p) => s + p.harmonicRatios[h], 0) / plucks.length);
  const levelDb = plucks.reduce((s, p) => s + p.levelDb, 0) / plucks.length;
  const c = 1200 * Math.log2(f0 / nominalHz);
  return { string: { f0, levelDb, harmonicRatios: hr }, plucks, centsFromNominal: c, needsTuning: Math.abs(c) > 50 };
}

// ---------- 지연 ----------
export interface LatencyResult { ok: boolean; latencyMs: number; stdMs: number; perClickMs: number[]; reason?: string }

function summarize(lags: number[], minN: number, maxStdMs = 15): LatencyResult {
  if (lags.length < minN) return { ok: false, latencyMs: NaN, stdMs: NaN, perClickMs: lags, reason: '유효 측정 부족' };
  const m = median(lags);
  const sd = Math.sqrt(lags.reduce((s, v) => s + (v - m) * (v - m), 0) / lags.length);
  const ok = m >= 0 && m <= 400 && sd <= maxStdMs;
  return { ok, latencyMs: m, stdMs: sd, perClickMs: lags, reason: ok ? undefined : m < 0 || m > 400 ? '지연 0~400ms 밖' : `표준편차 >${maxStdMs}ms` };
}

/**
 * 루프백: 스피커로 낸 클릭(template)을 마이크로 되받아 클릭마다 0~maxMs 지연을 상호상관으로 찾는다.
 * 정규화 상관 ≥ minCorr인 클릭만 쓰고, 중앙값·표준편차로 판정(11_plan 1.8: 0~400ms, 표준편차 ≤15ms).
 */
export function measureLatencyLoopback(input: Float32Array, template: Float32Array, clickTimesSec: number[], sr: number, maxMs = 400, minCorr = 0.3): LatencyResult {
  const L = template.length;
  let te = 0;
  for (let i = 0; i < L; i++) te += template[i] * template[i];
  const maxLag = Math.round((maxMs / 1000) * sr);
  const lags: number[] = [];
  for (const t of clickTimesSec) {
    const base = Math.round(t * sr);
    let best = -1, bv = 0;
    // 창 에너지 누적합(정규화용)
    const seg0 = base, seg1 = Math.min(input.length, base + maxLag + L);
    if (seg1 - seg0 < L) continue;
    const cs = new Float64Array(seg1 - seg0 + 1);
    for (let i = seg0; i < seg1; i++) cs[i - seg0 + 1] = cs[i - seg0] + input[i] * input[i];
    for (let lag = 0; lag <= maxLag && base + lag + L <= input.length; lag++) {
      let r = 0;
      const o = base + lag;
      for (let i = 0; i < L; i++) r += input[o + i] * template[i];
      const e = cs[lag + L] - cs[lag];
      const nr = r / Math.sqrt(te * e + 1e-30);
      if (nr > bv) { bv = nr; best = lag; }
    }
    if (best >= 0 && bv >= minCorr) lags.push((best / sr) * 1000);
  }
  return summarize(lags, Math.max(3, Math.ceil(clickTimesSec.length / 2)));
}

/**
 * 탭(또는 박에 맞춰 친 소리)의 측정 온셋 시각과 클릭 시각의 차 → 중앙값(루프백 실패 시 대체 방법, 1차 API).
 * maxStdMs: 기본 15ms(11_plan 1.8). 2차 재작업부터 화면은 evaluateTapCalibration(일관성 검사·예상 오차)을 쓴다.
 */
export function measureLatencyTap(tapTimesSec: number[], clickTimesSec: number[], maxStdMs = 15): LatencyResult {
  const lags: number[] = [];
  for (const tap of tapTimesSec) {
    let best = Infinity;
    for (const c of clickTimesSec) if (tap - c >= -0.05 && Math.abs(tap - c) < Math.abs(best)) best = tap - c;
    if (Number.isFinite(best)) lags.push(best * 1000);
  }
  return summarize(lags, Math.max(3, Math.ceil(clickTimesSec.length / 2)), maxStdMs);
}

// ---------- 탭 보정 일관성 검사(2차 재작업, QA 2차 신4) ----------
export interface TapCalibrationOptions {
  /** 확정에 필요한 최소 탭 수(이상치 제외 후) */
  minTaps?: number;
  /** 예상 오차(보정값 95% 신뢰 반폭, ms) 상한. 이 안이어야 확정 */
  maxExpectedErrorMs?: number;
  /** 최근 몇 탭으로 판단할지(앞쪽 서툰 탭은 버림 — 리듬 게임처럼 계속 누르면 됨) */
  windowTaps?: number;
  /** 이만큼 눌러도 확정 못 하면 '다시'(retry) */
  maxTotalTaps?: number;
  /** 이상치: |탭 오프셋 − 중앙값| > max(outlierMinMs, 3.5 × 1.4826 × MAD) */
  outlierMinMs?: number;
  /** 창 안 이상치 비율 상한 */
  maxOutlierShare?: number;
  /** 허용 지연 범위(ms, 11_plan 1.8) */
  minLatencyMs?: number;
  maxLatencyMs?: number;
}
export const TAP_CALIBRATION_DEFAULTS: Required<TapCalibrationOptions> = {
  minTaps: 8, maxExpectedErrorMs: 15, windowTaps: 20, maxTotalTaps: 32,
  outlierMinMs: 50, maxOutlierShare: 0.25, minLatencyMs: 0, maxLatencyMs: 400,
};

export interface TapCalibrationResult {
  /** ok = 확정(저장 가능) / more = 계속 누르기 / retry = 처음부터 다시 */
  status: 'ok' | 'more' | 'retry';
  ok: boolean;
  /** 보정 지연 추정값(ms) = 창 안 이상치 제외 평균. status와 무관하게 현재 추정값 */
  latencyMs: number;
  /** 예상 오차(ms): 보정값의 95% 신뢰 반폭 = t(0.975, n−1)·표준편차/√n. 탭 흔들림에 의한 통계 오차만 포함 */
  expectedErrorMs: number;
  /** 창 안 탭 오프셋 표준편차(ms, 이상치 제외) */
  spreadMs: number;
  /** 지금까지 받은 유효 탭 수(클릭 하나에 한 탭) */
  nTaps: number;
  /** 판단에 쓴 탭 수(창 안, 이상치 제외) */
  nUsed: number;
  /** 창 안 이상치 수 */
  outliers: number;
  /** 마지막 두 탭 오프셋 차(ms, 참고: 리듬 게임식 표시) */
  lastTwoDiffMs: number;
  /** 탭별 오프셋(ms, 전체) */
  perTapMs: number[];
  /** 화면 안내 문구(한국어) */
  reason?: string;
}

/** Student t 상위 분위수 근사(Cornish-Fisher) */
function tq(z: number, df: number): number {
  const d = Math.max(1, df);
  return z + (z ** 3 + z) / (4 * d) + (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * d * d) + (3 * z ** 7 + 19 * z ** 5 + 17 * z ** 3 - 15 * z) / (384 * d ** 3);
}

/**
 * 탭 보정 일관성 검사. 화면은 탭마다(또는 클릭마다) 지금까지의 탭·클릭 시각 전체를 넣어 부르고,
 * status가 'ok'가 될 때까지 클릭을 계속 낸다(최대 maxTotalTaps). 'retry'면 처음부터 다시.
 * 탭 → 클릭 배정: 탭보다 100ms 뒤까지의 클릭 중 가장 늦은 클릭(오프셋 −100ms ~ 클릭 간격−100ms). 한 클릭에 첫 탭만.
 * 확정 조건: 창(최근 windowTaps) 안 이상치 제외 n ≥ minTaps, 예상 오차 ≤ maxExpectedErrorMs, 이상치 비율 ≤ maxOutlierShare,
 * 평균이 minLatencyMs~maxLatencyMs 안.
 */
export function evaluateTapCalibration(tapTimesSec: number[], clickTimesSec: number[], opts: TapCalibrationOptions = {}): TapCalibrationResult {
  const o = { ...TAP_CALIBRATION_DEFAULTS, ...opts };
  const cs = [...clickTimesSec].sort((a, b) => a - b);
  const used = new Set<number>();
  const lags: number[] = [];
  for (const tap of [...tapTimesSec].sort((a, b) => a - b)) {
    let ci = -1;
    for (let i = 0; i < cs.length; i++) if (cs[i] <= tap + 0.1) ci = i; else break;
    if (ci < 0 || used.has(ci)) continue;
    used.add(ci);
    lags.push((tap - cs[ci]) * 1000);
  }
  const nTaps = lags.length;
  const win = lags.slice(-o.windowTaps);
  const base = { nTaps, perTapMs: lags, lastTwoDiffMs: nTaps >= 2 ? Math.abs(lags[nTaps - 1] - lags[nTaps - 2]) : NaN };
  if (win.length === 0) return { ...base, status: 'more', ok: false, latencyMs: NaN, expectedErrorMs: Infinity, spreadMs: NaN, nUsed: 0, outliers: 0, reason: '클릭 소리에 맞춰 누르세요' };
  const m0 = median(win);
  const mad = median(win.map((v) => Math.abs(v - m0)));
  const lim = Math.max(o.outlierMinMs, 3.5 * 1.4826 * mad);
  const inl = win.filter((v) => Math.abs(v - m0) <= lim);
  const n = inl.length;
  const mean = inl.reduce((a, b) => a + b, 0) / n;
  const sd = n > 1 ? Math.sqrt(inl.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : NaN;
  const err = n > 1 ? tq(1.96, n - 1) * sd / Math.sqrt(n) : Infinity;
  const outliers = win.length - n;
  const r = { ...base, latencyMs: mean, expectedErrorMs: err, spreadMs: sd, nUsed: n, outliers };
  const exhausted = nTaps >= o.maxTotalTaps;
  if (n >= o.minTaps && (mean < o.minLatencyMs || mean > o.maxLatencyMs)) {
    return { ...r, status: 'retry', ok: false, reason: '클릭과 누른 시각 차이가 정상 범위(0~400ms) 밖입니다. 클릭 소리를 듣고 다시 누르세요' };
  }
  if (n >= o.minTaps && err <= o.maxExpectedErrorMs && outliers / win.length <= o.maxOutlierShare) {
    return { ...r, status: 'ok', ok: true };
  }
  if (exhausted) {
    return { ...r, status: 'retry', ok: false, reason: outliers / win.length > o.maxOutlierShare ? '박자에서 벗어난 탭이 많습니다. 처음부터 다시 누르세요' : `누르는 간격이 고르지 않습니다(예상 오차 ±${Math.round(err)}ms). 처음부터 다시 누르세요` };
  }
  return { ...r, status: 'more', ok: false, reason: n < o.minTaps ? `계속 누르세요(${n}/${o.minTaps})` : `조금 더 고르게 계속 누르세요(예상 오차 ±${Math.round(err)}ms)` };
}

// ---------- 조립 ----------
export function buildCalibration(o: {
  sampleRate: number; tuning: Tuning; a4?: number; noise: NoiseFloor; strings: StringCalibration[];
  latency: { latencyMs: number; method: 'loopback' | 'tap' | 'none' };
}): EvalCalibration {
  if (o.strings.length !== 4) throw new Error('strings는 4줄(4번 G → 1번 A)이어야 함');
  return {
    sampleRate: o.sampleRate, tuning: o.tuning, a4: o.a4 ?? 440,
    noiseFloorDb: o.noise.noiseFloorDb, noiseFftSize: o.noise.noiseFftSize, noiseRmsDb: o.noise.noiseRmsDb,
    strings: o.strings.map((s) => ({ f0: s.f0, levelDb: s.levelDb, harmonicRatios: [...s.harmonicRatios] })),
    latencyMs: o.latency.latencyMs, latencyMethod: o.latency.method,
  };
}

/** 보정 기록이 없을 때의 기본값('보정 전'): 명목 f0, 일반적인 배음 감쇠(1/h), 잡음 −90dB, 지연 0 */
export function defaultCalibration(sampleRate: number, tuning: Tuning, a4 = 440): EvalCalibration {
  const noise = new Float32Array(NOISE_FFT / 2 + 1).fill(-120);
  return {
    sampleRate, tuning, a4, noiseFloorDb: noise, noiseFftSize: NOISE_FFT, noiseRmsDb: -90,
    strings: nominalOpenHz(tuning, a4).map((f0) => ({ f0, levelDb: -20, harmonicRatios: [1, 0.5, 0.33, 0.25, 0.2, 0.17] })),
    latencyMs: 0, latencyMethod: 'none', isDefault: true,
  };
}
