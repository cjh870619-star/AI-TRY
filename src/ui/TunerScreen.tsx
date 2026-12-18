import { useEffect, useRef, useState } from 'preact/hooks';
import { track } from '../analytics/index.ts';
import { currentPlatform, micDeniedTunerText, unsupportedText } from './device.ts';
import type { TunerResult } from '../dsp/tuner.ts';
import { openStrings } from '../dsp/tuning.ts';
import type { AudioSource, SourceState } from '../audio/source.ts';
import { TunerSession } from '../audio/tuner-session.ts';
import { lockLabel, nextLock, tunerView } from './format.ts';
import { useScreenWake, WakeNotice } from './useScreenWake.tsx';
import { Ruler } from './Ruler.tsx';
import { Icon } from './Icons.tsx';
import type { AppSettings } from '../store/types.ts';
import { A4_MAX, A4_MIN } from '../store/settings.ts';

const STATUS_ICON: Record<string, string> = {
  none: 'i-na', low: 'i-up', high: 'i-down', far: 'i-unsure', ok: 'i-ok', intune: 'i-ok', multi: 'i-unsure',
};

// 설정은 저장소(App)가 관리하고 props로 받는다(1단계 localStorage 임시 저장은 src/store/settings.ts가 옮김)
export function TunerScreen({ makeSource, settings, onSettings, noiseFloorDb, onInTune, startFirst }: {
  makeSource: () => AudioSource; settings: AppSettings; onSettings: (s: AppSettings) => void;
  /** 기기 보정의 잡음 RMS(dBFS). 있으면 튜너 잡음 게이트에 씀 */
  noiseFloorDb?: number;
  /** 6차 첫 실행 안내 2단계: 줄이 '맞음'이 된 프레임에서 그 줄 번호(1~4)로 호출(같은 줄 반복은 받는 쪽이 무시) */
  onInTune?: (stringNumber: 1 | 2 | 3 | 4) => void;
  /** 첫 실행 안내 중(위에 안내 막대가 큼): 시작 단추를 계기판 위에 두어 탭 막대 위에 보이게 */
  startFirst?: boolean;
}) {
  const [state, setState] = useState<SourceState>('idle');
  const [detail, setDetail] = useState<string>('');
  const [result, setResult] = useState<TunerResult | null>(null);
  const [rate, setRate] = useState<number | null>(null);
  // 줄 고정(줄 번호 1~4, null = 자동). 줄 칸을 누르면 고정, 다시 누르면 자동
  const [locked, setLocked] = useState<number | null>(null);
  const lockedRef = useRef<number | null>(null);
  const wake = useScreenWake(state === 'running');
  const session = useRef<TunerSession | null>(null);
  const pending = useRef<TunerResult | null>(null);
  const raf = useRef(0);

  useEffect(() => () => { cancelAnimationFrame(raf.current); void session.current?.stop(); }, []);

  async function start() {
    if (session.current) await session.current.stop();
    const s = new TunerSession(makeSource(), {
      onResult: (r) => {
        // render at most once per animation frame
        pending.current = r;
        if (!raf.current) raf.current = requestAnimationFrame(() => { raf.current = 0; setResult(pending.current); });
      },
      onState: (st, d) => { setState(st); setDetail(d ?? ''); },
    });
    session.current = s;
    try {
      await s.start(settings.tuning, settings.a4, noiseFloorDb);
      track('tuner-start'); // D9 E4
      s.setLockedString(lockedRef.current);
      setRate(s.info?.sampleRate ?? null);
    } catch {
      session.current = null; // state already reported by the source
    }
  }

  function update(next: AppSettings) {
    onSettings(next);
  }
  // 설정 탭 등에서 바뀐 값도 실행 중인 엔진에 반영
  useEffect(() => { session.current?.configure(settings.tuning, settings.a4); }, [settings.tuning, settings.a4]);

  function toggleLock(n: number) {
    const next = nextLock(lockedRef.current, n);
    lockedRef.current = next;
    setLocked(next);
    session.current?.setLockedString(next);
  }

  const v = tunerView(state === 'running' ? result : null, settings.a4);
  const strings = openStrings(settings.tuning);
  const standby = state !== 'running';
  const inTuneString = v.status === 'intune' && v.stringNumber ? v.stringNumber : null;
  useEffect(() => { if (inTuneString) onInTune?.(inTuneString as 1 | 2 | 3 | 4); }, [inTuneString]);

  const startBlock = state === 'idle' || state === 'stopped' || state === 'starting' ? (
    <div class="tuner-start">
      <button class="primary" data-testid="start" disabled={state === 'starting'} onClick={start}>
        {state === 'starting' ? '준비 중…' : '튜너 시작'}
      </button>
      <p>처음 한 번 마이크 ‘허용’을 누르세요.</p>
    </div>
  ) : null;
  return (
    <main class="tuner screen" data-testid="tuner-screen" data-wake={wake} data-locked={locked ?? ''}>
      <header class="appbar tuner-head">
        <h1>튜너</h1>
        <button class="chip" data-testid="tuning-chip" aria-label="튜닝 바꾸기"
          onClick={() => update({ ...settings, tuning: settings.tuning === 'standard' ? 'lowG' : 'standard' })}>
          {settings.tuning === 'standard' ? '표준 GCEA' : '로우 G'}
        </button>
      </header>

      <ol class="strings" aria-label="줄(누르면 그 줄 고정)">
        {strings.map((s) => (
          <li key={s.number}>
            <button type="button" class={`${v.stringNumber === s.number ? 'on' : ''}${locked === s.number ? ' locked' : ''}`} data-testid={`string-${s.number}`}
              aria-pressed={locked === s.number} aria-label={`${s.number}번 줄 ${s.name}${locked === s.number ? ' 고정됨, 누르면 자동' : ' 고정하기'}`}
              onClick={() => toggleLock(s.number)}>
              <b>{s.name}</b><span>{s.number}번 줄</span>{locked === s.number ? <small class="lock-tag">고정</small> : null}
            </button>
          </li>
        ))}
      </ol>
      <p class={`lock-line${locked ? ' on' : ''}`} data-testid="lock-line" aria-live="polite">{lockLabel(locked, strings.map((s) => s.name))}</p>
      <WakeNotice state={wake} />

      {state === 'denied' ? (
        <section class="card" data-testid="card-denied" role="alert">
          <h2>마이크를 쓸 수 없습니다</h2>
          <p>{micDeniedTunerText(currentPlatform())}</p>
          <button class="primary" onClick={start}>다시 시도</button>
        </section>
      ) : state === 'suspended' || state === 'interrupted' ? (
        <button class="card tap" data-testid="card-suspended" onClick={() => void session.current?.resume()}>
          <h2>탭하여 다시 시작</h2>
          <p>{state === 'interrupted' ? '전화나 다른 앱 때문에 소리 입력이 멈췄습니다.' : '소리 입력이 멈췄습니다.'}</p>
        </button>
      ) : state === 'busy' || state === 'nodevice' || state === 'unsupported' || state === 'error' ? (
        <section class="card" role="alert" data-testid="card-error">
          <h2>{state === 'busy' ? '마이크를 다른 앱이 쓰고 있습니다' : state === 'nodevice' ? '마이크를 찾지 못했습니다' : state === 'unsupported' ? '이 브라우저는 마이크 입력을 지원하지 않습니다' : '소리 입력을 시작하지 못했습니다'}</h2>
          <p>{state === 'busy' ? '그 앱을 닫고 다시 시도하세요.' : state === 'unsupported' ? unsupportedText(currentPlatform()) : detail}</p>
          <button class="primary" onClick={start}>다시 시도</button>
        </section>
      ) : null}

      {startFirst ? startBlock : null}
      {/* 7차 D2-1: 대기(시작 전·멈춤) = 흐림 대신 「대기」 글자 + 시계 모양, 계기는 위치 표시 없이. data-status는 그대로(none) */}
      <section class={`readout st-${v.status}${standby ? ' standby' : ''}`} aria-live="polite">
        <div class="gauge-panel">
          <div class="note" data-testid="tuner-note">{v.note}<sub>{v.octave}</sub></div>
          <div class="status" data-testid="tuner-status" data-status={v.status}>
            <Icon id={standby ? 'i-wait' : STATUS_ICON[v.status]} />{standby ? '대기' : v.statusText}
          </div>
          <p class="guide">{standby ? '' : v.guide}</p>
          <Ruler cents={v.centsValue} off={v.status === 'none'} status={v.status} standby={standby} />
          <div class="nums">
            <span class="cents" data-testid="tuner-cents" data-cents={v.centsValue ?? ''}>{v.cents}<small>센트</small></span>
            <span class="freq" data-testid="tuner-freq">{v.freq}</span>
          </div>
        </div>
        {/* 디자인 개선(12. 18.): 시작 전에도 계기판이 위에 보이게, 시작 단추는 계기판 바로 아래(첫 실행 안내 중에는 계기판 위) */}
        {startFirst ? null : startBlock}
        <p class="ref">
          <span class="ref-l">기준 A4</span>
          <button class="step" aria-label="기준음 내리기" onClick={() => update({ ...settings, a4: Math.max(A4_MIN, settings.a4 - 1) })}>−</button>
          <b data-testid="a4">{settings.a4}</b> Hz
          <button class="step" aria-label="기준음 올리기" onClick={() => update({ ...settings, a4: Math.min(A4_MAX, settings.a4 + 1) })}>+</button>
        </p>
        {rate ? <p class="rate">입력 {rate / 1000} kHz</p> : null}
      </section>
    </main>
  );
}
