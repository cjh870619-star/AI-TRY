/**
 * 코드 확인(13c 설계 4.4, 시안 06~12·16): 마이크로 한 번 치기 → G의 확인 엔진(eval.worker 'chordcheck') 판정을 보여 준다.
 * 대기 → 듣는 중 → 결과(맞음/다른 코드 같음/불확실) + 줄별 상태, 결과 뒤에도 계속 들어 반복 확인.
 * 스트럼 감지는 워커 신호 chordcheckStrum{active}(재작업 중1): 결과 뒤 새 스트럼이면 직전 결과를 흐리게 하고 '듣는 중'.
 * 마이크 거부, 보정 없음 안내(기본 보정으로 진행), 튜닝 설정 의심 안내(중4), 1분 무음 시 마이크 끔, 그만 듣기.
 * 이 화면에는 소리 듣기 단추가 없다(재생음이 판정에 섞임). 결과·녹음은 저장하지 않는다(화면 안 최근 4개만).
 */
import { currentPlatform, micDeniedText } from './device.ts';
import { track } from '../analytics/index.ts';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { AppSettings, Calibration, Tuning } from '../store/types.ts';
import type { ChordCheckResult } from '../dsp/eval/chordcheck.ts';
import { getShapes } from '../music/index.ts';
import { STRING_LABELS } from '../music/howto.ts';
import { EvalMic, newAudioContext } from '../practice/eval-mic.ts';
import { calibState, toEval } from '../practice/calibration-pick.ts';
import { ChordDiagram } from './ChordDiagram.tsx';
import { Banner, ChordText } from './Common.tsx';
import { Icon } from './Icons.tsx';
import { nearestShape, type CheckInput } from './chord-check-view.ts';
import { initialCheckState, reduceCheck, strumSignal, type CheckEvent, type CheckState } from './chord-check-state.ts';
import { displayName, josa } from './chords-model.ts';
import { stopChordSound } from './chord-sound.ts';
import { useScreenWake, WakeNotice } from './useScreenWake.tsx';

/** 1분 동안 소리(스트럼)가 없으면 마이크를 끈다(연습 화면과 같은 규칙) */
export const CHECK_IDLE_MS = 60_000;
/** 감지 신호(active:true) 뒤 결과도 끝 신호도 없을 때의 안전 시간 */
export const LISTEN_SAFETY_MS = 3000;
const NAMES = ['G', 'C', 'E', 'A'];
const MIC_DENIED = new Set(['denied', 'nodevice', 'unsupported', 'busy']);

type Mic = 'starting' | 'ready' | 'denied' | 'idleOff' | 'stopped' | 'error';
type Result = ChordCheckResult & CheckInput;

export function ChordCheckScreen({ name, shapeIndex, settings, calibration, initialContext, onBack, onCalibrate, onTuner, onTuning }: {
  name: string; shapeIndex: number; settings: AppSettings; calibration: Calibration | undefined;
  /** 누름(사용자 동작) 안에서 만든 AudioContext(iOS 오디오 시작 조건). 없거나 닫혔으면 새로 만든다 */
  initialContext?: AudioContext | null;
  onBack: () => void; onCalibrate: () => void; onTuner: () => void;
  /** 튜닝 설정 바꾸기(기존 설정 저장 경로). 바뀌면 App이 이 화면을 새 튜닝으로 다시 연다 */
  onTuning: (t: Tuning) => void;
}) {
  const shapes = useMemo(() => getShapes(name).slice(0, 3), [name]);
  const shape = shapes[Math.min(shapeIndex, shapes.length - 1)]!;
  const disp = displayName(name);
  const lefty = settings.hand === 'left';
  const order = lefty ? [3, 2, 1, 0] : [0, 1, 2, 3];
  const [mic, setMic] = useState<Mic>('starting');
  const [st, setSt] = useState<CheckState<Result>>(() => initialCheckState<Result>(performance.now()));
  const [level, setLevel] = useState(0);
  const [calibrated, setCalibrated] = useState<boolean | null>(null);
  const [err, setErr] = useState('');
  const [stopNote, setStopNote] = useState('마이크를 껐습니다.');
  const micRef = useRef<EvalMic | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const gen = useRef(0);
  const stRef = useRef(st);
  stRef.current = st;
  const safety = useRef(0);
  const wake = useScreenWake(mic === 'ready');

  const dispatch = (e: CheckEvent<Result>) => setSt((s) => { const n = reduceCheck(s, e); stRef.current = n; return n; });

  async function stopMic() {
    gen.current++;
    clearTimeout(safety.current);
    const m = micRef.current, c = ctxRef.current;
    micRef.current = null;
    ctxRef.current = null;
    m?.post({ type: 'chordcheckStop' });
    await m?.stop();
    if (c && c.state !== 'closed') await c.close().catch(() => undefined);
  }

  function onStrum(active: boolean) {
    const now = performance.now();
    clearTimeout(safety.current);
    dispatch({ type: 'strum', active, now });
    if (active) safety.current = window.setTimeout(() => dispatch({ type: 'strum', active: false, now: performance.now() }), LISTEN_SAFETY_MS);
  }

  function onLevel(db: number) {
    setLevel(Math.max(0, Math.min(1, (db + 70) / 60)));
    if (performance.now() - stRef.current.lastAct > CHECK_IDLE_MS) { void stopMic(); setMic('idleOff'); }
  }

  async function start(given?: AudioContext | null) {
    stopChordSound(); // 상세 화면 소리가 남아 있으면 판정 전에 멈춤
    await stopMic();
    const my = ++gen.current;
    setMic('starting'); setErr(''); setCalibrated(null);
    setSt((s) => { const n = { ...initialCheckState<Result>(performance.now()), recent: s.recent, nextId: s.nextId, prevMuted: s.prevMuted }; stRef.current = n; return n; });
    const ctx = given && given.state !== 'closed' ? given : newAudioContext();
    ctxRef.current = ctx;
    const m = new EvalMic(ctx, (s) => {
      if (gen.current !== my) return;
      if (MIC_DENIED.has(s)) setMic('denied');
      else if (s === 'interrupted' || s === 'suspended') {
        void stopMic();
        setStopNote('소리 입력이 멈췄습니다. 다시 듣기를 누르세요.');
        setMic('stopped');
      }
    });
    micRef.current = m;
    m.on((msg) => {
      if (gen.current !== my) return;
      const strum = strumSignal(msg);
      if (strum !== null) { onStrum(strum); return; }
      if (msg.type === 'level') onLevel(msg.db);
      else if (msg.type === 'chordcheckReady') { setCalibrated(msg.calibrated); setMic('ready'); }
      else if (msg.type === 'chordcheck') { clearTimeout(safety.current); track('chord-check-done'); dispatch({ type: 'result', result: msg.result as Result, shape, now: performance.now() }); }
      else if (msg.type === 'chordcheckError') setErr(msg.message);
    });
    try {
      await m.start('chordcheck', settings.tuning, settings.a4);
    } catch (e) {
      if (gen.current !== my) return;
      await stopMic();
      setMic((cur) => (cur === 'denied' ? 'denied' : 'error'));
      setErr(`소리 입력을 시작하지 못했습니다. ${(e as Error)?.message ?? ''}`.trim());
      return;
    }
    if (gen.current !== my) return;
    // 같은 sampleRate·튜닝 보정만 쓴다(아니면 null → 엔진이 기본 보정, calibrated = false)
    const use = calibration && calibration.sampleRate === ctx.sampleRate && calibration.tuning === settings.tuning;
    m.post({ type: 'chordcheckStart', chord: name, frets: [...shape.frets], calibration: use ? toEval(calibration) : null, tuning: settings.tuning, a4: settings.a4 });
  }

  useEffect(() => {
    void start(initialContext);
    const onVis = () => {
      if (document.visibilityState === 'hidden' && micRef.current) { void stopMic(); setStopNote('마이크를 껐습니다.'); setMic('stopped'); }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); void stopMic(); };
  }, []);

  const { phase, result, view, dim, missed, recent } = st;
  // e2e 시험 전용 전이 기록(window.__ukeE2E가 있을 때만): 짧은 '듣는 중' 순간을 놓치지 않고 확인하려고
  useEffect(() => {
    const e2e = (window as unknown as { __ukeE2E?: { checkLog?: string[] } }).__ukeE2E;
    if (e2e) (e2e.checkLog ??= []).push(`${phase}:${dim ? 1 : 0}`);
  }, [phase, dim]);
  const listening = mic === 'starting' || mic === 'ready';
  const stale = calibrated === true && calibState(calibration) === 'stale';
  const restart = () => void start(newAudioContext());
  const showResult = !!(view && result && (phase === 'result' || (phase === 'listening' && dim)));
  const waitCells = (icon: string, text: string) => (
    <div class="strs" aria-label="줄별 결과">
      {order.map((i) => <div key={i} class="wait" data-testid={`check-str-${i}`} data-state="wait"><Icon id={icon} /><span class="nm">{NAMES[i]}</span><span class="lb">{text}</span></div>)}
    </div>
  );

  return (
    <div class="screen" data-testid="check-screen" data-mic={mic} data-phase={phase} data-dim={dim ? '1' : '0'} data-wake={wake}>
      <header class="appbar">
        <button type="button" class="btn ghost" data-testid="back" onClick={() => { void stopMic(); onBack(); }}><Icon id="i-back" />{disp} 잡는 법</button>
        <h1 class="small">코드 확인</h1>
        <span class="appbar-gap" />
      </header>
      <div class="body">
        <div class="chk-top"><ChordText display={disp} /><ChordDiagram name={disp} shape={shape} size={110} lefty={lefty} /></div>

        {mic === 'denied' ? (
          <div class="state" role="alert" data-testid="mic-denied">
            <div class="st-h"><Icon id="i-mic-off" class="bad-ic" />마이크를 쓸 수 없습니다</div>
            <p>코드 확인은 마이크로 소리를 들어야 합니다. {micDeniedText(currentPlatform()).replace('마이크를 쓸 수 없습니다. ', '')}</p>
            <p>운지 그림·잡는 순서·소리 듣기는 마이크 없이 쓸 수 있습니다.</p>
            <div class="btns2">
              <button type="button" class="btn primary" data-testid="mic-retry" onClick={restart}>다시 시도</button>
              <button type="button" class="btn" onClick={() => { void stopMic(); onBack(); }}>잡는 법 보기</button>
            </div>
          </div>
        ) : (
          <>
            {calibrated === false ? (
              <Banner kind="info" title="보정하면 더 정확합니다" testid="need-calib">
                지금은 기본값으로 판정합니다. 30초면 됩니다.
                <button type="button" class="btn small primary" data-testid="go-calib" onClick={() => { void stopMic(); onCalibrate(); }}>보정하기</button>
              </Banner>
            ) : stale ? (
              <Banner kind="unsure" title="보정한 지 30일이 지났습니다">판정이 이상하면 설정에서 다시 보정하세요.</Banner>
            ) : null}
            {err ? <Banner kind="bad" title="확인을 시작하지 못했습니다" testid="check-error">{err}</Banner> : null}
            {listening ? <WakeNotice state={wake} /> : null}

            {mic === 'idleOff' ? (
              <Banner kind="info" title="1분 동안 소리가 없어 마이크를 껐습니다" testid="check-idle">
                준비되면 다시 듣기를 누르세요.
                <button type="button" class="btn small primary" data-testid="check-resume" onClick={restart}>다시 듣기</button>
              </Banner>
            ) : mic === 'stopped' || mic === 'error' ? (
              <div class="state" data-testid="check-stopped">
                <p>{mic === 'error' ? '마이크를 켜지 못했습니다.' : stopNote}</p>
                <div class="btns"><button type="button" class="btn primary" data-testid="check-resume" onClick={restart}><Icon id="i-mic" />다시 듣기</button></div>
              </div>
            ) : (
              <>
                <div class={`verdict chk${showResult && dim ? ' dim' : ''}`} data-testid="check-verdict"
                  data-verdict={showResult && result ? result.verdict : ''} data-kind={showResult && view ? view.kind : ''}>
                  {showResult && view ? (
                    <>
                      {phase === 'listening' ? (
                        <div class="listen-head" data-testid="check-relisten"><Icon id="i-wait" />듣는 중… 아래는 직전 결과</div>
                      ) : null}
                      <div class="head"><span class={`jd ${view.head.cls}`} data-testid="check-head"><Icon id={view.head.icon} />{view.head.text}</span></div>
                      <p class="say" data-testid="check-say">{view.say}</p>
                      {view.sub ? <p class="sub" data-testid="check-sub">{view.sub}</p> : null}
                      {view.similar ? (
                        <div class="similar">
                          <div><span class="lbl">잡을 코드</span><ChordText display={disp} /><ChordDiagram name={disp} shape={shape} size={68} lefty={lefty} /></div>
                          <div><span class="lbl">들린 소리</span><ChordText display={displayName(view.similar)} /><ChordDiagram name={displayName(view.similar)} shape={nearestShape(view.similar, shape.frets)} size={68} lefty={lefty} /></div>
                        </div>
                      ) : null}
                      <div class="strs" aria-label="줄별 결과">
                        {order.map((i) => {
                          const c = view.cells[i]!;
                          return <div key={i} class={c.cls} data-testid={`check-str-${i}`} data-state={c.state} aria-label={`${STRING_LABELS[i]} ${c.text}`}><Icon id={c.icon} /><span class="nm">{NAMES[i]}</span><span class="lb">{c.text}</span></div>;
                        })}
                      </div>
                    </>
                  ) : phase === 'listening' ? (
                    <>
                      <div class="head"><span class="jd wait"><Icon id="i-wait" />듣는 중…</span></div>
                      <p class="sub">소리가 잦아들 때까지 손을 그대로 두세요.</p>
                      <div class="meter" aria-hidden="true"><i style={{ width: `${Math.round(level * 100)}%` }} /></div>
                      {waitCells('i-wait', '듣는 중')}
                    </>
                  ) : (
                    <>
                      <p class="say">{josa(disp, '을/를')} 잡고<br />아래로 한 번 치세요</p>
                      <p class="sub">네 줄을 한 번에 쓸어내리면 됩니다.</p>
                      <div class="field-row"><span class="listen-line"><Icon id="i-mic" />{mic === 'starting' ? '마이크를 켜는 중…' : '듣고 있습니다 · 소리 크기'}</span></div>
                      <div class="meter" aria-hidden="true"><i style={{ width: `${Math.round(level * 100)}%` }} /></div>
                      {waitCells('i-na', '대기')}
                    </>
                  )}
                  <span class="vh" aria-live="polite" data-testid="check-live">{phase === 'listening' ? '듣는 중' : phase === 'result' && view ? view.aria : ''}</span>
                </div>

                {phase === 'result' && view && !dim ? (
                  <>
                    {view.tuning ? (
                      <Banner kind="unsure" title={view.tuning.title} testid="check-tuning">
                        {view.tuning.body}
                        <button type="button" class="btn small primary" data-testid="check-tuning-fix" onClick={() => { void stopMic(); onTuning(view.tuning!.suspect); }}>
                          설정을 {view.tuning.suspect === 'lowG' ? '로우 G' : '표준'}로 바꾸기
                        </button>
                      </Banner>
                    ) : null}
                    {view.banners.map((b, k) => (
                      <Banner key={k} kind={b.kind} title={b.title} testid={b.string === null ? 'check-recheck' : `check-fix-${b.string}`}>{b.body}</Banner>
                    ))}
                    {view.guess ? (
                      <Banner kind="info" title={view.guess.title} testid="check-guess">
                        {view.guess.lines.join(' ')}<span class="detail">{view.guess.detail}</span>
                      </Banner>
                    ) : view.compareNote ? <p class="foot-note" data-testid="check-compare">{view.compareNote}</p> : null}
                    {view.unsureTips ? (
                      <Banner kind="unsure" title="이렇게 해 보세요" testid="check-tips">
                        네 줄을 한 번에 조금 세게 쓸어내리세요. 휴대폰은 악기에서 30~50cm 거리에 두고, 주변 소리를 줄이세요.
                        <span class="detail">계속 불확실이면 줄이 맞는지 튜너로 확인하세요.</span>
                        <button type="button" class="btn small" onClick={() => { void stopMic(); onTuner(); }}>튜너 열기</button>
                      </Banner>
                    ) : null}
                  </>
                ) : null}
                {recent.length >= 2 ? (
                  <div class="recent chk-recent" aria-label="최근 결과" data-testid="check-recent">
                    <span class="lbl">최근</span>
                    {recent.map((x) => <div key={x.id} class={x.look.cls}><Icon id={x.look.icon} />{x.look.text}</div>)}
                  </div>
                ) : null}
                {missed ? <p class="foot-note" data-testid="check-missed">방금 친 소리는 판정하지 못했습니다. 네 줄을 한 번에 조금 세게 다시 쳐 주세요.</p> : null}
                {phase === 'result' ? (
                  <span class="listen-line"><Icon id="i-mic" />계속 듣고 있습니다. 다시 치면 새로 확인합니다.</span>
                ) : (
                  <p class="foot-note">소리는 이 기기 안에서만 분석하고 저장하거나 보내지 않습니다.</p>
                )}
              </>
            )}
          </>
        )}
      </div>
      {listening ? (
        <div class="bottom-cta">
          <button type="button" class="btn block l" data-testid="check-stop" onClick={() => { void stopMic(); setStopNote('마이크를 껐습니다.'); setMic('stopped'); }}><Icon id="i-stop" />그만 듣기</button>
        </div>
      ) : null}
    </div>
  );
}

