/**
 * 연습 평가(11_plan 1.6, 시안 9·10): 준비(보정 확인·BPM 50~100%·스피커/이어폰) → 카운트인 4박 → 실시간 판정 → 결과 → 기록 저장.
 * 판정은 D 엔진(워커), 클릭은 E 재생기(같은 AudioContext). 박마다 다운 스트로크 1회를 기대한다.
 */
import { currentPlatform, micDeniedText } from './device.ts';
import { track } from '../analytics/index.ts';
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { AppSettings, Calibration, PracticeSession, Song } from '../store/types.ts';
import { defaultCalibration, type Judgment } from '../dsp/eval/index.ts';
import { TIMING_TOL_MS } from '../dsp/eval/timing.ts';
import { parseChordPro, bestShape } from '../music/index.ts';
import { karaokeView, type KaraokeLine, type KaraokeView } from '../practice/karaoke.ts';
import { practiceFeedback } from '../practice/feedback.ts';
import { comparableSummary, isFirstFinish, previousOf, songRecordOf } from '../practice/song-history.ts';
import { normalizeShareOpts, RESULT_SHARE_OPTS_KEY, resultShareText, shareText, type ResultShareInput, type ResultShareOpts } from '../practice/result-share.ts';
import type { TimeSig } from '../accomp/patterns.ts';
import { PracticeRunner } from '../practice/runner.ts';
import { barVerdicts, bpmRange, buildPracticeEvents, timingOnlyAt, CHORD_JUDGE_MAX_BPM, summarizeJudgments, toStoredSession, type BarVerdict, type PracticePlan } from '../practice/model.ts';
import { calibState, toEval } from '../practice/calibration-pick.ts';
import { finalChordPro, displayChord, viewRange } from './song-view.ts';
import { barOfLinear, buildRangePracticeEvents, lapOf, songRecord, rangeLabel, segmentPlayedSec, REPEAT_DEFAULT, REPEAT_MAX, REPEAT_MIN, type RangePlan } from '../practice/range.ts';
import './accomp/range.css';
import { newId } from './import-receive.ts';
import { ChordDiagram } from './ChordDiagram.tsx';
import { Banner, ChordText, Seg, Stepper } from './Common.tsx';
import { Icon } from './Icons.tsx';
import { EvalMic, newAudioContext } from '../practice/eval-mic.ts';
import { TUNE_TOL_CENTS, type TuneStatus } from '../practice/tune-check.ts';
import { useScreenWake, WakeNotice } from './useScreenWake.tsx';

const TUNE_IDLE_MS = 60_000;
type Phase = 'setup' | 'tune' | 'prep' | 'starting' | 'running' | 'paused' | 'result' | 'error';
/** 시작을 누른 뒤 준비 시간(초). 대표 요청 12. 18.: '준비하고 시작할 수 있도록 3초 정도' */
export const PREP_SECONDS = 3;
const NAMES = ['G', 'C', 'E', 'A'];

export function chordVerdictView(j: Judgment): { cls: string; icon: string; text: string } {
  if (j.chord === 'match') return { cls: 'ok', icon: 'i-ok', text: '맞음' };
  if (j.chord === 'mismatch') return { cls: 'bad', icon: 'i-bad', text: '틀림' };
  if (j.chord === 'uncertain') return { cls: 'unsure', icon: 'i-unsure', text: '불확실' };
  if (j.timing === 'missed') return { cls: 'bad', icon: 'i-bad', text: '놓침' };
  return { cls: 'na', icon: 'i-na', text: '박자만 판정' };
}

export function timingView(j: Judgment): { cls: string; icon: string; text: string } {
  const ms = j.onsetOffsetMs === null ? 0 : Math.round(Math.abs(j.onsetOffsetMs));
  if (j.timing === 'ok') return { cls: 'ok', icon: 'i-ok', text: '박자 정확' };
  if (j.timing === 'early') return { cls: 'unsure', icon: 'i-early', text: `빠름 ${ms}ms` };
  if (j.timing === 'late') return { cls: 'unsure', icon: 'i-late', text: `느림 ${ms}ms` };
  return { cls: 'bad', icon: 'i-bad', text: '소리 없음' };
}

/** 줄 칸: 신뢰도 high = 진하게, medium = 약하게('안 울림?'), low = 줄 구분 불가(점선) */
export function stringView(j: Judgment, i: number): { cls: string; icon: string; text: string } {
  if (j.chord === 'mismatch' || j.strings.length === 0) return { cls: 'skip', icon: 'i-na', text: '판정 없음' };
  const v = j.strings[i], c = j.stringConf[i];
  if (v === 'undetermined' || c === 'low') return { cls: 'na', icon: 'i-na', text: '구분 불가' };
  if (v === 'muted') return c === 'medium' ? { cls: 'bad weak', icon: 'i-bad', text: '안 울림?' } : { cls: 'bad', icon: 'i-bad', text: '안 울림' };
  return { cls: c === 'medium' ? 'ok weak' : 'ok', icon: 'i-ok', text: '울림' };
}

const BAR_VIEW: Record<BarVerdict, { cls: string; icon: string; text: string }> = {
  ok: { cls: 'ok', icon: 'i-ok', text: '맞음' }, bad: { cls: 'bad', icon: 'i-bad', text: '틀림 있음' },
  unsure: { cls: 'unsure', icon: 'i-unsure', text: '불확실' }, none: { cls: 'na', icon: 'i-na', text: '기록 없음' },
};

export function PracticeScreen({ song, settings, calibration, onBack, onCalibrate, onSave, onTuner, resultExtra, history, lessonTitle }: {
  song: Song; settings: AppSettings; calibration: Calibration | undefined;
  onBack: () => void; onCalibrate: () => void; onSave: (s: PracticeSession) => Promise<void>; onTuner: () => void;
  /** 6차 연결 자리: 결과 화면 '저장했습니다' 줄 다음에 그릴 내용(배우기 길의 다음 곡 1줄). 기록 저장 뒤에만 그림 */
  resultExtra?: ComponentChildren;
  /** 이 기기의 연습 기록(대표 요청 12. 18.: 결과 글에 '지난번보다' 비교). 없으면 비교하지 않음 */
  history?: readonly PracticeSession[] | null;
  /** 리텐션 1차 ④: 이 곡이 든 받은 수업 묶음 이름(선생님께 보내는 글 첫 줄) */
  lessonTitle?: string | null;
}) {
  // 연습 전 튜닝 점검: 'todo' → 점검 중 → 'ok'(통과) / 'skip'(건너뜀·그냥 시작)
  const [tuneGate, setTuneGate] = useState<'todo' | 'ok' | 'skip'>('todo');
  const [tune, setTune] = useState<TuneStatus | null>(null);
  const tuneMic = useRef<EvalMic | null>(null);
  const tuneCtx = useRef<AudioContext | null>(null);
  const tuneIdle = useRef(0);
  const lastMeasured = useRef(0);
  const [tuneIdleOut, setTuneIdleOut] = useState(false);
  const range = bpmRange(song.meta.bpm);
  const [bpm, setBpm] = useState(range.def);
  const [ear, setEar] = useState<'speaker' | 'earphones'>('speaker');
  const [skipCal, setSkipCal] = useState(false);
  const [phase, setPhase] = useState<Phase>('setup');
  const [err, setErr] = useState('');
  const [beat, setBeat] = useState(-99);
  const [all, setAll] = useState<Judgment[]>([]);
  const [last, setLast] = useState<Judgment | null>(null);
  const [noisy, setNoisy] = useState(false);
  const [pausedAt, setPausedAt] = useState(0);
  const [saved, setSaved] = useState(false);
  const [runBpm, setRunBpm] = useState(bpm);
  const runner = useRef<PracticeRunner | null>(null);
  const sessionId = useRef(newId());
  const startedAt = useRef(Date.now());
  const raf = useRef(0);
  const offsetRef = useRef(0);
  const calUsed = useRef('');
  // 4차: 실제 연주 시간(초). 품질검수 하10 — 전환 연습과 같은 기준(카운트인·자동 멈춤 전 무음 박 제외), 이어서 하면 더함
  const playedSec = useRef(0);
  const seg = useRef({ totalBeats: 0, bpm: 60 });
  const cutBeat = useRef<number | null>(null);
  const rangeUsed = useRef<[number, number] | null>(null);
  const [repeats, setRepeats] = useState(REPEAT_DEFAULT);
  const [prep, setPrep] = useState<{ bar: number; tempo: number; left: number; back: Phase; plan: PracticePlan | RangePlan } | null>(null);
  const prepCtx = useRef<AudioContext | null>(null);
  const evalTracked = useRef('');
  /** 리텐션 1차 ⑥: 마지막 멈춤이 '끝까지 감'인지, 첫 완주 알림을 띄운 연습 id */
  const endedRef = useRef(false);
  const finishFor = useRef('');
  const [firstFinish, setFirstFinish] = useState(false);
  const prepBack = useRef<Phase | null>(null);
  const startBack = useRef<Phase>('setup');

  const chordpro = useMemo(() => finalChordPro(song.chordpro, song.view), [song.chordpro, song.view.transpose, song.view.easy]);
  const full = useMemo(() => buildPracticeEvents(chordpro, song.meta.timeSig as TimeSig), [chordpro]);
  const docLines = useMemo(() => parseChordPro(chordpro).doc.lines, [chordpro]);
  // 구간 반복(4차 U4): 악보 화면에서 고른 구간(곡별 보기 설정). 있으면 그 구간만 반복 횟수만큼 이어서 평가
  const rng = viewRange(song.view, full.barCount);
  const [plan, setPlan] = useState<PracticePlan | RangePlan>(full);
  const rp = 'range' in plan ? plan : null;
  const cState = calibState(calibration);
  const wake = useScreenWake(phase === 'running' || phase === 'starting' || phase === 'prep');
  const lefty = settings.hand === 'left';

  useEffect(() => () => { cancelAnimationFrame(raf.current); void runner.current?.finish(); void stopTune(); prepCtx.current?.close().catch(() => undefined); }, []);

  async function stopTune() {
    await tuneMic.current?.stop();
    tuneMic.current = null;
    if (tuneCtx.current && tuneCtx.current.state !== 'closed') await tuneCtx.current.close().catch(() => undefined);
    tuneCtx.current = null;
  }

  async function startTune() {
    setErr('');
    setTune(null);
    setPhase('tune');
    const c = newAudioContext();
    tuneCtx.current = c;
    const m = new EvalMic(c, (st) => { if (st === 'denied') setErr(micDeniedText(currentPlatform())); });
    tuneMic.current = m;
    tuneIdle.current = Date.now();
    lastMeasured.current = 0;
    setTuneIdleOut(false);
    m.on((msg) => {
      if (msg.type !== 'tuneStatus') return;
      setTune(msg.status);
      const measured = msg.status.cents.filter((c) => c !== null).length;
      if (measured !== lastMeasured.current || msg.status.rejected) { lastMeasured.current = measured; tuneIdle.current = Date.now(); }
      // 1분 동안 아무 줄도 못 들으면 마이크를 끄고 안내(QA r2 신6)
      if (Date.now() - tuneIdle.current > TUNE_IDLE_MS) { void stopTune(); setTuneIdleOut(true); return; }
      if (msg.status.done) {
        void stopTune();
        if (msg.status.off.length === 0) setTuneGate('ok');
      }
    });
    try {
      await m.start('tune', settings.tuning, settings.a4);
    } catch (e) {
      setErr((prev) => prev || `소리 입력을 시작하지 못했습니다. ${(e as Error)?.message ?? ''}`);
      await stopTune();
    }
  }
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === 'hidden' && runner.current?.phase === 'running') void stop('hidden'); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  function merge(list: Judgment[], offset: number) {
    if (!list.length) return;
    const abs = list.map((j) => ({ ...j, beat: j.beat + offset }));
    setAll((prev) => {
      const m = new Map(prev.map((j) => [j.beat, j]));
      for (const j of abs) m.set(j.beat, j);
      return [...m.values()].sort((a, b) => a.beat - b.beat);
    });
    const lastJ = abs.reduce((a, b) => (b.beat > a.beat ? b : a));
    setLast(lastJ);
    if (lastJ.missedStreak >= 8 && runner.current?.phase === 'running') {
      // 소리가 끊긴 첫 박의 마디부터 다시
      const firstMissed = lastJ.beat - lastJ.missedStreak + 1;
      setPausedAt(Math.max(0, Math.floor(firstMissed / plan.beatsPerBar)));
      cutBeat.current = firstMissed - offsetRef.current; // 연주 시간은 무음이 시작된 박까지

      void stop('pause');
    }
  }

  function makePlan(bar: number, tempo: number): PracticePlan | RangePlan {
    const opts = { timingOnly: timingOnlyAt(tempo) };
    // 구간이면 구간 이벤트를 반복 횟수만큼 이어 붙여 엔진에 넘긴다(bar = 펼친 마디, 이어서 하기용)
    return rng ? buildRangePracticeEvents(chordpro, song.meta.timeSig as TimeSig, rng, repeats, bar, opts)
      : buildPracticeEvents(chordpro, song.meta.timeSig as TimeSig, bar, opts);
  }

  /**
   * 시작·다시 연습·이어서 하기: 바로 마이크를 켜지 않고 PREP_SECONDS초 준비 화면을 먼저 보인다(대표 요청 12. 18.).
   * AudioContext는 이 탭 안에서 만들어 둔다(iOS는 탭 밖에서 만든 오디오가 소리를 내지 않음).
   */
  function begin(bar: number, tempo = bpm) {
    setErr('');
    const back: Phase = phase === 'paused' || phase === 'result' ? phase : 'setup';
    prepCtx.current?.close().catch(() => undefined);
    prepCtx.current = newAudioContext();
    // 탭 안에서 깨워 둔다(iOS에서 suspended로 생기면 탭 밖 resume이 거부될 수 있음)
    void prepCtx.current.resume?.().catch(() => undefined);
    prepBack.current = back;
    setPrep({ bar, tempo, left: PREP_SECONDS, back, plan: makePlan(bar, tempo) });
    setPhase('prep');
  }

  function cancelPrep() {
    const p = prep;
    setPrep(null);
    prepCtx.current?.close().catch(() => undefined);
    prepCtx.current = null;
    setPhase(p?.back ?? 'setup');
  }

  // 준비 숫자 세기: 1초마다 줄이고 0이 되면 시작
  useEffect(() => {
    if (phase !== 'prep' || !prep) return;
    if (prep.left <= 0) { const ctx = prepCtx.current; prepCtx.current = null; setPrep(null); void launch(prep.bar, prep.tempo, ctx ?? undefined, prep.plan); return; }
    // 준비 중 다른 앱으로 가면 시작하지 않고 되돌린다(숨은 채로 마이크를 켜지 않게)
    if (document.visibilityState === 'hidden') { cancelPrep(); return; }
    const onVis = () => { if (document.visibilityState === 'hidden') cancelPrep(); };
    document.addEventListener('visibilitychange', onVis);
    const t = setTimeout(() => setPrep((x) => (x ? { ...x, left: x.left - 1 } : x)), 1000);
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', onVis); };
  }, [phase, prep]);

  /** 마이크 켜는 중 '취소': 실행기를 닫고 준비 화면으로(launch의 await 뒤에서 runner가 바뀐 것을 보고 멈춤) */
  function cancelStart() {
    const r = runner.current;
    runner.current = null;
    void r?.finish().catch(() => undefined);
    setPhase(startBack.current);
  }

  async function launch(bar: number, tempo: number, ctx?: AudioContext, planned?: PracticePlan | RangePlan) {
    startBack.current = prepBack.current ?? 'setup';
    setErr('');
    setNoisy(false);
    setLast(null);
    const p = planned ?? makePlan(bar, tempo);
    setRunBpm(tempo);
    setPlan(p);
    if (bar === 0) {
      setAll([]); sessionId.current = newId(); startedAt.current = Date.now(); setSaved(false); setFirstFinish(false);
      playedSec.current = 0; rangeUsed.current = rng;
    }
    else setAll((prev) => prev.filter((j) => j.beat < p.offsetBeats));
    offsetRef.current = p.offsetBeats;
    seg.current = { totalBeats: p.events.length ? p.events[p.events.length - 1]!.beat + 1 : 0, bpm: tempo };
    cutBeat.current = null;
    const cal = (sr: number) => {
      const use = calibration && calibration.sampleRate === sr;
      calUsed.current = use ? calibration!.id : 'default';
      return use ? toEval(calibration!) : defaultCalibration(sr, settings.tuning, settings.a4);
    };
    const r = new PracticeRunner(
      { calibration: cal, tuning: settings.tuning, a4: settings.a4, bpm: tempo, beatsPerBar: p.beatsPerBar, events: p.events, earphones: ear === 'earphones' },
      {
        onJudgments: (l) => merge(l, p.offsetBeats),
        onNoisy: setNoisy,
        onMicState: (s) => { if (s === 'denied') { setErr(micDeniedText(currentPlatform())); } },
      },
    );
    runner.current = r;
    setPhase('starting');
    try {
      await r.start(ctx);
      if (runner.current !== r) { void r.finish().catch(() => undefined); return; }
    } catch (e) {
      if (runner.current !== r) return;
      setErr((prev) => prev || `시작하지 못했습니다. ${(e as Error)?.message ?? ''}`);
      setPhase('error');
      return;
    }
    setPhase('running');
    // 마이크를 켜는 사이 화면이 숨겨졌으면 바로 멈추고 결과 저장(숨김 이벤트는 이미 지나감)
    if (document.visibilityState === 'hidden') { void stop('hidden'); return; }
    const loop = () => {
      const rr = runner.current;
      if (!rr || rr.phase !== 'running') return;
      const b = Math.floor(rr.beatNow());
      setBeat((prev) => (prev === b ? prev : b));
      if (rr.ended) { void stop('end'); return; }
      raf.current = requestAnimationFrame(loop);
    };
    raf.current = requestAnimationFrame(loop);
  }

  async function stop(why: 'end' | 'user' | 'pause' | 'hidden') {
    const r = runner.current;
    if (!r) return;
    cancelAnimationFrame(raf.current);
    const stopBeat = why === 'end' ? Infinity : why === 'pause' && cutBeat.current !== null ? cutBeat.current : r.beatNow();
    playedSec.current += segmentPlayedSec({ stopBeat, totalBeats: seg.current.totalBeats, bpm: seg.current.bpm });
    const { list } = await r.finish();
    runner.current = null;
    merge(list, offsetRef.current);
    endedRef.current = why === 'end';
    setPhase(why === 'pause' ? 'paused' : 'result');
  }

  // 결과가 나오면 저장(같은 연습은 같은 id로 덮어씀)
  useEffect(() => {
    if (phase !== 'result' || !all.length) return;
    // D9 E6: 연습 평가 1회 완료(이어서 하기로 같은 연습을 다시 저장해도 한 번만, 점수는 보내지 않음)
    if (evalTracked.current !== sessionId.current) { evalTracked.current = sessionId.current; track('practice-eval-done'); }
    const s = toStoredSession({
      id: sessionId.current, songId: song.id, startedAt: startedAt.current, bpm, calibrationId: calUsed.current || 'default',
      tuning: settings.tuning, judgments: all,
    });
    const rec = songRecord(s, playedSec.current, rangeUsed.current, endedRef.current);
    // 리텐션 1차 ⑥: 그 곡을 처음 끝까지 쳤으면 결과 맨 위에 한 번(같은 연습을 다시 저장해도 처음 판단 유지)
    if (finishFor.current !== sessionId.current && isFirstFinish(rec, history)) {
      finishFor.current = sessionId.current; setFirstFinish(true); track('song-complete-first');
    }
    void onSave(rec).then(() => setSaved(true), () => setSaved(false));
  }, [phase, all]);

  // ---------- 준비 ----------
  // ---------- 튜닝 점검: 줄을 하나씩 지시하고 그 줄로 재기(QA r2 신3) ----------
  if (phase === 'tune') {
    const cents = tune?.cents ?? [null, null, null, null];
    const cur = tune ? tune.current : 0;
    const done = !!tune?.done;
    const off = tune?.off ?? [];
    const curOff = off.filter((i) => i !== cur);
    const fmt = (c: number) => { const r = Math.round(c); return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r)}센트`; };
    return (
      <div class="screen" data-testid="tune-check" data-done={done ? '1' : '0'} data-ok={done && !off.length ? '1' : '0'} data-current={cur}>
        <header class="appbar">
          <button type="button" class="btn ghost" onClick={async () => { await stopTune(); setPhase('setup'); }}><Icon id="i-back" />준비로</button>
          <h1 class="small">줄 점검</h1>
          <span class="appbar-gap" />
        </header>
        <div class="body">
          <p class="cal-say" aria-live="polite" data-testid="tune-say">{done ? (off.length ? '줄이 어긋났습니다' : '줄이 잘 맞습니다') : tuneIdleOut ? '줄 소리를 듣지 못했습니다' : `${4 - cur}번 줄 ${NAMES[cur]}를 한 번 튕기세요`}</p>
          <div class="cal-strings" aria-label="줄별 음높이">
            {cents.map((c, i) => {
              const bad = c !== null && Math.abs(c) > TUNE_TOL_CENTS;
              const isCur = !done && i === cur && !tuneIdleOut;
              const cls = c === null ? (isCur ? 'now' : 'na') : bad ? 'bad' : 'ok';
              return <div key={i} class={cls} data-testid={`tune-${i}`}><span class="nm">{NAMES[i]}</span><Icon id={c === null ? (isCur ? 'i-mic' : 'i-wait') : bad ? 'i-bad' : 'i-ok'} /><span class="lb num">{c === null ? (isCur ? '듣는 중' : '대기') : fmt(c)}</span></div>;
            })}
          </div>
          {err ? <Banner kind="bad" title="시작하지 못했습니다">{err}</Banner> : null}
          {!done && curOff.length ? (
            <Banner kind="bad" title={`${curOff.map((i) => `${4 - i}번 줄 ${NAMES[i]} ${fmt(cents[i]!)}`).join(', ')}`} testid="tune-off-now">
              ±{TUNE_TOL_CENTS}센트 밖입니다. 튜너로 맞추세요. 나머지 줄은 계속 점검합니다.
              <button type="button" class="btn primary small" onClick={async () => { await stopTune(); onTuner(); }}>튜너 열기</button>
            </Banner>
          ) : null}
          {!done && (tune?.rejected ?? 0) >= 2 ? (
            <Banner kind="unsure" title={`${4 - cur}번 줄 ${NAMES[cur]} 소리로 알아듣지 못했습니다`} testid="tune-far">
              다른 줄을 튕겼거나 줄이 반음 두 개 넘게 어긋난 것 같습니다. 튜너로 먼저 맞추세요.
              <button type="button" class="btn primary small" onClick={async () => { await stopTune(); onTuner(); }}>튜너 열기</button>
            </Banner>
          ) : null}
          {tuneIdleOut ? (
            <Banner kind="info" title="1분 동안 줄 소리가 없어 마이크를 껐습니다" testid="tune-idle">
              <button type="button" class="btn primary small" onClick={() => void startTune()}>다시 점검</button>
            </Banner>
          ) : null}
          {done && off.length ? (
            <Banner kind="bad" title={`${off.map((i) => `${4 - i}번 줄 ${NAMES[i]}`).join(', ')}가 ±${TUNE_TOL_CENTS}센트 밖입니다`} testid="tune-off">
              줄이 어긋나면 제대로 쳐도 '틀림'으로 나올 수 있습니다. 튜너로 맞추고 시작하세요.
              <span class="btns2" style={{ marginTop: '8px' }}>
                <button type="button" class="btn primary" data-testid="tune-open-tuner" onClick={onTuner}>튜너 열기</button>
                <button type="button" class="btn" data-testid="tune-anyway" onClick={() => { setTuneGate('skip'); setPhase('setup'); }}>그냥 시작</button>
              </span>
            </Banner>
          ) : done ? (
            <button type="button" class="btn primary l block" data-testid="tune-go" onClick={() => void begin(0)}><Icon id="i-mic" />연습 시작</button>
          ) : (
            <>
              <Banner kind="info" title={`기준음 ${settings.a4} Hz, ±${TUNE_TOL_CENTS}센트 안이면 통과`}>화면이 알려 주는 줄을 한 번 튕기고 소리가 1초쯤 울리게 두세요. 많이 풀린 줄(반음 두 개 남짓)도 알아듣습니다.</Banner>
              <button type="button" class="btn l block" data-testid="tune-skip" onClick={async () => { await stopTune(); setTuneGate('skip'); setPhase('setup'); }}>점검 건너뛰기</button>
            </>
          )}
        </div>
      </div>
    );
  }

  // ---------- 시작 전 준비(3초) ----------
  if (phase === 'prep' && prep) {
    const pe = prep.plan.events;
    const first = pe[0];
    const firstName = first?.chord ? displayChord(first.chord) : '–';
    const kv = karaokeView(docLines, prep.plan.lineOf, 0, true);
    return (
      <div class="screen practice p-prep" data-testid="practice-prep" data-left={prep.left}>
        <div class="prep-body">
          <p class="prep-title">곧 시작합니다</p>
          <div class="prep-count num" aria-live="assertive" aria-atomic="true"><span data-testid="prep-count" key={prep.left}>{Math.max(prep.left, 1)}</span></div>
          <div class="prep-chord">
            <span class="prep-lbl">첫 코드</span>
            <ChordText display={firstName} />
            <ChordDiagram name={firstName} shape={first?.chord ? bestShape(first.chord) : undefined} size={92} lefty={lefty} />
          </div>
          <p class="prep-hint" data-testid="prep-hint">왼손으로 {firstName} 코드를 미리 잡으세요. 숫자가 끝나면 클릭이 4번 울리고, ‘1’에서 아래로 한 번 칩니다.</p>
          <Karaoke view={kv} />
        </div>
        <div class="prep-btns">
          <button type="button" class="btn primary l" data-testid="prep-skip" onClick={() => setPrep((x) => (x ? { ...x, left: 0 } : x))}>바로 시작</button>
          <button type="button" class="btn l" data-testid="prep-cancel" onClick={cancelPrep}>취소</button>
        </div>
      </div>
    );
  }

  if (phase === 'starting') {
    return (
      <div class="screen practice p-prep" data-testid="practice-starting">
        <div class="prep-body">
          <p class="prep-title">시작!</p>
          <p class="prep-hint">마이크를 켜는 중입니다. 곧 클릭이 4번 울립니다.</p>
        </div>
        <div class="prep-btns one">
          <button type="button" class="btn l" data-testid="start-cancel" onClick={cancelStart}>취소</button>
        </div>
      </div>
    );
  }

  if (phase === 'setup' || phase === 'error') {
    const needCal = cState === 'none' && !skipCal;
    return (
      <div class="screen" data-testid="practice-setup">
        <header class="appbar">
          <button type="button" class="btn ghost" onClick={onBack}><Icon id="i-back" />악보로</button>
          <h1 class="small">연습 준비</h1>
          <span class="appbar-gap" />
        </header>
        <div class="body">
          <p class="prep-song" data-testid="prep-song">{song.title}</p>
          {needCal ? (
            <Banner kind="info" title="보정을 먼저 해 주세요" testid="need-calib">
              약 30초 동안 이 휴대폰 마이크를 맞춥니다. 맞추면 판정이 정확해집니다. 처음이라 그냥 해 보고 싶으면 '보정 없이 시작'을 누르세요.
            </Banner>
          ) : (
            <>
              {cState === 'stale' ? <Banner kind="unsure" title="보정한 지 30일이 지났습니다">판정이 이상하면 설정에서 다시 보정하세요.</Banner> : null}
              {calibration?.latencyMethod === 'tap' ? (
                calibration.latencyTapSource === 'mic' ? (
                  <Banner kind="info" title={`두드림 소리로 잰 소리 지연입니다${errTxt(calibration.latencyErrorMs)}`} testid="tap-calib-note">연주와 같은 길로 쟀지만 사람 손의 흔들림이 조금 섞입니다. 이어폰을 빼고 스피커로 다시 보정하면 더 정확합니다.</Banner>
                ) : (
                  <Banner kind="info" title={`화면 누르기로 잰 소리 지연입니다${errTxt(calibration.latencyErrorMs)}`} testid="tap-calib-note">화면 터치 반응 시간과 사람이 누르는 시간 차이가 섞여 박자(빠름·느림) 판정이 덜 정확할 수 있습니다. 두드림 소리나 스피커(루프백)로 다시 보정하면 더 정확합니다.</Banner>
                )
              ) : calibration?.latencyMethod === 'none' ? (
                <Banner kind="unsure" title="소리 지연을 재지 않은 보정입니다" testid="tap-calib-note">박자(빠름·느림) 판정이 덜 정확합니다. 설정에서 다시 보정하면 나아집니다.</Banner>
              ) : null}
              {cState === 'none' ? <Banner kind="unsure" title="보정 전입니다">기본값으로 판정합니다. 불확실이 많이 나오면 보정하세요.</Banner> : null}
              <div class="set-group">
                <div class="set-row"><span class="lbl">빠르기<small>곡 기본 {song.meta.bpm} BPM의 {Math.round((bpm / song.meta.bpm) * 100)}%</small></span>
                  <Stepper testid="practice-bpm" value={bpm} unit="BPM" min={range.min} max={range.max} step={5} downLabel="느리게" upLabel="빠르게" onChange={setBpm} /></div>
                {rng ? (
                  <div class="set-row" data-testid="practice-range"><span class="lbl">구간 {rangeLabel(rng)} 반복<small>카운트인은 처음 한 번, 반복 사이는 쉬지 않고 이어서</small></span>
                    <Stepper testid="practice-repeats" value={repeats} unit="회" min={REPEAT_MIN} max={REPEAT_MAX} downLabel="반복 줄이기" upLabel="반복 늘리기" onChange={setRepeats} /></div>
                ) : null}
                <div class="set-row"><span class="lbl">시작 전 줄 점검<small>개방현 4줄을 한 번씩 튕겨 ±{TUNE_TOL_CENTS}센트 안인지 봅니다</small></span></div>
                <div class="set-pad">
                  <Seg label="시작 전 줄 점검" value={tuneGate === 'todo' ? 'check' : 'skip'} testid="tune-option"
                    onChange={(v) => setTuneGate(v === 'check' ? 'todo' : 'skip')}
                    options={[{ value: 'check', label: tuneGate === 'ok' ? '통과함' : '점검하기' }, { value: 'skip', label: '건너뛰기' }]} />
                </div>
                <div class="set-row"><span class="lbl">소리 듣는 곳</span></div>
                <div class="set-pad">
                  <Seg label="소리 듣는 곳" value={ear} onChange={setEar} testid="practice-output"
                    options={[{ value: 'speaker', label: '스피커' }, { value: 'earphones', label: '이어폰' }]} />
                </div>
              </div>
              {timingOnlyAt(bpm) ? (
                <Banner kind="unsure" title={`${CHORD_JUDGE_MAX_BPM} BPM보다 빠르면 박자만 판정합니다`} testid="timing-only">
                  빠른 연주에서는 코드와 줄 판정이 부정확해 끕니다. 박자 판정도 느린 곡보다 덜 정확합니다(빠름·느림 경계 근처는 틀릴 수 있음). 코드·줄까지 보려면 {CHORD_JUDGE_MAX_BPM} BPM 이하로 낮추세요.
                </Banner>
              ) : null}
              <Banner kind="info" title="박마다 한 번씩 아래로 치세요">클릭 4번(카운트인) 뒤 시작합니다. 연습 중에는 반주 없이 클릭만 납니다. 이어폰을 쓰면 클릭이 마이크에 섞이지 않아 판정이 더 정확합니다.</Banner>
              {err ? <Banner kind="bad" title="시작하지 못했습니다" testid="practice-error">{err}</Banner> : null}
              {tuneGate === 'ok' ? <p class="foot-note" data-testid="tune-passed">줄 점검을 통과했습니다.</p> : null}
              <button type="button" class="btn primary l block" data-testid="practice-go" onClick={() => void (tuneGate === 'todo' ? startTune() : begin(0))}>
                <Icon id="i-mic" />{tuneGate === 'todo' ? '줄 점검 후 시작' : '시작'}
              </button>
            </>
          )}
        </div>
        {/* 12. 19. 전 화면 점검: 보정 단추는 엄지가 닿는 화면 아래에 고정 */}
        {needCal ? (
          <div class="bottom-cta btns2">
            <button type="button" class="btn primary l" data-testid="go-calib" onClick={onCalibrate}>지금 보정</button>
            <button type="button" class="btn l" data-testid="skip-calib" onClick={() => setSkipCal(true)}>보정 없이 시작</button>
          </div>
        ) : null}
      </div>
    );
  }

  // ---------- 결과 ----------
  if (phase === 'result' || phase === 'paused') {
    const s = summarizeJudgments(all);
    const bars = barVerdicts(all, plan.barCount);
    // 검토 중2: 구간 연습 결과는 곡 전체 기록과 비교하지 않는다(몇 번째·좋아진 점도 넘기지 않음)
    const prev = rp ? undefined : previousOf(history, song.id, startedAt.current);
    const tOnly = timingOnlyAt(runBpm);
    const rec = songRecordOf(history, song.id, startedAt.current, tOnly);
    const fb = practiceFeedback(all, { display: displayChord, timingOnly: tOnly, previous: comparableSummary(prev),
      record: rp ? undefined : { nth: rec.nth, best: rec.best ? { label: rec.best.label, pct: rec.best.pct, date: shortDate(rec.best.at) } : null } });
    return (
      <div class="screen" data-testid="practice-result" data-saved={saved ? '1' : '0'} data-cal={calUsed.current}>
        <header class="appbar">
          <button type="button" class="btn ghost" onClick={onBack}><Icon id="i-back" />악보로</button>
          <span class="muted">{song.title}, {runBpm} BPM</span>
        </header>
        <div class="body">
          {phase === 'paused' ? (
            <Banner kind="info" icon="i-pause" title="8박 동안 소리가 없어 멈췄습니다" testid="auto-paused">
              <button type="button" class="btn primary small" data-testid="resume" onClick={() => void begin(pausedAt)}>
                {rp ? `${barOfLinear(rp, pausedAt).bar}마디부터 이어서 하기(${barOfLinear(rp, pausedAt).lap}회째)` : `${pausedAt + 1}마디부터 이어서 하기`}</button>
            </Banner>
          ) : null}
          <h1 class="song-title">연습 결과</h1>
          {firstFinish ? <p class="res-finish" data-testid="res-first-finish">'{song.title}'{eulReul(song.title)} 처음으로 끝까지 쳤습니다. '끝까지 쳐 본 곡'에 넣었습니다.</p> : null}
          {(() => {
            return (
              <section class={`res-feedback tone-${fb.tone}`} data-testid="res-feedback" data-tone={fb.tone}>
                <p class="fb-head">{fb.headline}</p>
                {fb.progress ? <p class="fb-progress" data-testid="res-progress">{fb.progress}</p> : null}
                <div class="fb-sub">{fb.tone === 'great' && fb.points.length === 1 ? '다음 도전' : '이것만 더 해 보세요'}</div>
                <ol class="fb-points">{fb.points.map((t, i) => <li key={i}>{t}</li>)}</ol>
              </section>
            );
          })()}
          {rp ? (
            <p class="rg-info" data-testid="res-range"><span class="tag strong">구간 {rangeLabel(rp.range)}</span><span class="tag">{rp.repeats}회 반복</span></p>
          ) : null}
          <div class="metrics">
            <div class="metric"><div class="k">코드 일치<small>{timingOnlyAt(runBpm) ? `${CHORD_JUDGE_MAX_BPM} BPM보다 빨라 박자만 판정했습니다` : `${s.chord.match + s.chord.mismatch}번 중 ${s.chord.match}번${s.chord.uncertain ? `, 불확실 ${s.chord.uncertain}번은 제외` : ''}`}</small></div>
              <div class="v num" data-testid="res-chord">{s.chord.rate === null ? '–' : `${Math.round(s.chord.rate * 100)}%`}</div></div>
            <div class="metric"><div class="k">박자 정확<small>±{TIMING_TOL_MS}ms 안, {all.length}박 중 {s.timing.ok}박 (빠름 {s.timing.early}, 느림 {s.timing.late}, 놓침 {s.timing.missed})</small></div>
              <div class="v num" data-testid="res-timing">{s.timing.rate === null ? '–' : `${Math.round(s.timing.rate * 100)}%`}</div></div>
          </div>
          <div class="h3">자주 안 울린 줄</div>
          {s.weak.length ? (
            <div class="weak-list" data-testid="res-weak">
              {s.weak.map((w) => (
                <div key={w.stringIdx} data-string={4 - w.stringIdx}><span class="pill-str">{NAMES[w.stringIdx]}</span>{4 - w.stringIdx}번 줄
                  {w.count ? <span class="cnt num bad">{w.count}번</span> : null}
                  {w.medium ? <small class="muted" style={w.count ? undefined : { marginLeft: 'auto' }}>{w.count ? `(+약한 판정 ${w.medium})` : `약한 판정 ${w.medium}번`}</small> : null}</div>
              ))}
            </div>
          ) : <p class="foot-note" data-testid="res-weak-none">안 울린 줄이 없었습니다.</p>}
          {s.undetermined ? <p class="foot-note">F, Am처럼 4번 줄과 1번 줄이 같은 음인 코드는 어느 줄인지 구분할 수 없어 따로 셉니다({s.undetermined}번).</p> : null}
          <details class="res-more" data-testid="res-more">
            <summary>마디별 자세히 보기<small>{(() => { const k = bars.filter((b, i) => b === 'bad' && !(rp && (i < rp.range[0] - 1 || i > rp.range[1] - 1))).length; return k ? `다시 볼 마디 ${k}개` : '모든 마디 통과'; })()}</small></summary>
          <div class="h3">마디별 (누르면 그 마디부터 다시)</div>
          <div class="bar-cells num" data-testid="res-bars">
            {bars.map((b, i) => (rp && (i < rp.range[0] - 1 || i > rp.range[1] - 1) ? null : (
              // 구간 연습이면 구간 마디만, 누르면 첫 바퀴의 그 마디부터(펼친 마디 = i − 구간 시작)
              <button type="button" key={i} class={`bar-cell ${BAR_VIEW[b].cls}`} data-verdict={b} onClick={() => void begin(rp ? i - (rp.range[0] - 1) : i)}>
                <span class="bn">{i + 1}마디</span><Icon id={BAR_VIEW[b].icon} />{BAR_VIEW[b].text}
              </button>
            )))}
          </div>
          <ol class="rec-list" data-testid="res-detail" aria-label="박별 판정">
            {all.map((j) => (
              <li key={j.beat} data-beat={j.beat} data-offset={j.onsetOffsetMs === null ? '' : j.onsetOffsetMs.toFixed(1)} data-chord={j.chord ?? ''} data-timing={j.timing}
                data-muted={j.strings.map((v, i) => (v === 'muted' && j.stringConf[i] === 'high' && j.chord !== 'mismatch' ? 4 - i : 0)).filter(Boolean).join(',')}>
                {(j.bar ?? 0) + 1}마디 {(j.beat % plan.beatsPerBar) + 1}박 {j.expected ? displayChord(j.expected) : '–'}: {chordVerdictView(j).text}, {timingView(j).text}
              </li>
            ))}
          </ol>
          </details>
          {saved ? <p class="foot-note" data-testid="res-saved">연습 기록을 이 기기에 저장했습니다.</p> : null}
          {saved ? resultExtra : null}
          {phase === 'result' ? (
            <ResultShare key={sessionId.current} input={{
              title: song.title, date: shortDate(startedAt.current), durationSec: playedSec.current, improved: fb.improved, lessonTitle,
              chordPct: tOnly || s.chord.rate === null ? null : Math.round(s.chord.rate * 100),
              timingPct: s.timing.rate === null ? null : Math.round(s.timing.rate * 100),
              hardBars: bars.map((b, i) => (b === 'bad' && !(rp && (i < rp.range[0] - 1 || i > rp.range[1] - 1)) ? i + 1 : 0)).filter(Boolean),
              hardChord: tOnly ? null : worstChord(all),
            }} />
          ) : null}
        </div>
        <div class="actions">
          <button type="button" class="btn l" onClick={() => { const t = Math.max(range.min, Math.round(bpm * 0.9)); setBpm(t); void begin(0, t); }}>느리게 다시</button>
          <button type="button" class="btn primary l" data-testid="again" onClick={() => void begin(0)}><Icon id="i-restart" />다시 연습</button>
        </div>
      </div>
    );
  }

  // ---------- 진행 중 ----------
  const ev = plan.events;
  const idx = Math.max(0, Math.min(ev.length - 1, beat));
  const countIn = beat < 0;
  const cur = ev[idx];
  let nextIdx = idx + 1;
  while (nextIdx < ev.length && ev[nextIdx]!.chord === cur?.chord) nextIdx++;
  const next = ev[nextIdx];
  const inBar = countIn ? 4 + beat : idx % plan.beatsPerBar;
  const absBar = (cur?.bar ?? 0) + 1;
  const recent = all.filter((j) => j.beat < (last?.beat ?? -1)).slice(-4);
  const curName = cur?.chord ? displayChord(cur.chord) : '–';
  const kview = karaokeView(docLines, plan.lineOf, idx, countIn);
  return (
    <div class="screen practice" data-testid="practice-run" data-beat={beat} data-wake={wake}>
      <div class="p-top">
        <button type="button" class="btn stop" data-testid="practice-stop" onClick={() => void stop('user')}><Icon id="i-stop" />그만</button>
        <span class="grow num">마디 {absBar} / {plan.barCount}</span>
        {rp ? <span class="tag num" data-testid="run-lap">구간 {rangeLabel(rp.range)} · {lapOf(rp, Math.max(0, idx) + rp.offsetBeats)}/{rp.repeats}회</span> : null}
        <span class="tag num">{runBpm} BPM ({Math.round((runBpm / song.meta.bpm) * 100)}%){timingOnlyAt(runBpm) ? ' · 박자만' : ''}</span>
      </div>
      <div class="beats num" style={{ '--bpb': countIn ? 4 : plan.beatsPerBar } as Record<string, string | number>} aria-label="박">
        {Array.from({ length: countIn ? 4 : plan.beatsPerBar }, (_, i) => (
          <span key={i} class={i < inBar ? 'done' : i === inBar ? 'now' : ''}>{countIn ? 4 - i : i + 1}</span>
        ))}
      </div>
      {/* 대표 지적(12. 18.): 다음 줄이 맨 아래에 있어 눈을 크게 옮겨야 함 → 박 표시 바로 아래, 코드 그림 위로 */}
      <Karaoke view={kview} beatsPerBar={plan.beatsPerBar} />
      <div class="p-chord p-chord-row">
        <ChordText display={curName} class={curName.length > 3 ? 'long' : undefined} />
        <ChordDiagram name={curName} shape={cur?.chord ? bestShape(cur.chord) : undefined} size={104} lefty={lefty} />
        <div class="p-next" data-testid="p-next"><span class="lbl">다음</span>{next?.chord ? <ChordText display={displayChord(next.chord)} /> : <span>–</span>}
          {next ? <span class="lbl num">{nextIdx - Math.max(idx, 0)}박 뒤</span> : null}</div>
      </div>
      {noisy || err || wake === 'unsupported' || wake === 'denied' ? (
        <div class="p-banners">
          <WakeNotice state={wake} />
          {noisy ? <Banner kind="unsure" title="주변이 시끄럽습니다" testid="noisy">판정이 불확실로 나올 수 있습니다. 조용한 곳으로 옮기거나 이어폰을 쓰세요.</Banner> : null}
          {err ? <Banner kind="bad" title="마이크 문제" >{err}</Banner> : null}
        </div>
      ) : null}
      <div class="verdict" aria-live="polite" data-testid="verdict">
        {countIn || !last ? (
          <div class="head">
            <span class="ready">{countIn ? '준비' : '듣는 중'}</span>
            {countIn ? <span class="ready-hint" data-testid="countin-hint">클릭 {-beat}번 뒤 ‘1’에서 {curName} 코드를 아래로 한 번 치세요</span> : null}
          </div>
        ) : (
          <>
            <div class="head">
              <span class={`jd ${chordVerdictView(last).cls}`} data-testid="verdict-chord"><Icon id={chordVerdictView(last).icon} />{chordVerdictView(last).text}</span>
              <span class={`timing ${timingView(last).cls}`}><Icon id={timingView(last).icon} />{timingView(last).text}</span>
            </div>
            <div class="strs" aria-hidden="false">
              {[0, 1, 2, 3].map((i) => { const v = stringView(last, i); return <div key={i} class={v.cls}><span class="nm">{NAMES[i]}</span><Icon id={v.icon} /><span class="lb">{v.text}</span></div>; })}
            </div>
          </>
        )}
      </div>
      {!countIn && absBar <= 2 && !rp ? <p class="run-hint" data-testid="run-hint">박마다 아래로 한 번. 위 칸은 방금 친 코드(맞음·틀림)와 박자(빠름·느림), 줄마다 울렸는지를 보여 줍니다.</p> : null}
      <div class="recent" aria-label="지난 판정 4개">
        {recent.map((j) => { const v = chordVerdictView(j); return <div key={j.beat} class={v.cls}><Icon id={v.icon} /><span><span class="cnm">{j.expected ? displayChord(j.expected) : '–'}</span>{v.text}</span></div>; })}
      </div>
    </div>
  );
}

/**
 * 노래방식 가사: 지금 줄(지금 칠 코드 칸 강조) + 다음 줄. 대표 요청 12. 18.
 * 다음 줄이 한 마디 안으로 다가오면 다음 줄을 진하게 하고 '곧 다음 줄' 표시(노래방의 다음 소절 예고처럼).
 */
function Karaoke({ view, beatsPerBar = 4 }: { view: KaraokeView; beatsPerBar?: number }) {
  const row = (l: KaraokeLine, on: number) => l.parts.map((p, i) => (
    <span key={i} class={`k-part${i === on ? ' on' : ''}${i < on ? ' past' : ''}`}>
      <b class="k-chord">{p.chord ? <ChordText display={displayChord(p.chord)} /> : '\u00a0'}</b>
      <span class="k-text">{p.text || '\u00a0'}</span>
    </span>
  ));
  const soon = view.on >= 0 && view.toNext !== null && view.toNext <= beatsPerBar;
  return (
    <div class={`p-karaoke${soon ? ' soon' : ''}`} data-testid="karaoke" data-soon={soon ? '1' : '0'}>
      {view.now ? <div class="k-line now" data-testid="karaoke-now" data-on={view.on}>{row(view.now, view.on)}</div> : null}
      {view.next ? (
        <div class="k-line next" data-testid="karaoke-next">
          <span class="k-lbl">{soon ? <>곧 다음 줄 <b class="num">{view.toNext}박</b></> : '다음 줄'}</span>{row(view.next, -1)}
        </div>
      ) : view.now ? <div class="k-line next k-end"><span class="k-lbl">마지막 줄</span></div> : null}
    </div>
  );
}

/** 가장 많이 틀린 코드(2번 이상), 없으면 null */
function worstChord(list: readonly Judgment[]): string | null {
  const miss = new Map<string, number>();
  for (const j of list) if (j.chord === 'mismatch' && j.expected) miss.set(j.expected, (miss.get(j.expected) ?? 0) + 1);
  const w = [...miss.entries()].sort((a, b) => b[1] - a[1])[0];
  return w && w[1] >= 2 ? displayChord(w[0]) : null;
}

/** 리텐션 1차 ④: 결과를 선생님께 보내기(단추 하나, 누르면 미리보기·고르기·보내기). 고른 값은 기기에 기억 */
function ResultShare({ input }: { input: ResultShareInput }) {
  const [open, setOpen] = useState(false);
  const [opts, setOpts] = useState<ResultShareOpts>(() => { try { return normalizeShareOpts(JSON.parse(localStorage.getItem(RESULT_SHARE_OPTS_KEY) ?? 'null')); } catch { return normalizeShareOpts(null); } });
  const [msg, setMsg] = useState('');
  const text = resultShareText(input, opts);
  const set = (o: ResultShareOpts) => { setOpts(o); try { localStorage.setItem(RESULT_SHARE_OPTS_KEY, JSON.stringify(o)); } catch { /* 저장 못 해도 이번엔 적용 */ } };
  if (!open) return <button type="button" class="btn res-share-open" data-testid="result-share-open" onClick={() => setOpen(true)}><Icon id="i-up" />선생님께 보내기</button>;
  return (
    <section class="sec-card res-share" data-testid="result-share">
      <h2>선생님께 보내기</h2>
      <pre class="res-share-text" data-testid="result-share-text">{text}</pre>
      <label class="res-share-chk"><input type="checkbox" data-testid="result-share-score" checked={opts.score} onChange={(e) => set({ ...opts, score: (e.target as HTMLInputElement).checked })} />점수도 넣기</label>
      <label class="res-share-chk"><input type="checkbox" data-testid="result-share-hard" checked={opts.hard} onChange={(e) => set({ ...opts, hard: (e.target as HTMLInputElement).checked })} />어려웠던 곳도 넣기</label>
      <div class="btns2">
        <button type="button" class="btn primary" data-testid="result-share-send" onClick={async () => {
          const r = await shareText(text);
          if (r === 'shared' || r === 'copied') track('result-share');
          setMsg(r === 'copied' ? '글을 복사했습니다. 카카오톡 대화창에 붙여 넣으세요.' : r === 'failed' ? '보내지 못했습니다. 글을 길게 눌러 복사하세요.' : r === 'shared' ? '보냈습니다.' : '');
        }}>보내기</button>
        <button type="button" class="btn" onClick={() => { setOpen(false); setMsg(''); }}>닫기</button>
      </div>
      {msg ? <p class="foot-note" data-testid="result-share-msg" role="status">{msg}</p> : null}
      <p class="foot-note">받는 사람은 휴대폰 공유 창에서 고릅니다. 녹음과 이름은 보내지 않습니다.</p>
    </section>
  );
}

/** 제목 뒤 조사: 받침 있는 한글로 끝나면 '을', 그 밖(받침 없음·영문 등)은 '를' */
function eulReul(t: string): string {
  const c = t.trim().charCodeAt(t.trim().length - 1);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? '을' : '를';
}

/** '12. 3.' (기기 현지 날짜) */
function shortDate(ts: number): string { const d = new Date(ts); return `${d.getMonth() + 1}. ${d.getDate()}.`; }

function errTxt(ms: number | undefined): string {
  return ms != null && Number.isFinite(ms) ? ` (예상 오차 ±${Math.round(ms)}ms)` : '';
}
