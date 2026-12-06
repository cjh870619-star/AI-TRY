/**
 * P4-1 우쿨렐레 줄 음원 합성(나일론 줄 Karplus-Strong) — 순수 함수.
 *
 * 왜 OfflineAudioContext 노드 그래프가 아니라 순수 함수인가:
 *  Web Audio의 되먹임 루프(DelayNode 순환)는 최소 지연이 1 렌더 퀀텀(128샘플)이라
 *  A4(48 kHz에서 주기 109샘플) 같은 높은 음의 KS 루프를 만들 수 없다. 그래서 같은 합성 코드를
 *  Node(테스트)와 브라우저(사전 렌더) 양쪽에서 그대로 돌리고, 브라우저에서는 결과를 AudioBuffer에 복사한다.
 *  (player.ts의 createNoteBank가 이 함수로 만든 PCM을 ctx.createBuffer로 담는다.)
 *
 * 음정 정확도: 루프 전체 위상 지연(정수 지연 N + 손실 필터 1샘플 + 미세 조율 전대역 통과)이
 * f0에서 정확히 P = fs/f0가 되도록 전대역 통과 계수를 이분법으로 푼다 → f0 오차 ≈ 0.
 */
import { biquad, type BiquadCoefs } from '../dsp/biquad.ts';

/** 버퍼 길이(초). 11_plan 2.6: 약 1.5초 */
export const NOTE_DURATION_S = 1.5;
/** 끝부분 페이드(초) — 버퍼가 끝날 때 딸깍 소리 방지 */
const FADE_S = 0.15;

export interface PluckOptions {
  /** 0~1 세기. 작을수록 작고(진폭) 어둡다(들뜸 고역 감소). 기본 1 */
  velocity?: number;
  /** 길이(초). 기본 NOTE_DURATION_S */
  duration?: number;
  /** 나일론 밝기 0~1(루프 손실 필터 모양). 기본 0.35 */
  brightness?: number;
  /** 기준 A4(Hz). 기본 440 */
  a4?: number;
  /** 잡음 시드(기본: midi 기반 고정값) */
  seed?: number;
}

export function midiToHz(midi: number, a4 = 440): number {
  return a4 * 2 ** ((midi - 69) / 12);
}

/** 줄 이름(4번→1번)과 개방현 MIDI */
export const STRINGS = [
  { name: 'G', midi: 67 },
  { name: 'C', midi: 60 },
  { name: 'E', midi: 64 },
  { name: 'A', midi: 69 },
] as const;
export const LOW_G_MIDI = 55;
export const MAX_FRET = 12;

export interface NoteEntry { string: string; fret: number; midi: number }

/** 사전 렌더 대상: 4줄×0~12프렛 + 로우G 0~12프렛. 버퍼는 MIDI 번호로 공유(같은 음 = 같은 버퍼) */
export function noteTable(): { entries: NoteEntry[]; uniqueMidi: number[] } {
  const entries: NoteEntry[] = [];
  for (const s of STRINGS) for (let f = 0; f <= MAX_FRET; f++) entries.push({ string: s.name, fret: f, midi: s.midi + f });
  for (let f = 0; f <= MAX_FRET; f++) entries.push({ string: 'lowG', fret: f, midi: LOW_G_MIDI + f });
  const uniqueMidi = [...new Set(entries.map((e) => e.midi))].sort((a, b) => a - b);
  return { entries, uniqueMidi };
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 1차 전대역 통과 H(z) = (a + z⁻¹)/(1 + a z⁻¹)의 w에서 위상 지연(샘플) */
function allpassPhaseDelay(a: number, w: number): number {
  const nr = a + Math.cos(w), ni = -Math.sin(w);
  const dr = 1 + a * Math.cos(w), di = -a * Math.sin(w);
  return -(Math.atan2(ni, nr) - Math.atan2(di, dr)) / w;
}

function solveAllpass(d: number, w: number): number {
  let lo = -0.999, hi = 0.999; // a가 커질수록 지연 감소
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (allpassPhaseDelay(mid, w) > d) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

function runBiquad(x: Float64Array, f: BiquadCoefs): void {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = f.b0 * x[i] + f.b1 * x1 + f.b2 * x2 - f.a1 * y1 - f.a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; x[i] = v;
  }
}

/** 음 높이별 잔향 길이(T60, 초): 낮은 음일수록 길게(나일론 줄은 짧은 편) */
function t60For(f0: number): number {
  return Math.min(2.2, Math.max(0.9, 2.4 - 0.0018 * f0));
}

/**
 * 한 줄 튕김 PCM(모노, Float32, |x| ≤ 0.5). 결정적: 같은 입력이면 같은 출력.
 * @param midi MIDI 음 번호(정수 아니어도 됨)
 */
export function renderPluck(midi: number, sampleRate: number, o: PluckOptions = {}): Float32Array {
  const sr = sampleRate;
  const vel = Math.min(1, Math.max(0.05, o.velocity ?? 1));
  const f0 = midiToHz(midi, o.a4 ?? 440);
  const n = Math.round((o.duration ?? NOTE_DURATION_S) * sr);
  const P = sr / f0;
  const w0 = (2 * Math.PI * f0) / sr;

  // 손실 필터: g·(a + (1−2a)z⁻¹ + a z⁻²) — 대칭(선형 위상)이라 모든 주파수에서 지연 정확히 1샘플
  const br = Math.min(1, Math.max(0, o.brightness ?? 0.35));
  const a = 0.25 * (1 - br); // br=0 → 0.25(가장 어두움), br=1 → 0(손실 없음)
  const lossMag = Math.abs(1 - 2 * a + 2 * a * Math.cos(w0));
  const g = 10 ** (-3 / (f0 * t60For(f0))) / lossMag;

  const rem = P - 1; // 손실 필터 지연 1 제외
  const N = Math.floor(rem - 0.5);
  if (N < 2) throw new Error('f0 too high for KS model');
  const aT = solveAllpass(rem - N, w0);

  // 들뜸: 잡음 → 픽 위치 빗살 → 세기 따라 평활(약할수록 어두움) → 평균 제거
  const rng = mulberry32(o.seed ?? 0x9e3779b1 ^ Math.round(midi * 100));
  const exc = new Float64Array(N);
  for (let i = 0; i < N; i++) exc[i] = rng() * 2 - 1;
  const lag = Math.max(1, Math.round(0.18 * N));
  const combed = new Float64Array(N);
  for (let i = 0; i < N; i++) combed[i] = exc[i] - (i >= lag ? exc[i - lag] : 0);
  const smooth = 0.35 + 0.55 * (1 - vel); // 0.35(세게) ~ 0.9(약하게)
  let lp = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < N; i++) { lp = smooth * lp + (1 - smooth) * combed[i]; combed[i] = lp; }
  }
  let mean = 0;
  for (let i = 0; i < N; i++) mean += combed[i];
  mean /= N;
  for (let i = 0; i < N; i++) combed[i] -= mean;

  const y = new Float64Array(n);
  let t1x = 0, t1y = 0; // 미세 조율 전대역 통과 상태
  let l1 = 0, l2 = 0; // 손실 필터 상태
  for (let i = 0; i < n; i++) {
    const delayed = i >= N ? y[i - N] : 0;
    const t = aT * delayed + t1x - aT * t1y;
    t1x = delayed; t1y = t;
    const l = g * (a * t + (1 - 2 * a) * l1 + a * l2);
    l2 = l1; l1 = t;
    y[i] = l + (i < N ? combed[i] : 0);
  }
  // 몸통·마이크 근사: 저역 차단 70 Hz, 고역 3.8 kHz 2극(나일론 특유의 둥근 소리), 400 Hz 약간 강조
  runBiquad(y, biquad('highpass', 70, Math.SQRT1_2, sr));
  runBiquad(y, biquad('peaking', 400, 1.0, sr, 2));
  runBiquad(y, biquad('lowpass', Math.min(3800, sr * 0.45), Math.SQRT1_2, sr));

  // 정규화: 최대 진폭 0.5 × 세기
  let pk = 0;
  for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(y[i]));
  const gain = (0.5 * vel) / (pk || 1);
  const out = new Float32Array(n);
  const fadeN = Math.min(n, Math.round(FADE_S * sr));
  for (let i = 0; i < n; i++) {
    let v = y[i] * gain;
    const k = i - (n - fadeN);
    if (k >= 0) v *= 0.5 + 0.5 * Math.cos((Math.PI * k) / (fadeN - 1)); // k=fadeN−1에서 0
    out[i] = v;
  }
  out[n - 1] = 0;
  return out;
}

/** 클릭음(카운트인·메트로놈). 강박은 높게. 30ms */
export function renderClick(sampleRate: number, accent: boolean): Float32Array {
  const n = Math.round(0.03 * sampleRate);
  const f = accent ? 1600 : 1000;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    const env = Math.exp(-t / 0.006) * (i < 24 ? i / 24 : 1);
    out[i] = (accent ? 0.6 : 0.45) * env * Math.sin(2 * Math.PI * f * t);
  }
  out[n - 1] = 0;
  return out;
}
