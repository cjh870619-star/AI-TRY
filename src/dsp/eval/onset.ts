// P3-2 온셋 검출(11_plan 3.4): 로그 스펙트럼 플럭스(80 Hz~4 kHz), 중앙값 적응 임계값, 최소 간격 60ms,
// 그리고 시간 영역 포락으로 온셋 시각을 1ms 단위로 다시 맞춤. 128샘플 등 임의 길이 블록 스트리밍.
import { fft } from '../fft.ts';
import { hann, median } from './spectrum.ts';
import { BiquadCascade, biquad } from '../biquad.ts';

export interface OnsetOptions {
  sampleRate: number;
  /** STFT 창(기본 1024), 홉(기본 256 ≈ 5.3ms @48k) */
  win?: number;
  hop?: number;
  fMin?: number;
  fMax?: number;
  minIntervalMs?: number;
  /** 임계값 = 중앙값 × k + delta */
  k?: number;
  delta?: number;
  /** 보정 잡음 PSD(dB, 창 에너지 정규화)·그 FFT 크기. 없으면 적응 추정 */
  noiseFloorDb?: Float32Array;
  noiseFftSize?: number;
  /** 최근 채택 온셋 8개 세기 중앙값 × rel 미만이면 버림(울림 중 맥놀이 등 가짜 온셋 억제). 0 = 끔 */
  rel?: number;
  /**
   * 메트로놈 클릭 처리: 프레임 끝 샘플마다 'learn'(카운트인 클릭: 클릭 스펙트럼 최대값 학습) /
   * 'mask'(연주 중 클릭: 학습한 클릭 전력의 2배를 빼고 플럭스 계산) / null
   */
  maskFn?: (frameEndSample: number) => 'learn' | 'mask' | null;
  /** 직전 온셋 후 strumMs 안의 새 온셋은 직전 세기 × strumRel 이상일 때만(같은 스트로크의 뒤 줄 억제). 0 = 끔 */
  strumMs?: number;
  strumRel?: number;
  /** 시각 재조정 포락에 1차 차분(고역 강조)을 쓸지(기본 true: 울리는 줄 속 새 튕김의 순간 잡음 성분을 강조) */
  preEmphasis?: boolean;
}

export interface Onset {
  /** 다시 맞춘 온셋(스트림 시작 기준 샘플 번호) */
  sample: number;
  /** 플럭스 봉우리 프레임 끝 샘플(거친 위치) */
  coarseSample: number;
  /** 플럭스 봉우리 값 */
  strength: number;
  /** 다시 맞춘 지점의 5ms 에너지 상승(dB) */
  riseDb: number;
}

export interface OnsetDetector {
  push(block: Float32Array): Onset[];
  /** 지금까지 받은 샘플 수 */
  readonly samples: number;
  /** 최근 플럭스 중앙값(클릭 학습 등) */
  readonly fluxMedian: number;
  /** 클릭 스펙트럼을 학습했는가 */
  readonly clickLearned: boolean;
  reset(): void;
}

const RING = 1 << 16; // 원 신호 보관(1.36초 @48k)

export function createOnsetDetector(o: OnsetOptions): OnsetDetector {
  const sr = o.sampleRate;
  const win = o.win ?? 1024, hop = o.hop ?? 256;
  const kLo = Math.max(1, Math.floor(((o.fMin ?? 80) * win) / sr));
  const kHi = Math.min(win / 2, Math.ceil(((o.fMax ?? 4000) * win) / sr));
  const nb = kHi - kLo + 1;
  const minGap = Math.round(((o.minIntervalMs ?? 60) / 1000) * sr);
  const kMul = o.k ?? 1.5, delta = o.delta ?? 0.04;
  const w = hann(win);
  let we = 0;
  for (let i = 0; i < win; i++) we += w[i] * w[i];

  // 잡음 바닥(bin 전력). 보정값이 있으면 환산, 없으면 적응 추정
  const noiseP = new Float64Array(nb);
  let noiseInit = false;
  if (o.noiseFloorDb && o.noiseFftSize) {
    for (let j = 0; j < nb; j++) {
      const f = ((kLo + j) * sr) / win;
      const kn = Math.min(o.noiseFloorDb.length - 1, Math.round((f * o.noiseFftSize) / sr));
      noiseP[j] = Math.pow(10, o.noiseFloorDb[kn] / 10) * we;
    }
    noiseInit = true;
  }

  const ring = new Float32Array(RING); // HPF 80Hz 거친 신호
  const pre = new BiquadCascade([biquad('highpass', 70, Math.SQRT1_2, sr)]);
  let n = 0; // 받은 샘플 수
  let nextFrameEnd = win;
  const re = new Float64Array(win), im = new Float64Array(win);
  let prevY = new Float64Array(nb), prevYs = new Float64Array(nb), havePrev = false;
  const fluxHist: number[] = []; // 최근 플럭스(임계값용)
  const HIST = Math.round((0.5 * sr) / hop);
  // 봉우리 판정용 최근 3프레임
  let f2 = 0, f1 = 0, e1 = 0; // flux[t-2], flux[t-1], frame end of t-1
  let lastOnset = -Infinity;
  let thr1 = Infinity;
  let fluxMed = 0;
  let peakP = 0;
  const relK = o.rel ?? 0.35;
  const strumGap = Math.round(((o.strumMs ?? 130) / 1000) * sr);
  const strumRel = o.strumRel ?? 0.7;
  let lastStrength = 0;
  const preEmph = o.preEmphasis ?? true;
  const acc: number[] = [];
  const clickP = new Float64Array(nb);
  let clickLearned = false;
  const peakDecay = Math.pow(10, -(20 * hop) / sr / 10); // 초당 −20dB

  function frame(end: number): number {
    for (let i = 0; i < win; i++) { re[i] = ring[(end - win + i) & (RING - 1)] * w[i]; im[i] = 0; }
    fft(re, im);
    const Y = new Float64Array(nb);
    const Ys = new Float64Array(nb); // 클릭 전력을 뺀 판
    const mode = o.maskFn ? o.maskFn(end) : null;
    const useSub = mode === 'mask' && clickLearned;
    if (!noiseInit) {
      for (let j = 0; j < nb; j++) { const k = kLo + j; noiseP[j] = re[k] * re[k] + im[k] * im[k] + 1e-20; }
      noiseInit = true;
    }
    let flux = 0;
    // 동적 범위 바닥: 최근 최대 bin 전력의 −50dB(무음 bin의 미세 변화가 플럭스로 잡히지 않게)
    let fmax = 0;
    for (let j = 0; j < nb; j++) { const k = kLo + j; const p = re[k] * re[k] + im[k] * im[k]; if (p > fmax) fmax = p; }
    peakP = Math.max(fmax, peakP * peakDecay);
    const rangeFloor = peakP * 1e-5;
    for (let j = 0; j < nb; j++) {
      const k = kLo + j;
      const p = re[k] * re[k] + im[k] * im[k];
      if (mode === 'learn') { if (p > clickP[j]) clickP[j] = p; clickLearned = true; }
      if (!o.noiseFloorDb) {
        // 적응 잡음: 잡음 같은 프레임(현재 추정의 3배 미만)은 평균으로 따라가고, 그 밖은 천천히(약 +1.5dB/초) 올린다
        noiseP[j] = p < 3 * noiseP[j] ? 0.95 * noiseP[j] + 0.05 * p : noiseP[j] * 1.0018;
      }
      const fl = Math.max(4 * noiseP[j], rangeFloor) + 1e-20;
      Y[j] = Math.log10(p + fl);
      Ys[j] = clickLearned ? Math.log10(Math.max(0, p - 2 * clickP[j]) + fl) : Y[j];
      // 클릭 구간 프레임은 '클릭을 뺀 판'끼리, 그 밖은 원래 판끼리 비교(구간 경계에서 가짜 상승이 안 생기게)
      if (havePrev) { const d = useSub ? Ys[j] - prevYs[j] : Y[j] - prevY[j]; if (d > 0) flux += d; }
    }
    prevY = Y;
    prevYs = Ys;
    const had = havePrev;
    havePrev = true;
    return had ? flux / nb : 0;
  }

  /**
   * 거친 위치(플럭스 봉우리 프레임 끝; 실측상 실제 온셋보다 1~13ms 뒤) 앞 16ms 안에서 온셋 시각을 다시 맞춘다.
   * 5ms 이동 창(1ms 간격) 로그 에너지에서 가장 큰 상승(5ms 전 대비)을 찾고,
   * 그보다 앞서 같은 스트로크의 첫 줄로 볼 만한 상승(최대 상승의 절반 이상, 2dB 이상)이 있으면 그쪽을 택한다.
   */
  function refine(coarseEnd: number): { at: number; rise: number } {
    const step = Math.max(16, Math.round(0.001 * sr));
    const wl = Math.round(0.005 * sr);
    const from = Math.max(n - RING + wl, coarseEnd - Math.round(0.016 * sr) - 2 * wl);
    const to = n; // 봉우리 확인 시점(coarseEnd + hop)까지
    const nB = Math.floor((to - from - wl) / step);
    if (nB < 8) return { at: coarseEnd - Math.round(0.008 * sr), rise: 0 };
    const e = new Float64Array(nB);
    for (let b = 0; b < nB; b++) {
      let s = 0;
      const o0 = from + b * step;
      if (preEmph) for (let i = 0; i < wl; i++) { const v = ring[(o0 + i) & (RING - 1)] - ring[(o0 + i - 1) & (RING - 1)]; s += v * v; }
      else for (let i = 0; i < wl; i++) { const v = ring[(o0 + i) & (RING - 1)]; s += v * v; }
      e[b] = s / wl;
    }
    let emax = 0;
    for (let b = 0; b < nB; b++) emax = Math.max(emax, e[b]);
    for (let b = 0; b < nB; b++) e[b] = 10 * Math.log10(e[b] + emax * 1e-6 + 1e-24);
    const L = Math.round(wl / step); // 5블록 = 창 길이만큼 앞과 비교
    const rise = (b: number) => e[b] - e[b - L];
    let bestB = L, bestD = -Infinity;
    for (let b = L; b < nB; b++) { const d = rise(b); if (d > bestD) { bestD = d; bestB = b; } }
    let first = bestB;
    for (let b = L; b < bestB; b++) if (rise(b) >= Math.max(2, 0.5 * bestD)) { first = b; break; }
    // 창 [o0, o0+wl)의 에너지가 오르기 시작한 지점 ≈ 창 끝이 온셋을 막 지난 위치 → 상승 구간의 시작 블록 찾기
    let st = first;
    while (st > L && rise(st - 1) > 0.25 * rise(first)) st--;
    return { at: from + st * step + wl, rise: bestD };
  }

  return {
    get samples() { return n; },
    get fluxMedian() { return fluxMed; },
    get clickLearned() { return clickLearned; },
    reset() {
      n = 0; nextFrameEnd = win; havePrev = false; fluxHist.length = 0; f2 = f1 = e1 = 0; lastOnset = -Infinity; pre.reset();
      ring.fill(0); thr1 = Infinity; acc.length = 0; peakP = 0; if (!o.noiseFloorDb) noiseInit = false;
    },
    push(block: Float32Array): Onset[] {
      const out: Onset[] = [];
      for (let i = 0; i < block.length; i++) {
        ring[n & (RING - 1)] = pre.process(block[i]);
        n++;
        if (n === nextFrameEnd) {
          nextFrameEnd += hop;
          const f0 = frame(n);
          // 직전 프레임(t-1)이 봉우리인가: f1 > f2, f1 >= f0, f1 > 임계값(t-1 시점 기준)
          if (f1 > f2 && f1 >= f0 && f1 > thr1 && e1 - lastOnset >= minGap) {
            const r = refine(e1);
            const relOk = relK <= 0 || acc.length < 3 || f1 >= relK * median(acc);
            const strumOk = strumGap <= 0 || r.at - lastOnset >= strumGap || f1 >= strumRel * lastStrength;
            if (relOk && strumOk && r.at - lastOnset >= minGap) {
              lastStrength = f1;
              acc.push(f1);
              if (acc.length > 8) acc.shift();
              out.push({ sample: Math.round(r.at), coarseSample: e1, strength: f1, riseDb: r.rise });
              lastOnset = r.at;
            }
          }
          fluxHist.push(f0);
          if (fluxHist.length > HIST) fluxHist.shift();
          fluxMed = median(fluxHist);
          thr1 = fluxMed * kMul + delta;
          f2 = f1; f1 = f0; e1 = n;
        }
      }
      return out;
    },
  };
}

/** 오프라인 편의 함수: 버퍼 전체를 블록으로 넣어 온셋 목록 */
export function detectOnsets(x: Float32Array, o: OnsetOptions, block = 128): Onset[] {
  const d = createOnsetDetector(o);
  const out: Onset[] = [];
  for (let i = 0; i < x.length; i += block) out.push(...d.push(x.subarray(i, Math.min(x.length, i + block))));
  return out;
}
