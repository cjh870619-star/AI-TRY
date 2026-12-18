// 실시간 연습 세션: PCM 블록(입력원 무관) → 박마다 판정 이벤트(코드 일치·안 울린 줄·박자).
// 시계: startTime·clickTimes는 출력 일정 시계(AudioContext.currentTime), blockTime은 그 블록 첫 샘플의 입력 시계 시각
// (AudioWorklet의 currentTime 등). 연주 시각 = 입력 시각 − 보정 지연(latencyMs, 루프백은 출력+입력 왕복 지연).
// 판정: 온셋 검출 → 판정 창(이웃 간격 절반, 최대 반 박)에 든 가장 이른 온셋을 그 박에 배정 →
//       온셋 후 30~200ms(다음 박 25ms 전까지)가 모이면 즉시 코드·줄 판정 → 이벤트 발행. 창이 닫히도록 온셋이 없으면 누락.
import { createOnsetDetector, type Onset } from './onset.ts';
import { eventWindows, classifyOffset, TIMING_TOL_MS } from './timing.ts';
import { createChordMatcher, type ChordCandidate, type ChordParams } from './chordmatch.ts';
import { observedChroma, DEFAULT_CHROMA, type ChromaOptions } from './chroma.ts';
import { analyzeStrings, DEFAULT_STRING_PARAMS, type StringParams } from './strings.ts';
import { ANALYSIS_START_S, ANALYSIS_LEN_S } from './calibration.ts';
import { bestShape } from '../../music/shapes.ts';
import { normalizeChordName } from '../../music/chordname.ts';
import { median } from './spectrum.ts';
import type { ChordVerdict, Confidence, EvalCalibration, StringVerdict, TimingVerdict, Tuning } from './types.ts';

export interface SongEvent {
  /** 박 위치(0 = 카운트인 다음 첫 박). 8분음표 등은 소수 */
  beat: number;
  /** 기대 코드(null = 코드 판정 없음, 박자만) */
  chord: string | null;
  /** 화면에 보여준 운지(4번 줄 G → 1번 줄 A, −1 = 뮤트). 없으면 사전 첫 운지 */
  frets?: number[];
  /** false면 박자만 판정(빠른 스트로크의 두 번째 이후 등) */
  judgeChord?: boolean;
  bar?: number;
}

export interface PracticeSessionOptions {
  sampleRate: number;
  calibration: EvalCalibration;
  tuning: Tuning;
  events: SongEvent[];
  bpm: number;
  /** 박 0의 출력 시계 시각(초) */
  startTime: number;
  /** 메트로놈 클릭 출력 시각(카운트인 포함). maskClicks와 함께 */
  clickTimes?: number[];
  /**
   * 클릭 가림: 카운트인(박 0 이전) 클릭 구간에서 클릭 스펙트럼을 배우고, 연주 중 클릭 구간(입력 시계 = 클릭 + 지연,
   * −5~+30ms, 분석 창 길이만큼 연장)에서는 그 전력의 2배를 빼고 온셋을 찾는다. 카운트인 클릭이 없어 못 배웠으면
   * 클릭 구간의 온셋을 모두 버린다(11_plan 1.6 원안).
   */
  maskClicks?: boolean;
  /** 검증 모드: 들어온 PCM 전체를 보관 */
  record?: boolean;
  chordParams?: ChordParams;
  stringParams?: StringParams;
  chroma?: ChromaOptions;
  candidates?: ChordCandidate[];
  timingTolMs?: number;
  /**
   * 지연 자동 미세 보정(**실험, 기본 끔** — 채택 조건 미충족 시 끔 유지, 16_dev_D.md 2차 재작업). 보정 지연이 실제와 어긋나면 모든 박이 같은 방향으로 쏠리는 점을 이용한다.
   * 판정된 박의 '보정값 기준 어긋남'을 모아, 검사 시점(중심부 8·12·16·24박)에서 중심부(중앙값 ±40ms) 평균이
   * 통계적으로 0과 다르면(양측 99.9% t 검정) 그 값으로 보정한다(상한 ±60ms). 지연은 세션 내내 일정하므로
   * 24박에서 고정한다 — 그 뒤 생기는 빨라짐·늦어짐은 사용자 박자로 그대로 판정된다.
   */
  autoLatency?: boolean;
  autoLatencyMaxMs?: number;
}

export interface Judgment {
  index: number;
  beat: number;
  bar?: number;
  expected: string | null;
  /** 기대 박 시각(출력 시계) */
  expectedTime: number;
  chord: ChordVerdict | null;
  chordScore: number | null;
  /** 가장 비슷한 혼동 후보의 점수(s_alt) */
  chordAltScore: number | null;
  bestAlt: string | null;
  strings: StringVerdict[];
  stringConf: (Confidence | null)[];
  /** 유니즌 묶음이 하나 이상 약함 */
  pairWeak: boolean[];
  /** 연주 시각(출력 시계로 환산, 지연 보정 후) */
  onsetTime: number | null;
  onsetOffsetMs: number | null;
  timing: TimingVerdict;
  /** 이 판정을 낸 블록 끝의 입력 시계 시각 */
  emittedAt: number;
  /** 판정 지연 = emittedAt − 온셋 입력 시각(ms). 누락은 null */
  latencyMs: number | null;
  /** 연속 누락 수(8 이상이면 UI 자동 일시정지 권장) */
  missedStreak: number;
  /** 이 박을 판정할 때 쓴 자동 지연 보정량(ms) */
  latencyAdjustMs: number;
}

export interface SessionRecording {
  sampleRate: number;
  /** 첫 블록의 입력 시계 시각 */
  firstBlockTime: number;
  pcm: Float32Array;
  judgments: Judgment[];
  calibration: EvalCalibration;
  /** 세션 끝의 자동 지연 보정 상태 */
  latency: { calibratedMs: number; adjustMs: number; usedMs: number; state: SessionSummary['latencyAdjustState'] };
  options: { bpm: number; startTime: number; events: SongEvent[]; tuning: Tuning };
}

export interface SessionSummary {
  chordMatchRate: number; timingOkRate: number; mutedByString: number[]; judged: number;
  /** 자동 미세 보정량(ms, 보정 지연에 더함). 끔이면 0 */
  latencyAdjustMs: number;
  /** 실제로 쓴 지연(ms) = 보정 지연 + 보정량 */
  latencyUsedMs: number;
  /** off = 끔, warmup = 추정 중(처음 24박), fixed = 고정, capped = 상한(±60ms)에 걸림 → 재보정 권장 */
  latencyAdjustState: 'off' | 'warmup' | 'fixed' | 'capped';
}

export interface PracticeSession {
  push(block: Float32Array, blockTime: number): Judgment[];
  /** 남은 박을 정리(창이 안 닫힌 박은 누락) */
  finish(): Judgment[];
  summary(): SessionSummary;
  getRecording(): SessionRecording | null;
}

const RING = 1 << 17; // 2.7초 @48k

interface Pending { onsetSample: number; onsetInTime: number; endSample: number }

/** Student t 분포 상위 분위수 근사(Cornish-Fisher). z = 표준정규 분위수 */
function tQuantile(z: number, df: number): number {
  const d = Math.max(1, df);
  return z + (z ** 3 + z) / (4 * d) + (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * d * d) + (3 * z ** 7 + 19 * z ** 5 + 17 * z ** 3 - 15 * z) / (384 * d ** 3);
}
/** t(0.995) — 양측 99% */
export const tQuantile995 = (df: number) => tQuantile(2.5758, df);
/** t(0.9995) — 양측 99.9% */
export const tQuantile9995 = (df: number) => tQuantile(3.2905, df);

export function createPracticeSession(o: PracticeSessionOptions): PracticeSession {
  const sr = o.sampleRate;
  const cal = o.calibration;
  const L0 = cal.latencyMs / 1000;
  let adj = 0; // 자동 보정량(초)
  const autoOn = o.autoLatency ?? false;
  const adjMax = (o.autoLatencyMaxMs ?? 60) / 1000;
  const AUTO_FREEZE = 24;
  const offs0: number[] = []; // 보정값(L0) 기준 어긋남(초)
  let adjState: SessionSummary['latencyAdjustState'] = autoOn ? 'warmup' : 'off';
  const curL = () => L0 + adj;
  let checkIdx = 0;
  const beatSec = 60 / o.bpm;
  const times = o.events.map((e) => o.startTime + e.beat * beatSec);
  const win = eventWindows(times, beatSec);
  const tol = o.timingTolMs ?? TIMING_TOL_MS;
  // 클릭 구간(입력 샘플) 목록: [시작, 끝, 카운트인 여부]
  const clickWins: [number, number, boolean][] = [];
  let clickWinsReady = false;
  const det = createOnsetDetector({
    sampleRate: sr, noiseFloorDb: cal.noiseFloorDb, noiseFftSize: cal.noiseFftSize,
    maskFn: o.maskClicks && o.clickTimes ? (end) => {
      if (!clickWinsReady) return null;
      for (const [a, b, countIn] of clickWins) if (end >= a && end <= b) return countIn ? 'learn' : 'mask';
      return null;
    } : undefined,
  });
  const matcher = createChordMatcher({ calibration: cal, params: o.chordParams, chroma: o.chroma ?? DEFAULT_CHROMA, candidates: o.candidates });
  const sp = o.stringParams ?? DEFAULT_STRING_PARAMS;
  const expected: (ChordCandidate | null)[] = o.events.map((e) => {
    if (!e.chord || e.judgeChord === false) return null;
    const name = normalizeChordName(e.chord) ?? e.chord;
    const frets = e.frets ?? (bestShape(name) ? [...bestShape(name)!.frets] : null);
    return frets ? { name, frets } : null;
  });

  const ring = new Float32Array(RING);
  let n = 0; // 받은 샘플 수
  let firstBlockTime: number | null = null;
  const blockMap: [number, number][] = []; // [시작 샘플, 입력 시각]
  const timeOf = (sample: number) => {
    for (let i = blockMap.length - 1; i >= 0; i--) if (blockMap[i][0] <= sample) return blockMap[i][1] + (sample - blockMap[i][0]) / sr;
    return (firstBlockTime ?? 0) + sample / sr;
  };
  const sampleAt = (inTime: number) => {
    const last = blockMap[blockMap.length - 1];
    return last ? Math.round(last[0] + (inTime - last[1]) * sr) : Math.round((inTime - (firstBlockTime ?? 0)) * sr);
  };

  const state: ('waiting' | 'pending' | 'done')[] = o.events.map(() => 'waiting');
  const pending = new Map<number, Pending>();
  const done: Judgment[] = [];
  let nextUnresolved = 0;
  let missedStreak = 0;
  const recChunks: Float32Array[] | null = o.record ? [] : null;

  function inClickMask(inTime: number): number | null {
    if (!o.maskClicks || !o.clickTimes) return null;
    for (const c of o.clickTimes) { const d = inTime - (c + L0); if (d >= -0.005 && d <= 0.03) return c; }
    return null;
  }

  function onOnset(on: Onset) {
    const inT = timeOf(on.sample);
    const clk = inClickMask(inT);
    if (clk !== null) {
      if (clk < o.startTime - 1e-6) return; // 카운트인 클릭
      if (!det.clickLearned) return; // 클릭을 못 배웠으면 원안대로 가림
    }
    const played = inT - curL();
    for (let i = nextUnresolved; i < times.length; i++) {
      if (played < win[i].lo) break;
      if (played < win[i].hi && state[i] === 'waiting') {
        state[i] = 'pending';
        let end = on.sample + Math.round((ANALYSIS_START_S + ANALYSIS_LEN_S) * sr);
        if (i + 1 < times.length) end = Math.min(end, sampleAt(times[i + 1] + curL() - 0.025));
        // 앞 박이 아직 분석 중이면 이 온셋 5ms 전에서 끊는다
        for (const [j, p] of pending) if (j < i && p.endSample > on.sample - Math.round(0.005 * sr)) p.endSample = Math.max(p.onsetSample, on.sample - Math.round(0.005 * sr));
        pending.set(i, { onsetSample: on.sample, onsetInTime: inT, endSample: Math.max(end, on.sample + Math.round(ANALYSIS_START_S * sr) + 16) });
        return;
      }
    }
  }

  /**
   * 자동 지연 미세 보정: off0 = 보정값 기준 어긋남(초). 판정에 쓴 박만, |off0| ≤ 0.15초.
   * 검사 시점(중심부 박 수 8·12·16·24)에서만 검사한다(매 박 검사하면 다중 검정으로 우연한 보정이 생김).
   * 중심부 = 중앙값 ±40ms 안의 박(일부러 틀린 박·가짜 온셋 제외). 절사 평균 m, 표준오차 SE = sd/√n.
   * |m| > t(0.9995, n−1)·SE(양측 99.9%)이면 보정량 = m(상한 ±60ms). 마지막 검사(24박)에서 유의하지 않으면 0으로 되돌리고 고정.
   */
  const CHECKS = [8, 12, 16, AUTO_FREEZE];
  function updateAuto(off0: number) {
    if (!autoOn || adjState === 'fixed' || adjState === 'capped') return;
    if (Math.abs(off0) > 0.15) return;
    offs0.push(off0);
    const m0 = median(offs0);
    const core = offs0.filter((v) => Math.abs(v - m0) <= 0.04);
    const n = core.length;
    if (checkIdx >= CHECKS.length || n < CHECKS[checkIdx]) return;
    while (checkIdx < CHECKS.length && n >= CHECKS[checkIdx]) checkIdx++;
    const m = core.reduce((a, b) => a + b, 0) / n;
    const sd = Math.sqrt(core.reduce((a, b) => a + (b - m) * (b - m), 0) / (n - 1));
    const significant = Math.abs(m) > tQuantile9995(n - 1) * (sd / Math.sqrt(n));
    if (significant) adj = Math.max(-adjMax, Math.min(adjMax, m));
    if (n >= AUTO_FREEZE) {
      if (!significant) adj = 0;
      adjState = significant && Math.abs(m) > adjMax ? 'capped' : 'fixed';
    }
  }

  function emit(i: number, p: Pending | null, emittedAt: number): Judgment {
    const ev = o.events[i];
    const base = { index: i, beat: ev.beat, bar: ev.bar, expected: ev.chord, expectedTime: times[i], emittedAt };
    let j: Judgment;
    if (!p) {
      missedStreak++;
      j = { ...base, chord: null, chordScore: null, chordAltScore: null, bestAlt: null, strings: [], stringConf: [], pairWeak: [], onsetTime: null, onsetOffsetMs: null, timing: 'missed', latencyMs: null, missedStreak, latencyAdjustMs: adj * 1000 };
    } else {
      missedStreak = 0;
      const played = p.onsetInTime - curL();
      const off = (played - times[i]) * 1000;
      updateAuto(p.onsetInTime - L0 - times[i]);
      const exp = expected[i];
      let chord: ChordVerdict | null = null, score: number | null = null, altScore: number | null = null, alt: string | null = null;
      let strings: StringVerdict[] = [], conf: (Confidence | null)[] = [], weak: boolean[] = [];
      if (exp) {
        const len = p.endSample - p.onsetSample;
        const seg = new Float32Array(Math.max(0, len));
        for (let k = 0; k < seg.length; k++) seg[k] = ring[(p.onsetSample + k) & (RING - 1)];
        const obs = observedChroma(seg, 0, cal, seg.length);
        const r = matcher.decide(obs, exp);
        chord = r.verdict; score = r.sExp; altScore = r.sAlt; alt = r.bestAlt;
        if (obs.len >= 0.06 * sr) {
          const s = analyzeStrings(obs, exp.frets, cal, sp);
          strings = s.verdicts; conf = s.confidence; weak = s.pairWeak;
        } else { strings = exp.frets.map(() => 'undetermined'); conf = exp.frets.map(() => null); weak = exp.frets.map(() => false); }
        // 운지상 뮤트 줄은 판정 대상 아님
        exp.frets.forEach((f, k) => { if (f < 0) { strings[k] = 'undetermined'; conf[k] = null; } });
      }
      j = {
        ...base, chord, chordScore: score, chordAltScore: altScore, bestAlt: alt, strings, stringConf: conf, pairWeak: weak,
        onsetTime: played, onsetOffsetMs: off, timing: classifyOffset(off, tol), latencyMs: (emittedAt - p.onsetInTime) * 1000, missedStreak, latencyAdjustMs: adj * 1000,
      };
    }
    state[i] = 'done';
    done.push(j);
    while (nextUnresolved < times.length && state[nextUnresolved] === 'done') nextUnresolved++;
    return j;
  }

  function resolve(nowIn: number, force: boolean): Judgment[] {
    const out: Judgment[] = [];
    for (let i = nextUnresolved; i < times.length; i++) {
      const p = pending.get(i);
      if (state[i] === 'pending' && p && (n >= p.endSample || force)) {
        if (force && n < p.endSample) p.endSample = n;
        pending.delete(i);
        out.push(emit(i, p, nowIn));
      } else if (state[i] === 'waiting' && (nowIn - curL() > win[i].hi + 0.03 || force)) {
        out.push(emit(i, null, nowIn));
      } else if (state[i] === 'waiting' && nowIn - curL() < win[i].lo) break;
    }
    out.sort((a, b) => a.index - b.index);
    return out;
  }

  return {
    push(block, blockTime) {
      if (firstBlockTime === null) {
        firstBlockTime = blockTime;
        if (o.maskClicks && o.clickTimes) {
          const winLen = 1024;
          for (const c of o.clickTimes) {
            const a = Math.round((c + L0 - 0.005 - blockTime) * sr);
            clickWins.push([a, a + Math.round(0.035 * sr) + winLen, c < o.startTime - 1e-6]);
          }
          clickWinsReady = true;
        }
      }
      blockMap.push([n, blockTime]);
      if (blockMap.length > 4096) blockMap.splice(0, 2048);
      if (recChunks) recChunks.push(Float32Array.from(block));
      for (let k = 0; k < block.length; k++) ring[(n + k) & (RING - 1)] = block[k];
      const ons = det.push(block);
      n += block.length;
      for (const on of ons) onOnset(on);
      return resolve(blockTime + block.length / sr, false);
    },
    finish() {
      const last = blockMap[blockMap.length - 1];
      const now = last ? last[1] + (n - last[0]) / sr : 0;
      return resolve(now, true);
    },
    summary() {
      const js = [...done];
      const withChord = js.filter((j) => j.chord !== null);
      const muted = [0, 0, 0, 0];
      for (const j of js) j.strings.forEach((v, k) => { if (v === 'muted' && j.stringConf[k] !== 'low') muted[k]++; });
      return {
        judged: js.length,
        chordMatchRate: withChord.length ? withChord.filter((j) => j.chord === 'match').length / withChord.length : 0,
        timingOkRate: js.length ? js.filter((j) => j.timing === 'ok').length / js.length : 0,
        mutedByString: muted,
        latencyAdjustMs: adj * 1000, latencyUsedMs: (L0 + adj) * 1000, latencyAdjustState: adjState,
      };
    },
    getRecording() {
      if (!recChunks) return null;
      const pcm = new Float32Array(recChunks.reduce((s, c) => s + c.length, 0));
      let off = 0;
      for (const c of recChunks) { pcm.set(c, off); off += c.length; }
      return { sampleRate: sr, firstBlockTime: firstBlockTime ?? 0, pcm, judgments: [...done], calibration: cal, latency: { calibratedMs: L0 * 1000, adjustMs: adj * 1000, usedMs: (L0 + adj) * 1000, state: adjState }, options: { bpm: o.bpm, startTime: o.startTime, events: o.events, tuning: o.tuning } };
    },
  };
}
