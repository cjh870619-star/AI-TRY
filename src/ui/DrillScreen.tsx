/**
 * 코드 전환 연습(4차 U1, 00_brief_v4 ①): 설정(추천 짝·직접 선택·BPM·코드당 박 수·시간, 두 운지 그림) → 카운트인 4박
 * → 진행(지금/다음 코드, 남은 시간) → 결과(성공한 전환·전환 정확도·박자·코드별·안 울린 줄) → 기록 저장(kind 'drill').
 * 판정은 곡 연습과 같은 경로: PracticeRunner(마이크 eval.worker + 클릭, 같은 AudioContext) → 기존 엔진. 새 판정 규칙 없음.
 */
import { currentPlatform, micDeniedText } from './device.ts';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { AppSettings, Calibration, Store } from '../store/types.ts';
import { defaultCalibration, type Judgment } from '../dsp/eval/index.ts';
import { TIMING_TOL_MS } from '../dsp/eval/timing.ts';
import { bestShape } from '../music/index.ts';
import { PracticeRunner } from '../practice/runner.ts';
import { calibState, pickCalibration, toEval } from '../practice/calibration-pick.ts';
import {
  DRILL_BEATS, DRILL_BPM, DRILL_PAIRS, DRILL_SECONDS, buildDrillPlan, drillChordOptions, drillStats, initialPair, playedSec,
  remainingSec, toDrillSession, trimAtStop, maybeMisjudged, accuracyCaution, type DrillBeats, type DrillPlan, type DrillSeconds, type TransitionVerdict,
} from '../practice/drill.ts';
import { displayChord } from './song-view.ts';
import { newId } from './import-receive.ts';
import { ChordDiagram } from './ChordDiagram.tsx';
import { Banner, ChordText, Seg, Stepper } from './Common.tsx';
import { Icon } from './Icons.tsx';
import { chordVerdictView, timingView } from './PracticeScreen.tsx';
import { useScreenWake, WakeNotice } from './useScreenWake.tsx';

export interface DrillScreenProps {
  /** 앱 저장소(App의 getStore() 그대로 넘겨도 됨) — 보정 기록 읽기·연습 기록 저장 */
  store: Store | Promise<Store>;
  settings: AppSettings;
  onBack(): void;
  /** 시작 짝. 코드 하나만 주면 그 코드가 첫 코드(짝은 추천 짝에서) */
  initial?: [string, string?];
  /** 보정 화면 열기. 없으면 보정 안내에 '지금 보정' 단추를 내지 않음 */
  onOpenCalibration?(): void;
}

type Phase = 'setup' | 'starting' | 'running' | 'result' | 'error';
const NAMES = ['G', 'C', 'E', 'A'];
const MIC_DENIED = micDeniedText(currentPlatform());
const TR_VIEW: Record<TransitionVerdict, { cls: string; icon: string; text: string }> = {
  ok: { cls: 'ok', icon: 'i-ok', text: '맞음' }, bad: { cls: 'bad', icon: 'i-bad', text: '틀림' },
  missed: { cls: 'bad', icon: 'i-bad', text: '놓침' }, unsure: { cls: 'unsure', icon: 'i-unsure', text: '불확실' },
};
/** 전환 박의 박자 글자(곡 연습 timingView와 같은 말) */
function trTiming(t: { timing: Judgment['timing']; offsetMs: number | null }): { cls: string; icon: string; text: string } {
  const ms = t.offsetMs === null ? 0 : Math.round(Math.abs(t.offsetMs));
  if (t.timing === 'ok') return { cls: 'ok', icon: 'i-ok', text: '박자 정확' };
  if (t.timing === 'early') return { cls: 'unsure', icon: 'i-early', text: `빠름 ${ms}ms` };
  if (t.timing === 'late') return { cls: 'unsure', icon: 'i-late', text: `느림 ${ms}ms` };
  return { cls: 'bad', icon: 'i-bad', text: '소리 없음' };
}
const pct = (r: number | null) => (r === null ? '–' : `${Math.round(r * 100)}%`);
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const secLabel = (s: number) => (s < 60 ? `${s}초` : `${s / 60}분`);

export function DrillScreen({ store, settings, onBack, initial, onOpenCalibration }: DrillScreenProps) {
  const [pair, setPair] = useState<[string, string]>(() => initialPair(initial));
  const [bpm, setBpm] = useState<number>(DRILL_BPM.def);
  const [bpc, setBpc] = useState<DrillBeats>(4);
  const [secs, setSecs] = useState<DrillSeconds>(60);
  const [ear, setEar] = useState<'speaker' | 'earphones'>('speaker');
  const [cal, setCal] = useState<Calibration | undefined | null>(null); // null = 읽는 중
  const [skipCal, setSkipCal] = useState(false);
  const [phase, setPhase] = useState<Phase>('setup');
  const [err, setErr] = useState('');
  const [beat, setBeat] = useState(-99);
  const [all, setAll] = useState<Judgment[]>([]);
  const [last, setLast] = useState<Judgment | null>(null);
  const [noisy, setNoisy] = useState(false);
  const [silent, setSilent] = useState(false);
  const [saved, setSaved] = useState<'no' | 'yes' | 'fail'>('no');
  const [plan, setPlan] = useState<DrillPlan | null>(null);
  const [played, setPlayed] = useState(0);
  const runner = useRef<PracticeRunner | null>(null);
  const planRef = useRef<DrillPlan | null>(null);
  const sessionId = useRef(newId());
  const startedAt = useRef(Date.now());
  const raf = useRef(0);
  const calUsed = useRef('default');
  const stopping = useRef(false);
  const options = useMemo(() => drillChordOptions(), []);
  const wake = useScreenWake(phase === 'running' || phase === 'starting');
  const lefty = settings.hand === 'left';

  // 보정 기록(같은 튜닝의 가장 최근 것) 읽기
  useEffect(() => {
    let alive = true;
    void Promise.resolve(store).then((st) => st.listCalibrations()).then(
      (list) => { if (alive) setCal(pickCalibration(list, settings.tuning) ?? undefined); },
      () => { if (alive) setCal(undefined); },
    );
    return () => { alive = false; };
  }, [store, settings.tuning]);

  useEffect(() => () => { cancelAnimationFrame(raf.current); void runner.current?.finish(); }, []);
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === 'hidden' && runner.current?.phase === 'running') void stop('hidden'); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  function merge(list: Judgment[]) {
    if (!list.length) return;
    setAll((prev) => {
      const m = new Map(prev.map((j) => [j.beat, j]));
      for (const j of list) m.set(j.beat, j);
      return [...m.values()].sort((a, b) => a.beat - b.beat);
    });
    const lastJ = list.reduce((a, b) => (b.beat > a.beat ? b : a));
    setLast(lastJ);
    // 8박 동안 소리가 없으면 멈추고 그때까지 결과(곡 연습과 같은 기준)
    if (lastJ.missedStreak >= 8 && runner.current?.phase === 'running') {
      setSilent(true);
      void stop('silent', lastJ.beat - lastJ.missedStreak + 1);
    }
  }

  async function begin() {
    let p: DrillPlan;
    try {
      p = buildDrillPlan({ chords: pair, bpm, beatsPerChord: bpc, seconds: secs });
    } catch (e) {
      setErr((e as Error).message);
      return;
    }
    setErr(''); setNoisy(false); setSilent(false); setLast(null); setAll([]); setSaved('no'); setPlayed(0); setBeat(-99);
    stopping.current = false;
    setPlan(p);
    planRef.current = p;
    sessionId.current = newId();
    startedAt.current = Date.now();
    const calibration = (sr: number) => {
      const use = !!cal && cal.sampleRate === sr;
      calUsed.current = use ? cal!.id : 'default';
      return use ? toEval(cal!) : defaultCalibration(sr, settings.tuning, settings.a4);
    };
    const r = new PracticeRunner(
      { calibration, tuning: settings.tuning, a4: settings.a4, bpm: p.bpm, beatsPerBar: p.beatsPerBar, events: p.events, earphones: ear === 'earphones' },
      {
        onJudgments: merge,
        onNoisy: setNoisy,
        onMicState: (s) => { if (s === 'denied') setErr(MIC_DENIED); },
      },
    );
    runner.current = r;
    setPhase('starting');
    try {
      await r.start();
    } catch (e) {
      setErr((prev) => prev || `시작하지 못했습니다. ${(e as Error)?.message ?? ''}`);
      runner.current = null;
      setPhase('error');
      return;
    }
    setPhase('running');
    const loop = () => {
      const rr = runner.current;
      if (!rr || rr.phase !== 'running') return;
      const b = rr.beatNow();
      const fb = Math.floor(b);
      setBeat((prev) => (prev === fb ? prev : fb));
      if (rr.ended) { void stop('end'); return; }
      raf.current = requestAnimationFrame(loop);
    };
    raf.current = requestAnimationFrame(loop);
  }

  /** 끝·그만·화면 숨김·무음. 중간에 멈추면 엔진이 남은 박을 '누락'으로 정리하므로 멈춘 박 뒤는 버린다 */
  async function stop(why: 'end' | 'user' | 'hidden' | 'silent', cutBeat?: number) {
    const r = runner.current;
    if (!r || stopping.current) return;
    stopping.current = true;
    cancelAnimationFrame(raf.current);
    const now = r.beatNow();
    const p = planRef.current;
    const { list } = await r.finish();
    runner.current = null;
    if (why === 'user' && now < 0) { setAll([]); setPhase('setup'); return; } // 카운트인 중 그만 = 설정으로
    const stopBeat = why === 'end' ? Infinity : cutBeat ?? now;
    setAll((prev) => {
      const m = new Map(prev.map((j) => [j.beat, j]));
      for (const j of list) m.set(j.beat, j);
      return trimAtStop([...m.values()].sort((a, b) => a.beat - b.beat), stopBeat);
    });
    setPlayed(p ? playedSec(p, Number.isFinite(stopBeat) ? stopBeat : p.totalBeats) : 0);
    setPhase('result');
  }

  // 결과가 나오면 저장(같은 연습은 같은 id로 덮어씀)
  useEffect(() => {
    if (phase !== 'result' || !plan || !all.length) return;
    const s = toDrillSession({
      id: sessionId.current, startedAt: startedAt.current, bpm: plan.bpm, calibrationId: calUsed.current,
      tuning: settings.tuning, judgments: all, chords: plan.chords, durationSec: played,
    });
    void Promise.resolve(store).then((st) => st.putSession(s)).then(() => setSaved('yes'), () => setSaved('fail'));
  }, [phase, all, played]);

  // ---------- 설정 ----------
  if (phase === 'setup' || phase === 'starting' || phase === 'error') {
    const cState = cal === null ? 'ok' : calibState(cal);
    const needCal = cal !== null && cState === 'none' && !skipCal;
    const shapes = pair.map((c) => bestShape(c));
    const cautions = accuracyCaution({ chords: pair, bpm, beatsPerChord: bpc });
    const pickSel = (k: 0 | 1, v: string) => setPair((p) => {
      const n: [string, string] = [...p];
      n[k] = v;
      if (n[0] === n[1]) n[1 - k] = p[k]; // 같은 코드를 고르면 두 칸을 맞바꿈
      return n;
    });
    return (
      <div class="screen drill" data-testid="drill-setup">
        <header class="appbar">
          <button type="button" class="btn ghost" onClick={onBack}><Icon id="i-back" />뒤로</button>
          <h1 class="small">코드 전환 연습</h1>
          <span class="appbar-gap" />
        </header>
        <div class="body">
          <div class="drill-dgs" data-testid="drill-pair" data-pair={pair.join('|')}>
            {pair.map((c, i) => (
              <figure key={i}>
                <figcaption><ChordText display={displayChord(c)} /></figcaption>
                <ChordDiagram name={displayChord(c)} shape={shapes[i]} size={120} lefty={lefty} />
              </figure>
            ))}
            <span class="drill-swap" aria-hidden="true"><Icon id="i-swap" /></span>
          </div>
          <div class="h3">추천 짝</div>
          <div class="drill-pairs" role="group" aria-label="추천 짝">
            {DRILL_PAIRS.map((p) => {
              const on = p[0] === pair[0] && p[1] === pair[1];
              return (
                <button type="button" key={p.join('|')} class="drill-pair" aria-pressed={on} data-testid={`drill-pair-${p.join('-')}`} onClick={() => setPair([p[0], p[1]])}>
                  {displayChord(p[0])} ↔ {displayChord(p[1])}
                </button>
              );
            })}
          </div>
          <div class="h3">직접 고르기</div>
          <div class="drill-sel">
            {([0, 1] as const).map((k) => (
              <label key={k}>
                <span>{k === 0 ? '첫 코드' : '둘째 코드'}</span>
                <select value={pair[k]} data-testid={`drill-chord-${k}`} onChange={(e) => pickSel(k, (e.currentTarget as HTMLSelectElement).value)}>
                  {options.map((n) => <option key={n} value={n}>{displayChord(n)}</option>)}
                </select>
              </label>
            ))}
          </div>
          <div class="set-group">
            <div class="set-row"><span class="lbl">빠르기<small>{DRILL_BPM.min}~{DRILL_BPM.max} BPM</small></span>
              <Stepper testid="drill-bpm" value={bpm} unit="BPM" min={DRILL_BPM.min} max={DRILL_BPM.max} step={DRILL_BPM.step} downLabel="느리게" upLabel="빠르게" onChange={setBpm} /></div>
            <div class="set-row"><span class="lbl">코드당 박 수<small>박마다 한 번씩 아래로 칩니다</small></span></div>
            <div class="set-pad">
              <Seg label="코드당 박 수" value={String(bpc)} testid="drill-beats" onChange={(v) => setBpc(Number(v) as DrillBeats)}
                options={DRILL_BEATS.map((b) => ({ value: String(b), label: `${b}박` }))} />
            </div>
            <div class="set-row"><span class="lbl">연습 시간</span></div>
            <div class="set-pad">
              <Seg label="연습 시간" value={String(secs)} testid="drill-time" onChange={(v) => setSecs(Number(v) as DrillSeconds)}
                options={DRILL_SECONDS.map((s) => ({ value: String(s), label: secLabel(s) }))} />
            </div>
            <div class="set-row"><span class="lbl">소리 듣는 곳<small>이어폰이면 클릭이 마이크에 섞이지 않아 판정이 더 정확합니다</small></span></div>
            <div class="set-pad">
              <Seg label="소리 듣는 곳" value={ear} onChange={setEar} testid="drill-output"
                options={[{ value: 'speaker', label: '스피커' }, { value: 'earphones', label: '이어폰' }]} />
            </div>
          </div>
          {needCal ? (
            <Banner kind="info" title="보정을 먼저 해 주세요" testid="drill-need-calib">
              30초면 됩니다. 이 기기 마이크에 맞춰 판정이 정확해집니다.
              <span class="btns2" style={{ marginTop: '8px' }}>
                {onOpenCalibration ? <button type="button" class="btn primary" data-testid="drill-go-calib" onClick={onOpenCalibration}>지금 보정</button> : null}
                <button type="button" class="btn" data-testid="drill-skip-calib" onClick={() => setSkipCal(true)}>보정 없이 시작</button>
              </span>
            </Banner>
          ) : (
            <>
              {cState === 'stale' ? <Banner kind="unsure" title="보정한 지 30일이 지났습니다">판정이 이상하면 설정에서 다시 보정하세요.</Banner> : null}
              {cautions.length ? (
                <Banner kind="info" title="이 설정에서는 판정이 조금 덜 정확할 수 있습니다" testid="drill-caution">
                  {cautions.map((c) => (c.kind === 'hard' ? `${c.chords.map(displayChord).join('·')}처럼 잡기 어려운 운지` : '코드당 1박·100 BPM 이상의 빠른 전환')).join(', ')}에서는 맞게 바꿔도 가끔 '틀림'으로 나올 수 있습니다. 결과의 틀림이 한두 번이면 판정 오류일 수 있습니다.
                </Banner>
              ) : null}
              {cState === 'none' ? <Banner kind="unsure" title="보정 전입니다">기본값으로 판정합니다. 불확실이 많이 나오면 보정하세요.</Banner> : null}
              {err ? <Banner kind="bad" title="시작하지 못했습니다" testid="drill-error">{err}</Banner> : null}
              <button type="button" class="btn primary l block" data-testid="drill-go" disabled={phase === 'starting' || cal === null} onClick={() => void begin()}>
                <Icon id="i-mic" />{phase === 'starting' ? '준비 중…' : '시작'}
              </button>
              <p class="foot-note">클릭 4번(카운트인) 뒤 시작합니다. 클릭에 맞춰 박마다 한 번씩 아래로 치고, 코드가 바뀌는 박에 손을 옮기세요.</p>
            </>
          )}
        </div>
      </div>
    );
  }

  // ---------- 결과 ----------
  if (phase === 'result' && plan) {
    return <DrillResult plan={plan} all={all} saved={saved} played={played} silent={silent} calId={calUsed.current}
      onBack={onBack} onSetup={() => setPhase('setup')} onAgain={() => void begin()} />;
  }

  // ---------- 진행 중(카운트인 포함) ----------
  const p = plan!;
  const countIn = beat < 0;
  const idx = Math.max(0, Math.min(p.totalBeats - 1, beat));
  const cur = p.events[idx]!;
  const inBlock = idx % p.beatsPerChord;
  const nextName = p.chords[(Math.floor(idx / p.beatsPerChord) + 1) % 2]!;
  const toNext = countIn ? -beat + p.beatsPerChord - 1 : p.beatsPerChord - inBlock;
  const cells = countIn ? 4 : p.beatsPerChord;
  const at = countIn ? 4 + beat : inBlock;
  const ok = all.filter((j) => p.changeBeats.includes(j.beat) && j.chord === 'match').length;
  const done = all.filter((j) => p.changeBeats.includes(j.beat)).length;
  return (
    <div class="screen practice drill" data-testid="drill-run" data-beat={beat} data-wake={wake}>
      <div class="p-top">
        <button type="button" class="btn stop" data-testid="drill-stop" onClick={() => void stop('user')}><Icon id="i-stop" />그만</button>
        <span class="grow num" data-testid="drill-left">남은 시간 {mmss(remainingSec(p, beat))}</span>
        <span class="tag num">{p.bpm} BPM</span>
      </div>
      <div class="beats num" style={{ '--bpb': cells } as Record<string, string | number>} aria-label="박">
        {Array.from({ length: cells }, (_, i) => (
          <span key={i} class={i < at ? 'done' : i === at ? 'now' : ''}>{countIn ? 4 - i : i + 1}</span>
        ))}
      </div>
      <div class="p-chord" data-testid="drill-now" data-chord={countIn ? p.chords[0] : cur.chord}>
        <span><span class="drill-cap">{countIn ? '준비' : '지금'}</span><ChordText display={displayChord(countIn ? p.chords[0] : cur.chord!)} /></span>
        <ChordDiagram name={displayChord(countIn ? p.chords[0] : cur.chord!)} shape={bestShape(countIn ? p.chords[0] : cur.chord!)} size={150} lefty={lefty} />
      </div>
      <div class="p-next" data-testid="drill-next"><span class="lbl">다음</span><ChordText display={displayChord(countIn ? p.chords[0] : nextName)} />
        <span class="lbl" style={{ marginLeft: 'auto' }}>{countIn ? `${-beat}박 뒤 시작` : `${toNext}박 뒤`}</span></div>
      {noisy || err || wake === 'unsupported' || wake === 'denied' ? (
        <div class="p-banners">
          <WakeNotice state={wake} />
          {noisy ? <Banner kind="unsure" title="주변이 시끄럽습니다" testid="drill-noisy">판정이 불확실로 나올 수 있습니다. 조용한 곳으로 옮기거나 이어폰을 쓰세요.</Banner> : null}
          {err ? <Banner kind="bad" title="마이크 문제">{err}</Banner> : null}
        </div>
      ) : null}
      <div class="verdict" aria-live="polite" data-testid="drill-verdict">
        {countIn || !last ? <div class="head"><span class="ready">{countIn ? '준비' : '듣는 중'}</span></div> : (
          <div class="head">
            <span class={`jd ${chordVerdictView(last).cls}`} data-testid="drill-verdict-chord"><Icon id={chordVerdictView(last).icon} />{chordVerdictView(last).text}</span>
            <span class={`timing ${timingView(last).cls}`}><Icon id={timingView(last).icon} />{timingView(last).text}</span>
          </div>
        )}
        <div class="drill-count num" data-testid="drill-live">성공한 전환 {ok} / {done}</div>
      </div>
    </div>
  );
}


/** 결과 화면(정적 렌더 시험 가능). 판정 규칙 없음: drillStats로 엔진 판정을 모아 보여 주기만 한다 */
export function DrillResult({ plan, all, saved, played, silent, calId, onBack, onSetup, onAgain }: {
  plan: DrillPlan; all: Judgment[]; saved: 'no' | 'yes' | 'fail'; played: number; silent: boolean; calId: string;
  onBack(): void; onSetup(): void; onAgain(): void;
}) {
  const s = drillStats(all, plan);
  return (
    <div class="screen drill" data-testid="drill-result" data-saved={saved === 'yes' ? '1' : '0'} data-cal={calId}>
      <header class="appbar">
        <button type="button" class="btn ghost" onClick={onBack}><Icon id="i-back" />뒤로</button>
        <span class="muted">{displayChord(plan.chords[0])} ↔ {displayChord(plan.chords[1])}, {plan.bpm} BPM</span>
      </header>
      <div class="body">
        {silent ? <Banner kind="info" icon="i-pause" title="8박 동안 소리가 없어 멈췄습니다" testid="drill-silent">그때까지의 결과입니다.</Banner> : null}
        <h1 class="song-title">전환 연습 결과</h1>
        <div class="metrics">
          <div class="metric"><div class="k">성공한 전환<small>바뀐 첫 박의 코드가 '맞음'인 전환</small></div>
            <div class="v num" data-testid="drill-res-success">{s.transitions.success} / {s.transitions.total}</div></div>
          <div class="metric"><div class="k">전환 정확도<small>{s.transitions.success + s.transitions.failed}번 중 {s.transitions.success}번 맞음{s.transitions.mismatch ? `, 틀림 ${s.transitions.mismatch}` : ''}{s.transitions.missed ? `, 놓침 ${s.transitions.missed}` : ''}{s.transitions.uncertain ? ` (불확실 ${s.transitions.uncertain}번은 뺌)` : ''}</small></div>
            <div class="v num" data-testid="drill-res-rate">{pct(s.transitions.rate)}</div></div>
          <div class="metric"><div class="k">박자 정확<small>±{TIMING_TOL_MS}ms 안, {s.judged}박 중 {s.timing.ok}박 (빠름 {s.timing.early}, 느림 {s.timing.late}, 놓침 {s.timing.missed})</small></div>
            <div class="v num" data-testid="drill-res-timing">{pct(s.timing.rate)}</div></div>
          {s.chords.map((c) => (
            <div class="metric" key={c.chord}><div class="k"><ChordText display={displayChord(c.chord)} /> 맞음<small>{c.match + c.mismatch}번 중 {c.match}번{c.uncertain ? `, 불확실 ${c.uncertain}번 제외` : ''}</small></div>
              <div class="v num" data-testid={`drill-res-chord-${c.chord}`}>{pct(c.rate)}</div></div>
          ))}
        </div>
        {maybeMisjudged(s) ? (
          <Banner kind="unsure" title="'틀림'으로 나온 전환 중 일부는 판정 오류일 수 있습니다" testid="drill-res-doubt">
            코드를 바르게 잡았다고 생각되면 아래 '전환별 자세히'에서 그 박을 확인하고, 운지를 바꾸지 말고 그대로 연습하세요.
          </Banner>
        ) : null}
        <div class="h3">자주 안 울린 줄</div>
        {s.weak.length ? (
          <div class="weak-list" data-testid="drill-res-weak">
            {s.weak.map((w) => {
              // 큰 숫자·괄호와 같은 기준: 안 울림(신뢰도 high)과 약한 판정(medium)을 코드별로 따로
              const hi = s.chords.filter((c) => c.muted[w.stringIdx]! > 0).map((c) => `${displayChord(c.chord)}에서 ${c.muted[w.stringIdx]}번`);
              const md = s.chords.filter((c) => c.mutedWeak[w.stringIdx]! > 0).map((c) => `${displayChord(c.chord)} ${c.mutedWeak[w.stringIdx]}`);
              const which = [hi.join(', '), md.length ? `약한 판정 ${md.join(', ')}` : ''].filter(Boolean).join(' · ');
              return (
                <div key={w.stringIdx} data-string={4 - w.stringIdx}><span class="pill-str">{NAMES[w.stringIdx]}</span><span class="drill-wk">{4 - w.stringIdx}번 줄{which ? <small class="muted">{which}</small> : null}</span>
                  {w.count ? <span class="cnt num bad">{w.count}번</span> : null}
                  {w.medium ? <small class="muted" style={w.count ? undefined : { marginLeft: 'auto' }}>{w.count ? `(+약한 판정 ${w.medium})` : `약한 판정 ${w.medium}번`}</small> : null}</div>
              );
            })}
          </div>
        ) : <p class="foot-note" data-testid="drill-res-weak-none">안 울린 줄이 없었습니다.</p>}
        {s.undetermined ? <p class="foot-note">F, Am처럼 4번 줄과 1번 줄이 같은 음인 코드는 어느 줄인지 구분할 수 없어 따로 셉니다({s.undetermined}번).</p> : null}
        {s.transitions.list.length ? (
          <>
            <div class="h3">전환별</div>
            <div class="tr-cells num" data-testid="drill-res-transitions">
              {s.transitions.list.map((t) => {
                const v = TR_VIEW[t.verdict];
                return (
                  <div key={t.beat} class={`tr-cell ${v.cls}`} data-beat={t.beat} data-verdict={t.verdict} data-timing={t.timing}>
                    <span class="bn">{displayChord(t.from)}→{displayChord(t.to)}</span><Icon id={v.icon} />{v.text}
                  </div>
                );
              })}
            </div>
            <div class="h3">전환별 자세히</div>
            <ol class="drill-detail" data-testid="drill-res-detail" aria-label="전환 박별 판정">
              {s.transitions.list.map((t) => {
                const v = TR_VIEW[t.verdict], tm = trTiming(t);
                return (
                  <li key={t.beat} data-beat={t.beat} data-verdict={t.verdict} data-timing={t.timing} data-offset={t.offsetMs === null ? '' : t.offsetMs.toFixed(1)}>
                    <span class="dd-at num">{Math.floor(t.beat / plan.beatsPerBar) + 1}마디 {(t.beat % plan.beatsPerBar) + 1}박</span>
                    <span class="dd-ch">{displayChord(t.from)}→{displayChord(t.to)}</span>
                    <span class={`jd ${v.cls}`}><Icon id={v.icon} />{v.text}</span>
                    {t.verdict === 'missed' ? null : <span class={`jd ${tm.cls}`}><Icon id={tm.icon} />{tm.text}</span>}
                  </li>
                );
              })}
            </ol>
            <p class="foot-note">'놓침'은 그 박에서 소리를 듣지 못한 것입니다(코드가 틀렸다는 뜻이 아님). 성공한 전환 수에는 들지 않습니다.</p>
          </>
        ) : null}
        {saved === 'yes' ? <p class="foot-note" data-testid="drill-res-saved">연습 기록을 이 기기에 저장했습니다({mmss(played)}).</p> : null}
        {saved === 'fail' ? <Banner kind="bad" title="기록을 저장하지 못했습니다" testid="drill-save-fail">저장 공간을 확인한 뒤 다시 연습하세요.</Banner> : null}
      </div>
      <div class="actions">
        <button type="button" class="btn l" data-testid="drill-setup-again" onClick={onSetup}>설정 바꾸기</button>
        <button type="button" class="btn primary l" data-testid="drill-again" onClick={onAgain}><Icon id="i-restart" />다시 연습</button>
      </div>
    </div>
  );
}