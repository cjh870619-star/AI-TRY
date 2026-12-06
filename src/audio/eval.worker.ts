// 연습 평가·보정 워커: 마이크 PCM(+AudioContext 시각)을 받아 D 엔진(src/dsp/eval)을 돌린다. 메인 스레드 분석 없음.
/// <reference lib="webworker" />
import { createPracticeSession, type EvalCalibration, type Judgment, type PracticeSession, type PracticeSessionOptions, type Tuning } from '../dsp/eval/index.ts';
import { createChordCheck, type ChordCheck, type ChordCheckResult } from '../dsp/eval/chordcheck.ts';
import { CalibRecorder } from '../practice/calib-recorder.ts';
import { NoiseMonitor } from '../practice/noise-monitor.ts';
import { TuneCheck, type TuneStatus } from '../practice/tune-check.ts';
import { MicTapDetector } from '../practice/mic-tap.ts';

export type EvalIn =
  | { type: 'init'; mode: 'calib' | 'practice' | 'tune' | 'chordcheck'; sampleRate: number; port: MessagePort; tuning: Tuning; a4: number }
  /**
   * 코드 확인(코드 탭, 개발팀 G): 기대 코드로 한 번 치기 확인을 시작/다시 시작한다. 보정이 없거나 sampleRate·튜닝이 다르면 기본 보정.
   * 결과는 스트럼마다 { type: 'chordcheck', result }. init의 mode는 무엇이든 되지만 'chordcheck' 권장.
   */
  | { type: 'chordcheckStart'; chord: string; frets?: number[]; calibration?: EvalCalibration | null; tuning: Tuning; a4: number }
  /** 확인 중 기대 코드만 바꿈(분석 중이던 스트럼은 버림) */
  | { type: 'chordcheckTarget'; chord: string; frets?: number[] }
  | { type: 'chordcheckStop' }
  | { type: 'practice'; options: Omit<PracticeSessionOptions, 'sampleRate'> }
  | { type: 'finish' }
  | { type: 'resetString'; index: number }
  | { type: 'loopback'; template: Float32Array; clickTimes: number[] }
  | { type: 'build'; latency: { latencyMs: number; method: 'loopback' | 'tap' | 'none' } }
  /** 탭 보정: 마이크로 들린 두드림 시각을 찾기 시작/멈춤 */
  | { type: 'micTap'; on: boolean };

export type EvalOut =
  | { type: 'first'; time: number }
  | { type: 'level'; db: number; time: number }
  | { type: 'calibStatus'; status: ReturnType<CalibRecorder['status']> }
  | { type: 'tuneStatus'; status: TuneStatus }
  | { type: 'latency'; result: ReturnType<CalibRecorder['loopback']> }
  | { type: 'calibration'; calibration: EvalCalibration | null }
  | { type: 'judgments'; list: Judgment[] }
  | { type: 'noisy'; on: boolean }
  | { type: 'taps'; times: number[] }
  | { type: 'done'; list: Judgment[]; recording: ReturnType<PracticeSession['getRecording']> }
  | { type: 'chordcheck'; result: ChordCheckResult }
  /** 코드 확인: 스트럼을 감지해 분석 중(active = true, 화면 '듣는 중') / 결과를 냈거나 버림(false). 상태가 바뀔 때만 */
  | { type: 'chordcheckStrum'; active: boolean }
  /** chordcheckStart 응답: 보정값을 썼는가(false = 기본 보정 → '보정하면 더 정확' 안내) */
  | { type: 'chordcheckReady'; calibrated: boolean; chord: string }
  | { type: 'chordcheckError'; message: string };

const post = (m: EvalOut, t?: Transferable[]) => (self as unknown as Worker).postMessage(m, t ?? []);
let sr = 48000;
let calib: CalibRecorder | null = null;
let tune: TuneCheck | null = null;
let session: PracticeSession | null = null;
let monitor: NoiseMonitor | null = null;
let micTap: MicTapDetector | null = null;
let check: ChordCheck | null = null;
let strumActive = false;
let first = true;
let sinceStatus = 0;
let lvAcc = 0, lvN = 0;
// 소음 감시는 NoiseMonitor(카운트인 동안만. 연주 중에는 줄 울림으로 바닥이 올라가 오경고가 났음)

function onPcm(data: Float32Array, t: number) {
  if (first) { first = false; post({ type: 'first', time: t }); }
  for (let i = 0; i < data.length; i++) lvAcc += data[i] * data[i];
  lvN += data.length;
  if (lvN >= sr * 0.1) {
    const d = 10 * Math.log10(lvAcc / lvN + 1e-20);
    post({ type: 'level', db: d, time: t });
    const ch = monitor?.push(d, t);
    if (ch !== null && ch !== undefined) post({ type: 'noisy', on: ch });
    lvAcc = 0; lvN = 0;
  }
  if (calib) {
    calib.push(data, t);
    sinceStatus += data.length;
    if (sinceStatus >= sr * 0.25) {
      sinceStatus = 0;
      calib.stepQuiet();
      calib.stepStrings();
      post({ type: 'calibStatus', status: calib.status() });
    }
  }
  if (micTap) {
    const times = micTap.push(data, t);
    if (times.length) post({ type: 'taps', times });
  }
  if (tune) {
    tune.push(data);
    sinceStatus += data.length;
    if (sinceStatus >= sr * 0.25) { sinceStatus = 0; post({ type: 'tuneStatus', status: tune.step() }); }
  }
  if (session) {
    const out = session.push(data, t);
    if (out.length) post({ type: 'judgments', list: out });
  }
  if (check) {
    const results = check.push(data);
    // 결과보다 '듣는 중' 시작을 먼저, 끝을 결과 뒤에 보낸다
    const active = check.listening === 'strum';
    if (active && !strumActive) { strumActive = true; post({ type: 'chordcheckStrum', active: true }); }
    for (const result of results) post({ type: 'chordcheck', result });
    if (!active && strumActive) { strumActive = false; post({ type: 'chordcheckStrum', active: false }); }
  }
}

self.onmessage = (e: MessageEvent<EvalIn>) => {
  const m = e.data;
  if (m.type === 'init') {
    sr = m.sampleRate;
    if (m.mode === 'calib') calib = new CalibRecorder(sr, m.tuning, m.a4);
    if (m.mode === 'tune') tune = new TuneCheck(sr, m.tuning, m.a4);
    let fallbackT = 0;
    m.port.onmessage = (ev: MessageEvent<{ type: 'pcm'; data: Float32Array; t?: number }>) => {
      if (ev.data?.type !== 'pcm') return;
      const t = ev.data.t ?? fallbackT;
      fallbackT = t + ev.data.data.length / sr;
      onPcm(ev.data.data, t);
    };
  } else if (m.type === 'practice') {
    const cal = m.options.calibration as EvalCalibration;
    // 보정 전(기본값)이면 방 잡음을 모르므로 경고하지 않음
    monitor = cal.isDefault ? null : new NoiseMonitor(cal.noiseRmsDb, m.options.startTime);
    session = createPracticeSession({ ...m.options, sampleRate: sr });
  } else if (m.type === 'finish') {
    const list = session ? session.finish() : [];
    const rec = session?.getRecording() ?? null;
    session = null;
    post({ type: 'done', list, recording: rec }, rec ? [rec.pcm.buffer] : []);
  } else if (m.type === 'resetString') {
    calib?.resetString(m.index);
  } else if (m.type === 'loopback') {
    if (calib) post({ type: 'latency', result: calib.loopback(m.template, m.clickTimes) });
  } else if (m.type === 'micTap') {
    micTap = m.on ? new MicTapDetector(sr) : null;
  } else if (m.type === 'chordcheckStart') {
    try {
      check = createChordCheck({ sampleRate: sr, calibration: m.calibration ?? null, tuning: m.tuning, a4: m.a4, chord: m.chord, frets: m.frets });
      if (strumActive) { strumActive = false; post({ type: 'chordcheckStrum', active: false }); }
      post({ type: 'chordcheckReady', calibrated: check.calibrated, chord: m.chord });
    } catch (err) {
      check = null;
      post({ type: 'chordcheckError', message: err instanceof Error ? err.message : String(err) });
    }
  } else if (m.type === 'chordcheckTarget') {
    try {
      check?.setTarget(m.chord, m.frets);
      if (strumActive) { strumActive = false; post({ type: 'chordcheckStrum', active: false }); }
    } catch (err) { post({ type: 'chordcheckError', message: err instanceof Error ? err.message : String(err) }); }
  } else if (m.type === 'chordcheckStop') {
    check = null;
    if (strumActive) { strumActive = false; post({ type: 'chordcheckStrum', active: false }); }
  } else if (m.type === 'build') {
    post({ type: 'calibration', calibration: calib?.build(m.latency) ?? null });
  }
};
