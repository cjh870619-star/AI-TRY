/**
 * 기기 보정(11_plan 1.8, 시안 12): ① 조용히 2초 → ② 개방현 4줄 각 2회 → ③ 소리 지연(스피커 클릭 루프백, 실패하면 탭) → 저장.
 * 탭(3차): 클릭 0.6초 간격 최대 32번, 탭마다 개발팀 D evaluateTapCalibration으로 확정·계속·다시.
 * 탭은 기본으로 '마이크로 들린 두드림'(책상·몸통)으로 받고(화면 터치 지연이 섞이지 않음), 화면 누르기는 대체 수단.
 * 3번 연속 다시면 '루프백 다시 시도' 또는 '보정 없이 진행'을 고른다.
 * 분석은 eval.worker(CalibRecorder + D 엔진). 화면은 상태만 그린다.
 */
import { currentPlatform, micDeniedText } from './device.ts';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { AppSettings, Calibration } from '../store/types.ts';
import type { EvalCalibration, TapCalibrationResult } from '../dsp/eval/index.ts';
import { TapRun, TAP_RETRY_LIMIT, tapProgress } from '../practice/tap-cal.ts';
import type { CalibStatus } from '../practice/calib-recorder.ts';
import { EvalMic, clickTemplate, newAudioContext, scheduleClicks } from '../practice/eval-mic.ts';
import { fromEval } from '../practice/calibration-pick.ts';
import { newId } from './import-receive.ts';
import { Banner, Seg } from './Common.tsx';
import { Icon } from './Icons.tsx';
import { useScreenWake, WakeNotice } from './useScreenWake.tsx';

type Phase = 'intro' | 'quiet' | 'strings' | 'latency' | 'tap' | 'saving' | 'done' | 'error';
const NAMES = ['G', 'C', 'E', 'A'];
const CLICKS = 8; // 루프백 클릭 수
type TapMode = 'mic' | 'screen';
type TapState = 'idle' | 'running' | 'retry';

export function CalibrationScreen({ settings, onSave, onClose, onTuner }: {
  settings: AppSettings; onSave: (c: Calibration) => Promise<void>; onClose: () => void; onTuner: () => void;
}) {
  const [phase, setPhase] = useState<Phase>('intro');
  const [st, setSt] = useState<CalibStatus | null>(null);
  const [err, setErr] = useState('');
  const [tapMode, setTapMode] = useState<TapMode>('mic');
  const [tapState, setTapState] = useState<TapState>('idle');
  const [tapRes, setTapRes] = useState<TapCalibrationResult | null>(null);
  const [taps, setTaps] = useState(0);
  const [retries, setRetries] = useState(0);
  const [latPref, setLatPref] = useState<'auto' | 'tap'>('auto');
  const [loopFailed, setLoopFailed] = useState(false);
  const latPrefRef = useRef(latPref);
  latPrefRef.current = latPref;
  const [result, setResult] = useState<Calibration | null>(null);
  const mic = useRef<EvalMic | null>(null);
  const ctx = useRef<AudioContext | null>(null);
  const run = useRef<TapRun | null>(null);
  const runMode = useRef<TapMode>('mic');
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const retriesRef = useRef(0);
  const wake = useScreenWake(phase === 'quiet' || phase === 'strings' || phase === 'latency' || phase === 'tap' || phase === 'saving');
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  useEffect(() => () => { void stopAll(); }, []);

  async function stopAll() {
    stopRun();
    await mic.current?.stop();
    mic.current = null;
    if (ctx.current && ctx.current.state !== 'closed') await ctx.current.close().catch(() => undefined);
    ctx.current = null;
  }

  async function start() {
    setErr('');
    const c = newAudioContext();
    ctx.current = c;
    const m = new EvalMic(c, (s) => {
      if (s === 'denied') { setErr(micDeniedText(currentPlatform())); setPhase('error'); }
    });
    mic.current = m;
    m.on((msg) => {
      if (msg.type === 'taps') { if (runMode.current === 'mic') for (const t of msg.times) tapAt(t); return; }
      if (msg.type !== 'calibStatus') return;
      setSt(msg.status);
      const p = phaseRef.current;
      if (p === 'quiet' && msg.status.quietDone) setPhase('strings');
      if ((p === 'quiet' || p === 'strings') && msg.status.quietDone && msg.status.strings.every((x) => x.done)) void latency();
    });
    setPhase('quiet');
    try {
      await m.start('calib', settings.tuning, settings.a4);
    } catch (e) {
      if (phaseRef.current !== 'error') { setErr(`소리 입력을 시작하지 못했습니다. ${(e as Error)?.message ?? ''}`); setPhase('error'); }
      await stopAll();
    }
  }

  async function latency(again = false) {
    if (phaseRef.current === 'latency' || (phaseRef.current === 'tap' && !again)) return;
    if (!again && latPrefRef.current === 'tap') { setPhase('tap'); phaseRef.current = 'tap'; setTapState('idle'); return; }
    setPhase('latency');
    phaseRef.current = 'latency';
    const c = ctx.current!, m = mic.current!;
    const tpl = clickTemplate(c.sampleRate);
    const t0 = c.currentTime + 0.4;
    const times = Array.from({ length: CLICKS }, (_, i) => t0 + i * 0.5);
    scheduleClicks(c, tpl, times);
    await new Promise((r) => setTimeout(r, (times[CLICKS - 1]! - c.currentTime + 0.7) * 1000));
    const p = m.wait('latency');
    m.post({ type: 'loopback', template: tpl, clickTimes: times });
    const r = (await p).result;
    if (r.ok) await finish({ latencyMs: r.latencyMs, method: 'loopback' });
    else { setLoopFailed(true); setPhase('tap'); phaseRef.current = 'tap'; setTapState(again ? 'retry' : 'idle'); }
  }

  function stopRun() {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    run.current?.stop();
    if (runMode.current === 'mic') mic.current?.post({ type: 'micTap', on: false });
  }

  function startTaps() {
    const c = ctx.current!;
    const r = new TapRun(c.currentTime + 1.0);
    run.current = r;
    runMode.current = tapMode;
    setTaps(0);
    setTapRes(null);
    setTapState('running');
    (window as unknown as { __ukeDebug?: unknown }).__ukeDebug = { ctx: c, clickTimes: r.clickTimes };
    const tpl = clickTemplate(c.sampleRate);
    if (tapMode === 'mic') mic.current?.post({ type: 'micTap', on: true });
    const tick = () => {
      if (run.current !== r || r.done) return;
      const due = r.due(c.currentTime, 0.35);
      if (due.length) scheduleClicks(c, tpl, due);
      if (c.currentTime > r.endTime) endRun(r.finish());
    };
    tick();
    timer.current = setInterval(tick, 100);
  }

  /** 탭 하나(마이크 두드림 시각 또는 화면 터치 시각, AudioContext 초) */
  function tapAt(t: number) {
    const r = run.current;
    if (!r || r.done) return;
    const res = r.tap(t);
    setTaps(r.taps.length);
    setTapRes(res);
    if (res.status !== 'more') endRun(res);
  }

  function endRun(res: TapCalibrationResult) {
    const mode = runMode.current;
    stopRun();
    run.current = null;
    setTapRes(res);
    if (res.status === 'ok') {
      retriesRef.current = 0;
      setRetries(0);
      setTapState('idle');
      void finish({ latencyMs: Math.max(0, res.latencyMs), method: 'tap' }, { source: mode, errorMs: res.expectedErrorMs });
    } else {
      retriesRef.current += 1;
      setRetries(retriesRef.current);
      setTapState('retry');
    }
  }

  /** 사용자가 멈춤(다시 횟수에 넣지 않음) */
  function cancelRun() {
    stopRun();
    run.current = null;
    setTapState('idle');
  }

  function onScreenTap() {
    const c = ctx.current;
    if (!c || runMode.current !== 'screen') return;
    tapAt(c.currentTime);
  }

  async function finish(lat: { latencyMs: number; method: 'loopback' | 'tap' | 'none' }, tap?: { source: TapMode; errorMs: number }) {
    setPhase('saving');
    const m = mic.current!;
    const p = m.wait('calibration');
    m.post({ type: 'build', latency: lat });
    const cal: EvalCalibration | null = (await p).calibration;
    await stopAll();
    if (!cal) { setErr('보정값을 만들지 못했습니다. 다시 시도하세요.'); setPhase('error'); return; }
    const rec: Calibration = fromEval(cal, newId(), Date.now());
    if (tap) { rec.latencyTapSource = tap.source; rec.latencyErrorMs = Math.round(tap.errorMs * 10) / 10; }
    try {
      await onSave(rec);
      setResult(rec);
      setPhase('done');
    } catch {
      setErr('보정 기록을 저장하지 못했습니다.');
      setPhase('error');
    }
  }

  const strings = st?.strings ?? [0, 1, 2, 3].map(() => ({ plucks: [], cents: null, needsTuning: false, done: false }));
  const cur = strings.findIndex((s) => !s.done);
  const stepIdx = phase === 'quiet' || phase === 'intro' ? 0 : phase === 'strings' ? 1 : 2;
  const say = phase === 'intro' ? '조용한 곳에서 약 30초 걸립니다'
    : phase === 'quiet' ? '2초 동안 조용히 기다려 주세요'
      : phase === 'strings' && cur >= 0 ? `${4 - cur}번 줄 ${NAMES[cur]}를 ${strings[cur]!.plucks.length ? '한 번 더' : '한 번'} 튕기세요`
        : phase === 'latency' ? '클릭 소리를 듣는 중입니다. 조용히 기다려 주세요'
          : phase === 'tap' ? (tapMode === 'mic' ? '클릭 소리에 맞춰 책상이나 우쿨렐레 몸통을 톡톡 두드리세요' : '클릭 소리에 맞춰 아래 칸을 누르세요')
            : phase === 'saving' ? '저장하는 중입니다' : phase === 'done' ? '보정을 마쳤습니다' : '보정을 마치지 못했습니다';
  const level = st?.levelDb ?? -100;
  const pct = (db: number) => `${Math.max(0, Math.min(100, ((db + 90) / 90) * 100)).toFixed(0)}%`;

  return (
    <div class="screen" data-testid="calib-screen" data-phase={phase} data-wake={wake}>
      <header class="appbar">
        <button type="button" class="btn ghost" onClick={async () => { await stopAll(); onClose(); }}>{phase === 'done' ? '닫기' : '취소'}</button>
        <h1 class="small">기기 보정</h1>
        <span class="appbar-gap" />
      </header>
      <div class="body">
        <div class="steps">
          {['조용히', '개방현', '소리 지연'].map((t, i) => (
            <div key={t} class={phase === 'done' || i < stepIdx ? 'done' : i === stepIdx ? 'now' : ''}>{i + 1}단계<b>{t}</b></div>
          ))}
        </div>
        <p class="cal-say" data-testid="calib-say" aria-live="polite">{say}</p>
        <WakeNotice state={wake} />

        {phase === 'intro' ? (
          <>
            <Banner kind="info" title="보정하면 판정이 정확해집니다">이 기기 마이크에 맞춰 조용할 때 소리, 줄마다 소리, 스피커에서 마이크까지 걸리는 시간을 잽니다. 튜너로 줄을 먼저 맞춘 뒤 시작하세요.</Banner>
            <div class="set-row"><span class="lbl">소리 지연 재는 방법<small>자동은 스피커 클릭을 마이크로 되받고, 안 되면 탭으로 넘어갑니다</small></span></div>
            <Seg label="소리 지연 재는 방법" value={latPref} onChange={setLatPref} testid="latency-method"
              options={[{ value: 'auto', label: '자동(권장)' }, { value: 'tap', label: '탭으로 재기' }]} />
            <button type="button" class="btn primary l block" data-testid="calib-start" onClick={() => void start()}><Icon id="i-mic" />보정 시작</button>
          </>
        ) : null}

        {phase === 'quiet' || phase === 'strings' || phase === 'latency' ? (
          <>
            <div class="cal-strings" aria-label="줄별 진행">
              {strings.map((s, i) => {
                const kind: CalKind = s.done ? 'ok' : s.needsTuning ? 'bad' : phase === 'strings' && i === cur ? 'now' : 'na';
                const lb = s.done ? '2번 완료' : s.needsTuning ? '어긋남' : phase === 'strings' && i === cur ? `${s.plucks.length} / 2` : '대기';
                return <CalCell key={i} i={i} name={NAMES[i]!} kind={kind} label={lb} done={s.done} />;
              })}
            </div>
            <div>
              <div class="field-row"><b>입력 크기</b><span class="muted num">{level > -100 ? `${Math.round(level)} dBFS` : '–'}</span></div>
              <div class="meter"><i style={{ width: pct(level) }} />{st?.noiseDb != null ? <b style={{ left: pct(st.noiseDb) }} title="잡음 바닥" /> : null}</div>
              <p class="foot-note">기준선은 방금 잰 조용할 때 소리 크기입니다.</p>
            </div>
            {st?.quietNoisy ? <Banner kind="unsure" title="주변이 조금 시끄럽습니다">가장 조용했던 2초로 쟀습니다. 판정이 불확실로 나오면 조용한 곳에서 다시 보정하세요.</Banner> : null}
            {cur >= 0 && strings[cur]!.needsTuning ? (
              <Banner kind="bad" title={`${4 - cur}번 줄 ${NAMES[cur]}가 50센트 넘게 어긋났습니다`} testid="calib-tune">
                튜너로 먼저 맞추세요.
                <button type="button" class="btn primary small" onClick={async () => { await stopAll(); onTuner(); }}>튜너 열기</button>
              </Banner>
            ) : (st?.strayPlucks ?? 0) >= 3 && phase === 'strings' ? (
              <Banner kind="info" title={`${4 - cur}번 줄 ${NAMES[cur]}만 튕기세요`}>다른 줄 소리이거나 반음 넘게 어긋난 소리는 세지 않습니다.</Banner>
            ) : (
              <Banner kind="info" title="한 줄씩 천천히">튕긴 뒤 소리가 1초쯤 울리도록 두세요. 50센트 넘게 어긋난 줄은 튜너로 맞추라고 알려드립니다.</Banner>
            )}
            {phase === 'strings' && cur >= 0 ? (
              <button type="button" class="btn l block" onClick={() => mic.current?.post({ type: 'resetString', index: cur })}>이 줄 다시 하기</button>
            ) : null}
          </>
        ) : null}

        {phase === 'tap' ? (
          <div data-testid="tap-panel" data-tap-mode={tapMode} data-tap-state={tapState} data-retries={retries} data-taps={taps}>
            {!loopFailed ? null : <Banner kind="unsure" title="스피커 소리를 마이크로 듣지 못했습니다">이어폰을 쓰거나 소리가 작으면 그렇습니다. 대신 클릭 소리에 맞춰 두드리거나 화면을 누르면 지연을 잽니다.</Banner>}
            {tapState !== 'running' ? (
              <Seg label="탭 받는 방법" value={tapMode} onChange={setTapMode} testid="tap-mode"
                options={[{ value: 'mic', label: '두드림 소리(권장)' }, { value: 'screen', label: '화면 누르기' }]} />
            ) : null}
            <p class="foot-note">{tapMode === 'mic'
              ? '마이크가 두드림 소리를 듣습니다. 연주할 때와 같은 길(스피커 → 귀 → 손 → 마이크)이라 가장 정확합니다. 휴대폰을 책상에 두고 옆을 손가락으로 톡 두드리세요.'
              : '화면 누르기는 화면 터치 반응 시간이 섞여 두드림보다 덜 정확할 수 있습니다. 조용히 두드릴 수 없을 때 쓰세요.'}</p>
            {tapState === 'running' ? (
              <>
                <div class="field-row"><b>맞춘 탭</b><span class="num" data-testid="tap-progress">{tapRes ? tapProgress(tapRes) : `0 / 8`}</span></div>
                {tapRes?.reason ? <p class="foot-note" role="status" data-testid="tap-reason">{tapRes.reason}</p> : null}
                {tapMode === 'screen' ? (
                  <button type="button" class="btn l block tap-pad" data-testid="tap-pad" onPointerDown={onScreenTap}>여기를 누르세요 <span class="num">{taps}</span></button>
                ) : (
                  <div class="tap-listen" data-testid="tap-listen"><Icon id="i-mic" />두드림을 듣는 중 <span class="num">{taps}번</span></div>
                )}
                <button type="button" class="btn ghost block" data-testid="tap-stop" onClick={cancelRun}>멈추기</button>
              </>
            ) : null}
            {tapState === 'retry' && tapRes?.reason ? (
              <Banner kind="bad" title="다시 재야 합니다" testid="tap-retry">{tapRes.reason}</Banner>
            ) : null}
            {tapState === 'retry' && retries >= TAP_RETRY_LIMIT ? (
              <Banner kind="unsure" title={`${retries}번 연속으로 재지 못했습니다`} testid="tap-choice">
                스피커 소리를 키우고 이어폰을 뺀 뒤 루프백(스피커 클릭을 마이크로 되받기)을 다시 해 보거나, 보정 없이 진행할 수 있습니다. 보정 없이 진행하면 박자(빠름·느림) 판정이 덜 정확합니다.
                <button type="button" class="btn primary small" data-testid="tap-loopback" onClick={() => void latency(true)}>루프백 다시 시도</button>
                <button type="button" class="btn small" data-testid="tap-skip" onClick={() => void finish({ latencyMs: 0, method: 'none' })}>보정 없이 진행</button>
              </Banner>
            ) : null}
            {tapState !== 'running' ? (
              <button type="button" class="btn primary l block" data-testid={tapState === 'retry' ? 'tap-again' : 'tap-begin'} onClick={startTaps}>
                {tapState === 'retry' ? '다시' : '탭 측정 시작'}
              </button>
            ) : null}
          </div>
        ) : null}

        {phase === 'done' && result ? (
          <div class="metrics" data-testid="calib-done">
            <div class="metric"><div class="k">소리 지연<small>{latencyHow(result)}</small></div><div class="v num" data-testid="calib-latency">{Math.round(result.latencyMs)}ms</div></div>
            <div class="metric"><div class="k">조용할 때 소리</div><div class="v num">{Math.round(result.noiseRmsDb)} dBFS</div></div>
            <div class="metric"><div class="k">줄 음높이<small>기준음 {result.a4} Hz에서 어긋난 정도</small></div><div class="v num" style={{ fontSize: '18px' }}>
              {result.strings.map((s, i) => `${NAMES[i]} ${fmtCents(s.f0, i, settings)}`).join(' · ')}</div></div>
          </div>
        ) : null}
        {phase === 'done' ? <button type="button" class="btn primary l block" data-testid="calib-finish" onClick={onClose}>완료</button> : null}
        {phase === 'error' ? (
          <>
            <Banner kind="bad" title="보정을 마치지 못했습니다" testid="calib-error">{err}</Banner>
            <button type="button" class="btn primary l block" onClick={() => setPhase('intro')}>다시 시도</button>
          </>
        ) : null}
      </div>
    </div>
  );
}

type CalKind = 'ok' | 'bad' | 'now' | 'na';
const CAL_ICON: Record<CalKind, string> = { ok: 'i-ok', bad: 'i-bad', now: 'i-mic', na: 'i-wait' };
/** 보정 줄별 판정 칸(7차 D2-1): 판정 클래스 + 모양 아이콘 + 글자. 스타일별 모양은 styles/tuner.css */
export function CalCell({ i, name, kind, label, done }: { i: number; name: string; kind: CalKind; label: string; done: boolean }) {
  return <div class={`cal-cell ${kind}`} data-testid={`calib-string-${i}`} data-done={done ? '1' : '0'}><span class="nm">{name}</span><Icon id={CAL_ICON[kind]} /><span class="lb">{label}</span></div>;
}

export function latencyHow(c: Pick<Calibration, 'latencyMethod' | 'latencyTapSource' | 'latencyErrorMs'>): string {
  if (c.latencyMethod === 'loopback') return '스피커 클릭을 마이크로 되받아 잼';
  if (c.latencyMethod === 'none') return '재지 않음 — 박자 판정이 덜 정확합니다';
  const err = c.latencyErrorMs != null && Number.isFinite(c.latencyErrorMs) ? ` · 예상 오차 ±${Math.round(c.latencyErrorMs)}ms` : '';
  return (c.latencyTapSource === 'screen' ? '화면 누르기로 잼' : c.latencyTapSource === 'mic' ? '두드림 소리로 잼' : '탭으로 잼') + err;
}

function fmtCents(f0: number, i: number, s: AppSettings): string {
  const semis = (s.tuning === 'lowG' ? [-14, -9, -5, 0] : [-2, -9, -5, 0])[i]!;
  const c = Math.round(1200 * Math.log2(f0 / (s.a4 * Math.pow(2, semis / 12))));
  return c > 0 ? `+${c}` : c < 0 ? `−${-c}` : '0';
}
