// 한 번 치기 코드 확인(코드 탭, 개발팀 G U3): PCM 블록(임의 길이) → 스트럼 온셋 → 그 스트럼 하나를 평가.
// 연습 세션(session.ts)과 같은 엔진을 같은 방식으로 쓴다:
//   createOnsetDetector(보정 잡음 바닥; 보정 없으면 적응 추정) → 온셋 후 30ms부터 windowS(0.5초)를 링 버퍼에서 잘라
//   관측 크로마(observedChroma와 같은 단계, 창만 김) → createChordMatcher.decide(s_exp·s_alt) → decideScores
//   → analyzeStrings(stringGroups 유니즌 = 판정 불가). 판정은 순수 함수 decideCheck(원자료, 파라미터)로 한다(벤치와 같은 코드).
// 기존 엔진의 판정·임계값은 바꾸지 않는다. 이 모듈에서만 쓰는 규칙(CHORDCHECK_PARAMS, 학습 시드 0~4로만 정함 — chordcheck.bench.ts --fit):
//   ① 줄 하나 뮤트 재확인(기본 꺼짐: 학습 시드에서 혼동 코드 수용이 늘어 채택 안 함)
//   ② 불일치 안전 여유: '다른 코드'라고 말하려면 s_alt − s_exp ≥ mismatchMargin(아니면 '불확실, 다시 치기').
//      정상으로 잡은 코드를 '틀림'이라고 해서 손 모양을 잘못 고치게 하는 것이 가장 나쁜 실패이므로.
//   ③ 네 줄 확인 구제(rescue): 점수가 애매(불확실)해도 울려야 할 줄마다 기대한 음이 들리면 맞음.
//   ④ 줄 판정 문턱(strings.tauDb·tauMediumDb): 정상 코드의 줄을 '안 울림'으로 잘못 표시하지 않도록 이 화면 전용 값.
//   ⑤ 겹침 줄 이득 0 → 구분 불가(overlapZeroDb).  ⑥ 스트럼 문턱(minRiseDb), 시작 0.25초 무시(warmupS).
//   ⑦ 소리 커짐 확인(minGainDb, 재작업 1): 끊김·감쇠·맥놀이로 생긴 온셋(유령 결과) 제거.
//   재작업 2: ⑦' 고역 커짐으로 울리는 중 다시 치기 받기, 분석 중 새 스트럼이면 새 스트럼 판정(hold 0.15초),
//   ⑧ 비슷한 코드 이름, ⑨ 튜닝 의심, ⑩ 약한 '안 울림'은 신뢰도 low. listening('idle'|'strum') 신호.
import { createOnsetDetector, type OnsetDetector } from './onset.ts';
import { createChordMatcher, decideScores, alternativesFor, dictionaryCandidates, cosine, DEFAULT_CHORD_PARAMS, type ChordCandidate, type ChordMatcher, type ChordParams } from './chordmatch.ts';
import { observedChroma, chromaFromPower, effectiveA4, templateChroma, DEFAULT_CHROMA, type Observed } from './chroma.ts';
import { segmentSpectrum, subtractNoise, bandSum } from './spectrum.ts';
import { analyzeStrings, DEFAULT_STRING_PARAMS, type StringParams } from './strings.ts';
import { ANALYSIS_START_S, ANALYSIS_LEN_S, defaultCalibration } from './calibration.ts';
import { bestShape } from '../../music/shapes.ts';
import { normalizeChordName, parseChord } from '../../music/chordname.ts';
import type { ChordVerdict, Confidence, EvalCalibration, Tuning } from './types.ts';

export type CheckStringState = 'rang' | 'muted' | 'unknown';
/**
 * other-chord: 다른 코드 같음(likely 참고) / string-muted: 코드는 맞고 줄 일부가 안 울림 /
 * unclear: 점수가 애매(다시 치기) / too-short: 분석 창이 모자람(다시 치기)
 */
export type CheckReason = 'other-chord' | 'string-muted' | 'unclear' | 'too-short';

export interface ChordCheckParams {
  /** 코드 일치 θ·m(기본 = 연습 화면과 같은 DEFAULT_CHORD_PARAMS) */
  chord: ChordParams;
  strings: StringParams;
  /** ② '다른 코드'로 말하는 데 필요한 s_alt − s_exp 최소값 */
  mismatchMargin: number;
  /** ① 줄 하나 뮤트 재확인 사용(기본 점수가 '불확실'일 때만) */
  mutedRecheck: boolean;
  /**
   * ③ 네 줄 확인 구제: 기본 점수가 '불확실'이고 s_exp ≥ θ일 때, 울려야 할 줄이 모두 '울림'(유니즌 묶음은 약하지 않음)이면 맞음.
   * 근거: 줄은 넷뿐이라 모든 줄에서 기대한 음이 충분히 들리면 다른 음을 내는 줄이 있을 수 없다.
   */
  rescue: boolean;
  /**
   * ⑤ 겹침 줄(옥타브·3배음, 신뢰도 medium)의 상대 레벨이 이 값(dB) 이하면 '구분 불가'.
   * 비음수 최소제곱에서 그 줄 이득이 0(= 대역 에너지를 다른 줄 배음이 모두 설명)이 된 경우로, 줄이 울렸는지 소리로 가릴 수 없다.
   * 학습 시드에서 정상 코드 줄 오표시의 대부분이 이 경우였다. null = 끔
   */
  overlapZeroDb: number | null;
  /**
   * 받아들인 스트럼 온셋 뒤 이 시간(초) 안의 새 온셋은 무시(같은 스트럼의 뒤 줄). 그 뒤 새 온셋이 ⑦을 통과하면
   * 분석 중이던 스트럼을 버리고 새 스트럼을 판정한다(재작업 2, 검수 중1: 빠른 다시 치기).
   */
  holdS: number;
  /**
   * 분석 창 길이(초, 온셋 후 30ms부터). 0.17 = 연습 화면과 같음. 한 번 치기는 다음 박이 없으므로 더 길게 들을 수 있다
   * (늦게 시작한 줄·짧게 죽는 뮤트 줄이 더 잘 드러남). 판정 지연 ≈ 0.035 + windowS초.
   */
  windowS: number;
  /**
   * ⑥ 스트럼 문턱: 온셋 지점 5ms 에너지 상승(dB)이 이보다 작으면 스트럼으로 보지 않음(울림 중 맥놀이·잡음 요동).
   * 학습 시드: 가짜 온셋·잡음만 입력의 결과를 모두 없애는 가장 작은 값(2dB, 실제 스트럼 손실 0.1%).
   */
  minRiseDb: number;
  /**
   * ⑦ 소리 커짐 문턱(재작업 1): 온셋 뒤 5~35ms 평균 전력 ÷ 온셋 앞 110~10ms 평균 전력(dB)이 이보다 작으면 스트럼이 아님.
   * 진짜 스트럼은 소리가 커지고, 손바닥으로 끊기·자연 감쇠·울림 중 맥놀이는 그대로거나 작아진다(유령 결과 방지).
   * 온셋 후 40ms에 판단하므로, 버린 후보 때문에 바로 뒤의 진짜 스트럼을 놓치지 않는다.
   * 학습 시드(0~4): 진짜 스트럼 손실 ≤ 0.5%·울리는 중 다시 치기 손실 ≤ 5%인 가장 큰 값 = 4dB(학습 유령 결과 최대 −0.3dB, 모두 제거).
   */
  minGainDb: number;
  /**
   * ⑦' 소리 커짐이 minGainDb보다 작아도 고역(1차 차분) 전력이 이 값(dB) 이상 커지면 스트럼(울리는 중 같은 코드를 다시 치기:
   * 줄이 아직 크게 울려 전체 전력은 조금만 커지지만, 이미 사라진 높은 배음·줄 잡음이 다시 생김. 맥놀이·감쇠·끊김 꼬리는 고역이
   * 커지지 않음). 학습 시드로 정함. Infinity = 끔
   */
  restrumHfGainDb: number;
  /**
   * ⑧ 비슷한 코드 이름(재작업 2, 검수 하11): s가 최고값 − likelyDelta 안인 후보 중 기본 3화음·7화음(장·단·7·m7·maj7)을
   * 먼저 고른다(같은 급이면 점수 순). 학습 시드로 정함.
   */
  likelyDelta: number;
  /**
   * ⑨ 튜닝 의심(재작업 2, 검수 중4): G줄이 설정 튜닝 옥타브에서 '안 울림'인데 다른 튜닝(로우G↔표준) 옥타브로 보면 울리면
   * 'unknown'으로 두고 tuningSuspect를 채운다.
   */
  tuningCheck: boolean;
  /** ⑨ 다른 튜닝 옥타브 레벨이 설정 옥타브 레벨보다 이만큼(dB) 이상 커야 튜닝 의심(잡음만 있는 대역과 구분). 학습 시드로 정함 */
  tuningMarginDb: number;
  /**
   * ⑩ 약한 '안 울림'(재작업 2, 검수 중2): 판정 대상 줄 중 가장 큰 줄의 대역 SNR(보정 잡음 바닥 대비, dB)이 이 값보다 작으면
   * 그 클립의 '안 울림'은 신뢰도 low로 낮춘다(화면은 고칠 점 대신 '안 울렸을 수 있음'). 소리가 잡음에 가까우면
   * '가장 큰 줄보다 τ 낮음'을 잡음과 가릴 수 없기 때문. null = 끔. 보정이 없으면(잡음 바닥 모름) 적용 안 함.
   */
  weakHeadroomDb: number | null;
  /** 스트림 시작 후 이 시간(초) 안의 온셋은 무시(검출기 잡음 이력이 쌓이기 전 · 마이크 시작 잡음) */
  warmupS: number;
}

/**
 * test/bench/chordcheck.bench.ts --fit(학습 시드 0~4만)로 고른 값. 평가 시드(5~9)는 보고만 했다.
 *  - 분석 창 0.5초(0.17·0.3·0.5·0.8 비교), 겹침 줄 이득 0 → 구분 불가(−80dB),
 *    줄 문턱 τ 32.5 / 겹침 줄 35dB(학습 뮤트 탐지 ≥85% 중 정상 줄 오표시 최소)
 *  - 일치 마진 0.005(θ는 엔진 기본 0.5), 불일치 안전 여유 0.05, 네 줄 확인 구제 켬, 뮤트 재확인 끔
 */
export const CHORDCHECK_PARAMS: ChordCheckParams = {
  chord: { ...DEFAULT_CHORD_PARAMS, margin: 0.005 },
  strings: { ...DEFAULT_STRING_PARAMS, tauDb: 32.5, tauMediumDb: 35 },
  mismatchMargin: 0.05,
  mutedRecheck: false,
  rescue: true,
  overlapZeroDb: -80,
  holdS: 0.15,
  windowS: 0.5,
  minRiseDb: 2,
  minGainDb: 4,
  restrumHfGainDb: 7,
  likelyDelta: 0.01,
  tuningCheck: true,
  tuningMarginDb: 20,
  weakHeadroomDb: 30,
  warmupS: 0.25,
};

export interface ChordCheckOptions {
  sampleRate: number;
  /** 기기 보정. 없거나 sampleRate·튜닝이 다르면 기본 보정(calibrated = false) */
  calibration?: EvalCalibration | null;
  tuning?: Tuning;
  a4?: number;
  /** 기대 코드 이름('Bb', 'cm7' 등 — 정규화) */
  chord: string;
  /** 화면에 보여준 운지(4번 줄 G → 1번 줄 A, −1 = 뮤트). 없으면 사전 첫 운지 */
  frets?: readonly number[];
  params?: Partial<ChordCheckParams>;
  /** 사전 192코드 대신 쓸 혼동 후보(시험용) */
  candidates?: ChordCandidate[];
  /** 검증용: ⑦ 확인을 마친 온셋 후보마다 호출(벤치가 진짜 스트럼·유령 후보의 특징을 모음) */
  onCandidate?: (c: { onsetSample: number; riseDb: number; gainDb: number; hfGainDb: number; accepted: boolean }) => void;
  /** 실제로 쓰일 보정(calibration, 없으면 기본 보정)으로 만든 매처를 공유(템플릿 캐시 재사용). 준 보정을 못 쓰면 무시 */
  matcher?: ChordMatcher;
}

export interface ChordCheckResult {
  verdict: ChordVerdict;
  /** 불일치(또는 불확실)일 때 가장 비슷한 다른 코드 */
  likely?: string;
  /** 줄별(인덱스 0 = G줄 4번): 울림 / 안 울림 / 구분 불가(유니즌·운지상 뮤트·창 부족) */
  strings: CheckStringState[];
  reason?: CheckReason;
  /** 기대 코드·운지 */
  chord: string;
  frets: number[];
  /** 줄 판정 신뢰도(high/medium만 줄 번호를 보여 줄 것, low = 유니즌) */
  stringConfidence: (Confidence | null)[];
  /** 판정에 쓴 기대 코드 유사도(s_exp)와 가장 비슷한 다른 코드 유사도(s_alt) */
  sExp: number;
  sAlt: number;
  /** 줄 하나 뮤트 재확인으로 '맞음'이 된 경우 */
  mutedRecheck: boolean;
  /** 보정값으로 판정했는가(false = 기본 보정, '보정하면 더 정확' 안내) */
  calibrated: boolean;
  /** 스트림 시작 기준 샘플 번호 */
  onsetSample: number;
  emittedSample: number;
  /** 온셋 세기(플럭스)·5ms 에너지 상승(dB) */
  onsetStrength: number;
  onsetRiseDb: number;
  /** 온셋 앞뒤 전력 비(dB, ⑦) */
  onsetGainDb: number;
  /** 실제 악기가 이 튜닝으로 보임(설정과 다름, ⑨). 이때 G줄은 'unknown' */
  tuningSuspect?: Tuning;
  /** 판정 원자료(벤치·검증 기록용) */
  raw: CheckRaw;
}

interface Scores { sExp: number; sAlt: number; bestAlt: string | null }
/** 판정 원자료: 기본 점수, 줄별 상대 레벨·신뢰도, 줄마다 '그 줄을 뺀 운지'로 다시 맞춘 점수 */
export interface CheckRaw {
  short: boolean;
  frets: number[];
  base: Scores;
  relDb: (number | null)[];
  confidence: (Confidence | null)[];
  /** 유니즌 묶음이 두 줄 기대치보다 크게 약함 */
  pairWeak: boolean[];
  recheck: (Scores | null)[];
  /** 혼동 후보 상위 8개(점수 내림차순) */
  alts: { name: string; s: number }[];
  /** ⑨ 다른 튜닝으로 본 G줄 상대 레벨·신뢰도 */
  altG: { tuning: Tuning; relDb: number | null; confidence: Confidence | null } | null;
  /** 줄별 대역 SNR(잡음 차감 전 기대 주파수 대역 ÷ 보정 잡음 바닥, dB). 보정 없으면 null */
  bandSnrDb: (number | null)[];
}

export interface CheckDecision {
  verdict: ChordVerdict;
  likely?: string;
  reason?: CheckReason;
  strings: CheckStringState[];
  sExp: number;
  sAlt: number;
  mutedRecheck: boolean;
  /** ③ 네 줄 확인 구제로 맞음 */
  rescued: boolean;
  /** 줄 판정 신뢰도(⑩ 약한 '안 울림'은 low로 낮춤) */
  confidence: (Confidence | null)[];
  tuningSuspect?: Tuning;
}

/** 줄 상태: analyzeStrings와 같은 규칙(유니즌 = 구분 불가, 겹침 줄은 τ_medium, 문턱 ± marginDb = 구분 불가) */
function stringStates(raw: CheckRaw, sp: StringParams, overlapZeroDb: number | null): CheckStringState[] {
  return raw.frets.map((f, i) => {
    const r = raw.relDb[i], c = raw.confidence[i];
    if (f < 0 || r === null || r === undefined || c === null || c === 'low') return 'unknown';
    if (c === 'medium' && overlapZeroDb !== null && r <= overlapZeroDb) return 'unknown';
    const tau = c === 'medium' ? sp.tauMediumDb : sp.tauDb;
    if (Math.abs(r + tau) < sp.marginDb) return 'unknown';
    return r < -tau ? 'muted' : 'rang';
  });
}

const SIMPLE_QUALITIES = new Set(['', 'm', '7', 'm7', 'maj7']);
/** ⑧ 비슷한 코드 이름: 최고 점수 − delta 안에서 기본 3화음·7화음 먼저 */
export function pickLikely(raw: Pick<CheckRaw, 'alts' | 'base'>, delta: number): string | null {
  if (!raw.alts.length) return raw.base.bestAlt;
  const best = raw.alts[0]!.s;
  const near = raw.alts.filter((a) => a.s >= best - delta - 1e-12);
  const simple = near.find((a) => SIMPLE_QUALITIES.has(parseChord(a.name)?.quality ?? '?'));
  return (simple ?? near[0]!).name;
}

/** 원자료 → 판정(순수 함수: 엔진과 벤치가 같은 코드를 쓴다) */
export function decideCheck(raw: CheckRaw, p: ChordCheckParams = CHORDCHECK_PARAMS): CheckDecision {
  if (raw.short) return { verdict: 'uncertain', reason: 'too-short', strings: raw.frets.map(() => 'unknown'), sExp: 0, sAlt: 0, mutedRecheck: false, rescued: false, confidence: raw.frets.map(() => null) };
  const strings = stringStates(raw, p.strings, p.overlapZeroDb);
  const confidence = [...raw.confidence];
  // ⑨ 튜닝 의심
  let tuningSuspect: Tuning | undefined;
  if (p.tuningCheck && raw.altG && strings[0] === 'muted' && raw.altG.relDb !== null && raw.altG.confidence !== null) {
    const tau = raw.altG.confidence === 'high' ? p.strings.tauDb : p.strings.tauMediumDb;
    if (raw.altG.relDb >= -tau && raw.altG.relDb - (raw.relDb[0] ?? -120) >= p.tuningMarginDb) {
      // 다른 튜닝 옥타브에 에너지가 있음 → 안 울림이라고 말할 수 없음. 그 줄이 따로 갈리면(유니즌 아님) 튜닝 의심도 알림
      strings[0] = 'unknown';
      if (raw.altG.confidence !== 'low') tuningSuspect = raw.altG.tuning;
    }
  }
  // ⑩ 약한 '안 울림' → 신뢰도 low
  if (p.weakHeadroomDb !== null && strings.includes('muted')) {
    const ref = Math.max(...raw.bandSnrDb.map((v, i) => (v !== null && raw.frets[i]! >= 0 ? v : -Infinity)));
    if (Number.isFinite(ref) && ref < p.weakHeadroomDb) strings.forEach((v, i) => { if (v === 'muted') confidence[i] = 'low'; });
  }
  let sc = raw.base;
  let verdict: ChordVerdict = decideScores(sc.sExp, sc.sAlt, p.chord);
  let recheck = false;
  const mutedIdx = strings.map((v, i) => (v === 'muted' && confidence[i] !== 'low' ? i : -1)).filter((i) => i >= 0);
  if (p.mutedRecheck && verdict === 'uncertain' && mutedIdx.length === 1) {
    const r2 = raw.recheck[mutedIdx[0]!];
    if (r2 && decideScores(r2.sExp, r2.sAlt, p.chord) === 'match') { verdict = 'match'; recheck = true; sc = r2; }
  }
  let rescued = false;
  if (p.rescue && verdict === 'uncertain' && sc.sExp >= p.chord.theta && mutedIdx.length === 0) {
    const ok = raw.frets.every((f, i) => f < 0 || strings[i] === 'rang' || (raw.confidence[i] === 'low' && !raw.pairWeak[i]));
    if (ok && strings.some((v) => v === 'rang')) { verdict = 'match'; rescued = true; }
  }
  if (verdict === 'mismatch' && sc.sAlt - sc.sExp < p.mismatchMargin) verdict = 'uncertain';
  const d: CheckDecision = { verdict, strings, sExp: sc.sExp, sAlt: sc.sAlt, mutedRecheck: recheck, rescued, confidence };
  if (tuningSuspect) d.tuningSuspect = tuningSuspect;
  const likely = recheck ? sc.bestAlt : pickLikely(raw, p.likelyDelta);
  if (verdict === 'mismatch') { d.reason = 'other-chord'; if (likely) d.likely = likely; }
  else if (verdict === 'uncertain') { d.reason = 'unclear'; if (likely && sc.sAlt > sc.sExp) d.likely = likely; }
  else if (strings.some((v, i) => v === 'muted' && confidence[i] !== 'low')) d.reason = 'string-muted';
  return d;
}

export interface ChordCheck {
  push(block: Float32Array): ChordCheckResult[];
  /** 기대 코드를 바꾼다(진행 중인 분석은 버림) */
  setTarget(chord: string, frets?: readonly number[]): void;
  /** 대기 중인 분석을 버리고 다음 스트럼부터 */
  reset(): void;
  readonly calibrated: boolean;
  readonly samples: number;
  /** 'strum' = ⑦을 통과한 스트럼을 분석 중(화면 '듣는 중'), 'idle' = 결과를 냈거나 버림 */
  readonly listening: 'idle' | 'strum';
}

const RING = 1 << 17; // 2.7초 @48k

/**
 * 관측 크로마·전력 스펙트럼. windowS ≤ 0.17이면 엔진의 observedChroma 그대로, 더 길면 같은 단계
 * (segmentSpectrum → subtractNoise → chromaFromPower, 크로마 옵션 동일)를 긴 창·큰 FFT로 한다.
 */
function observe(seg: Float32Array, cal: EvalCalibration, windowS: number): { obs: Observed; rawPower: Float64Array | null; winEnergy: number } {
  if (windowS <= ANALYSIS_LEN_S + 1e-9) return { obs: observedChroma(seg, 0, cal, seg.length), rawPower: null, winEnergy: 0 };
  const sr = cal.sampleRate;
  const start = Math.round(ANALYSIS_START_S * sr);
  let fftSize = DEFAULT_CHROMA.fftSize;
  while (fftSize < windowS * sr) fftSize *= 2;
  const len = Math.max(0, Math.min(Math.round(windowS * sr), seg.length - Math.round(0.005 * sr) - start, fftSize));
  const sp = segmentSpectrum(seg, start, Math.max(len, 16), fftSize, sr);
  const power = subtractNoise(sp, cal.noiseFloorDb, cal.noiseFftSize, DEFAULT_CHROMA.noiseFactor);
  return { obs: { chroma: chromaFromPower(power, sp, effectiveA4(cal), DEFAULT_CHROMA), power, like: { fftSize, sampleRate: sr, winLen: sp.winLen }, start, len }, rawPower: sp.power, winEnergy: sp.winEnergy };
}

function targetOf(chord: string, frets?: readonly number[]): ChordCandidate {
  // 근음 소문자 입력('am', 'bb')도 받는다
  const name = normalizeChordName(chord) ?? normalizeChordName(chord.trim().charAt(0).toUpperCase() + chord.trim().slice(1));
  if (!name) throw new Error(`코드 이름을 알 수 없음: ${chord}`);
  const f = frets ? [...frets] : bestShape(name) ? [...bestShape(name)!.frets] : null;
  if (!f || f.length !== 4) throw new Error(`운지 없음: ${chord}`);
  return { name, frets: f };
}

export function createChordCheck(o: ChordCheckOptions): ChordCheck {
  const sr = o.sampleRate;
  const p: ChordCheckParams = { ...CHORDCHECK_PARAMS, ...o.params };
  const tuning = o.tuning ?? o.calibration?.tuning ?? 'standard';
  const usable = !!o.calibration && o.calibration.sampleRate === sr && o.calibration.tuning === tuning;
  const cal: EvalCalibration = usable ? o.calibration! : defaultCalibration(sr, tuning, o.a4 ?? o.calibration?.a4 ?? 440);
  const calibrated = usable && !cal.isDefault;
  let target = targetOf(o.chord, o.frets);
  const matcher: ChordMatcher = ((usable || !o.calibration) && o.matcher) || createChordMatcher({ calibration: cal, params: p.chord, chroma: DEFAULT_CHROMA, candidates: o.candidates });
  // 보정이 없으면(기본 보정의 잡음 바닥 −120dB는 실제 방과 무관) 온셋 검출기는 잡음 바닥을 스스로 추정한다
  const det: OnsetDetector = createOnsetDetector(calibrated ? { sampleRate: sr, noiseFloorDb: cal.noiseFloorDb, noiseFftSize: cal.noiseFftSize } : { sampleRate: sr });
  const allCands = o.candidates ?? dictionaryCandidates(cal.tuning);
  const altCache = new Map<string, ChordCandidate[]>();
  const tcache = new Map<string, Float64Array>();
  const tmpl = (fr: readonly number[], like: Observed['like']) => {
    const k = `${fr.join(',')}|${like.winLen}|${like.fftSize}`;
    let t = tcache.get(k);
    if (!t) { t = templateChroma(fr, cal, like, DEFAULT_CHROMA); tcache.set(k, t); }
    return t;
  };
  const ring = new Float32Array(RING);
  let n = 0;
  let pending: { onsetSample: number; endSample: number; strength: number; riseDb: number; gainDb: number | null } | null = null;
  const preA = Math.round(0.11 * sr), preB = Math.round(0.01 * sr), postA = Math.round(0.005 * sr), postB = Math.round(0.035 * sr);
  /** ring[a, b)의 평균 전력(구간 평균을 뺀 값) */
  const power = (a: number, b: number) => {
    let m = 0;
    for (let k = a; k < b; k++) m += ring[k & (RING - 1)]!;
    m /= Math.max(1, b - a);
    let e = 0;
    for (let k = a; k < b; k++) { const v = ring[k & (RING - 1)]! - m; e += v * v; }
    return e / Math.max(1, b - a);
  };
  /** 고역(1차 차분) 평균 전력 — 다시 튕기는 순간의 줄 잡음·높은 배음 */
  const powerHf = (a: number, b: number) => {
    let e = 0;
    for (let k = a; k < b; k++) { const v = ring[k & (RING - 1)]! - ring[(k - 1) & (RING - 1)]!; e += v * v; }
    return e / Math.max(1, b - a);
  };
  const hfGainAt = (on: number) => 10 * Math.log10((powerHf(on + postA, on + postB) + 1e-20) / (powerHf(Math.max(1, on - preA), Math.max(2, on - preB)) + 1e-20));
  const gainAt = (on: number) => 10 * Math.log10((power(on + postA, on + postB) + 1e-20) / (power(Math.max(0, on - preA), Math.max(1, on - preB)) + 1e-20));
  let holdUntil = Math.round(p.warmupS * sr);
  const winEnd = Math.round((ANALYSIS_START_S + Math.max(p.windowS, ANALYSIS_LEN_S)) * sr) + (p.windowS > ANALYSIS_LEN_S ? Math.round(0.005 * sr) : 0);
  const minLen = Math.round(0.06 * sr);

  function evaluate(onsetSample: number, endSample: number, strength: number, riseDb: number, gainDb: number): ChordCheckResult {
    const exp = target;
    const len = Math.max(0, endSample - onsetSample);
    const seg = new Float32Array(len);
    for (let k = 0; k < len; k++) seg[k] = ring[(onsetSample + k) & (RING - 1)];
    const { obs, rawPower, winEnergy } = observe(seg, cal, p.windowS);
    const frets = [...exp.frets];
    let raw: CheckRaw;
    if (obs.len < minLen) {
      raw = { short: true, frets, base: { sExp: 0, sAlt: 0, bestAlt: null }, relDb: frets.map(() => null), confidence: frets.map(() => null), pairWeak: frets.map(() => false), recheck: frets.map(() => null), alts: [], altG: null, bandSnrDb: frets.map(() => null) };
    } else {
      const r = matcher.decide(obs, exp);
      const s = analyzeStrings(obs, exp.frets, cal, p.strings);
      const confidence = s.confidence.map((c, i) => (frets[i]! < 0 ? null : c));
      const sounding = frets.filter((f) => f >= 0).length;
      const recheck = frets.map((f, i) => {
        if (f < 0 || sounding < 2 || confidence[i] === 'low' || confidence[i] === null) return null;
        const r2 = matcher.decide(obs, { name: exp.name, frets: frets.map((g, j) => (j === i ? -1 : g)) });
        return { sExp: r2.sExp, sAlt: r2.sAlt, bestAlt: r2.bestAlt };
      });
      // ⑧ 혼동 후보 순위(매처와 같은 후보·템플릿·코사인)
      const ak = `${exp.name}|${exp.frets.join(',')}`;
      let altList = altCache.get(ak);
      if (!altList) { altList = alternativesFor(exp, allCands, cal.tuning); altCache.set(ak, altList); }
      const alts = altList.map((a) => ({ name: a.name, s: cosine(obs.chroma, tmpl(a.frets, obs.like)) })).sort((a, b) => b.s - a.s).slice(0, 8);
      // ⑨ 다른 튜닝으로 본 G줄
      let altG: CheckRaw['altG'] = null;
      if (frets[0]! >= 0) {
        const other: Tuning = cal.tuning === 'lowG' ? 'standard' : 'lowG';
        const altCal: EvalCalibration = { ...cal, tuning: other, strings: cal.strings.map((st, i) => (i === 0 ? { ...st, f0: st.f0 * (other === 'standard' ? 2 : 0.5) } : st)) };
        const s2 = analyzeStrings(obs, exp.frets, altCal, p.strings);
        altG = { tuning: other, relDb: s2.relDb[0] ?? null, confidence: s2.confidence[0] ?? null };
      }
      // ⑩ 줄별 대역 SNR(보정 잡음 바닥이 있을 때만)
      let bandSnrDb: (number | null)[] = frets.map(() => null);
      if (calibrated && rawPower) {
        const half = obs.like.fftSize / 2;
        const np = new Float64Array(half + 1);
        for (let k = 0; k <= half; k++) {
          const kn = Math.min(cal.noiseFloorDb.length - 1, Math.round((k * cal.noiseFftSize) / obs.like.fftSize));
          np[k] = Math.pow(10, cal.noiseFloorDb[kn]! / 10) * winEnergy;
        }
        bandSnrDb = frets.map((f, i) => {
          if (f < 0) return null;
          const hz = cal.strings[i]!.f0 * Math.pow(2, f / 12);
          return 10 * Math.log10((bandSum(rawPower, obs.like, hz, p.strings.tolCents) + 1e-30) / (bandSum(np, obs.like, hz, p.strings.tolCents) + 1e-30));
        });
      }
      raw = { short: false, frets, base: { sExp: r.sExp, sAlt: r.sAlt, bestAlt: r.bestAlt }, relDb: s.relDb, confidence, pairWeak: s.pairWeak, recheck, alts, altG, bandSnrDb };
    }
    const d = decideCheck(raw, p);
    const out: ChordCheckResult = {
      verdict: d.verdict, strings: d.strings, chord: exp.name, frets, stringConfidence: d.confidence, sExp: d.sExp, sAlt: d.sAlt,
      mutedRecheck: d.mutedRecheck, calibrated, onsetSample, emittedSample: n, onsetStrength: strength, onsetRiseDb: riseDb, onsetGainDb: gainDb, raw,
    };
    if (d.likely) out.likely = d.likely;
    if (d.reason) out.reason = d.reason;
    if (d.tuningSuspect) out.tuningSuspect = d.tuningSuspect;
    return out;
  }

  /** ⑦ 확인 전 후보(온셋 후 40ms에 소리 커짐 확인) */
  let cand: { onsetSample: number; strength: number; riseDb: number } | null = null;
  const gateDelay = postB + Math.round(0.005 * sr);
  return {
    get calibrated() { return calibrated; },
    get samples() { return n; },
    get listening() { return pending ? 'strum' : 'idle'; },
    setTarget(chord, frets) { target = targetOf(chord, frets); pending = null; cand = null; },
    reset() { pending = null; cand = null; holdUntil = n; },
    push(block) {
      for (let k = 0; k < block.length; k++) ring[(n + k) & (RING - 1)] = block[k]!;
      const ons = det.push(block);
      n += block.length;
      const out: ChordCheckResult[] = [];
      for (const on of ons) {
        if (cand || on.sample < holdUntil || on.riseDb < p.minRiseDb) continue;
        cand = { onsetSample: on.sample, strength: on.strength, riseDb: on.riseDb };
      }
      // ⑦ 소리 커짐 확인: 통과하면 새 스트럼(분석 중이던 스트럼은 버림 — 빠른 다시 치기), 아니면 후보만 버림
      if (cand && n >= cand.onsetSample + gateDelay) {
        const g = gainAt(cand.onsetSample);
        const hf = hfGainAt(cand.onsetSample);
        const accepted = g >= p.minGainDb || hf >= p.restrumHfGainDb;
        o.onCandidate?.({ onsetSample: cand.onsetSample, riseDb: cand.riseDb, gainDb: g, hfGainDb: hf, accepted });
        if (accepted) {
          pending = { onsetSample: cand.onsetSample, endSample: cand.onsetSample + winEnd, strength: cand.strength, riseDb: cand.riseDb, gainDb: g };
          holdUntil = cand.onsetSample + Math.round(p.holdS * sr);
        } else holdUntil = Math.max(holdUntil, cand.onsetSample + Math.round(0.06 * sr));
        cand = null;
      }
      if (pending && n >= pending.endSample) {
        out.push(evaluate(pending.onsetSample, pending.endSample, pending.strength, pending.riseDb, pending.gainDb ?? gainAt(pending.onsetSample)));
        pending = null;
      }
      return out;
    },
  };
}
