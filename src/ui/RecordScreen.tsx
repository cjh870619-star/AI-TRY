/**
 * 검증 기록 모드(개발용, 설정의 버전 표시를 7번 누르면 열림): 지시문대로 연주 → 실시간 판정 + 원음 기록 →
 * 결과 JSON·WAV를 공유 시트 또는 다운로드로 기기에 저장. 녹음은 기기 밖으로 보내지 않는다.
 */
import { useMemo, useRef, useState } from 'preact/hooks';
import type { AppSettings, Calibration } from '../store/types.ts';
import { defaultCalibration, type Judgment, type SessionRecording } from '../dsp/eval/index.ts';
import { PracticeRunner } from '../practice/runner.ts';
import { instructionEvents, timingOnlyAt, validationInstructions } from '../practice/model.ts';
import { toEval } from '../practice/calibration-pick.ts';
import { encodeWav16, fileStem, recordJson, saveFiles } from '../practice/export.ts';
import { zipStore } from '../practice/zip.ts';
import { Banner, Stepper } from './Common.tsx';
import { Icon } from './Icons.tsx';
import { useScreenWake, WakeNotice } from './useScreenWake.tsx';
import { chordVerdictView, timingView } from './PracticeScreen.tsx';

export const APP_VERSION = '0.2.0';

export function RecordScreen({ settings, calibration, onClose }: { settings: AppSettings; calibration: Calibration | undefined; onClose: () => void }) {
  const list = useMemo(() => validationInstructions(settings.tuning), [settings.tuning]);
  const [i, setI] = useState(0);
  const [phase, setPhase] = useState<'ready' | 'running' | 'done' | 'error'>('ready');
  const [live, setLive] = useState<Judgment[]>([]);
  const [rec, setRec] = useState<SessionRecording | null>(null);
  const [msg, setMsg] = useState('');
  const [doneIds, setDoneIds] = useState<string[]>([]);
  // 묶음 내보내기용: 이번에 기록한 지시별 마지막 결과(JSON 글자 + 16비트 WAV). 메모리에만 둠
  const bundle = useRef(new Map<string, { stem: string; json: Uint8Array; wav: Uint8Array }>());
  const [bundleN, setBundleN] = useState(0);
  const runner = useRef<PracticeRunner | null>(null);
  const [bpm, setBpm] = useState(80);
  const ins = list[i]!;
  const wake = useScreenWake(phase === 'running');

  async function run() {
    setLive([]); setRec(null); setMsg('');
    const r = new PracticeRunner({
      calibration: (sr) => (calibration && calibration.sampleRate === sr ? toEval(calibration) : defaultCalibration(sr, settings.tuning, settings.a4)),
      tuning: settings.tuning, a4: settings.a4, bpm, beatsPerBar: 4, events: instructionEvents(ins, { timingOnly: timingOnlyAt(bpm) }), earphones: true, record: true,
    }, { onJudgments: (l) => setLive((p) => [...p, ...l]) });
    runner.current = r;
    setPhase('running');
    try {
      await r.start();
    } catch (e) {
      setMsg(`시작하지 못했습니다. ${(e as Error)?.message ?? ''}`);
      setPhase('error');
      return;
    }
    const wait = () => new Promise<void>((res) => { const t = setInterval(() => { if (r.ended || r.phase !== 'running') { clearInterval(t); res(); } }, 50); });
    await wait();
    const out = await r.finish();
    setLive((p) => [...p, ...out.list]);
    setRec(out.recording);
    if (out.recording) {
      const stem = fileStem(ins);
      bundle.current.set(ins.id, {
        stem,
        json: new TextEncoder().encode(JSON.stringify(recordJson(ins, out.recording, { appVersion: APP_VERSION, wavFile: `${stem}.wav` }), null, 1)),
        wav: encodeWav16(out.recording.pcm, out.recording.sampleRate),
      });
      setBundleN(bundle.current.size);
    }
    setDoneIds((d) => (d.includes(ins.id) ? d : [...d, ins.id]));
    setPhase('done');
  }

  async function save() {
    if (!rec) return;
    const stem = fileStem(ins);
    const json = recordJson(ins, rec, { appVersion: APP_VERSION, wavFile: `${stem}.wav` });
    const how = await saveFiles([
      { name: `${stem}.json`, type: 'application/json', data: JSON.stringify(json, null, 1) },
      { name: `${stem}.wav`, type: 'audio/wav', data: encodeWav16(rec.pcm, rec.sampleRate) as Uint8Array<ArrayBuffer> },
    ]);
    setMsg(how === 'shared' ? '공유 시트로 보냈습니다.' : '파일 2개(JSON, WAV)를 내려받았습니다.');
  }

  async function saveBundle() {
    const files = [...bundle.current.values()].flatMap((b) => [{ name: `${b.stem}.json`, data: b.json }, { name: `${b.stem}.wav`, data: b.wav }]);
    const now = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    const name = `uke-validation-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}.zip`;
    const how = await saveFiles([{ name, type: 'application/zip', data: zipStore(files, now) as Uint8Array<ArrayBuffer> }]);
    setMsg(`${how === 'shared' ? '공유 시트로 보냈습니다' : '내려받았습니다'}: 기록 ${bundle.current.size}개(${name}). PC에서 npm run bench:real -- <파일>로 다시 계산할 수 있습니다.`);
  }

  const judged = [...new Map(live.map((j) => [j.index, j])).values()].sort((a, b) => a.index - b.index);
  return (
    <div class="screen" data-testid="record-screen" data-wake={wake}>
      <header class="appbar">
        <button type="button" class="btn ghost" onClick={async () => { await runner.current?.finish(); onClose(); }}><Icon id="i-back" />설정</button>
        <h1 class="small">검증 기록 (개발용)</h1>
        <span class="appbar-gap" />
      </header>
      <div class="body">
        <Banner kind="info" title="지시대로 연주하면 판정과 원음을 함께 남깁니다">녹음은 이 기기에만 저장되고, 내보내기를 누를 때만 파일로 나옵니다. 클릭 4번 뒤 시작. 이어폰을 쓰세요.</Banner>
        <div class="field-row"><span class="muted num">{i + 1} / {list.length} · 완료 {doneIds.length}</span>
          <span class="btns2">
            <button type="button" class="btn icon" aria-label="이전 지시" disabled={i === 0 || phase === 'running'} onClick={() => { setI(i - 1); setPhase('ready'); }}><Icon id="i-back" /></button>
            <button type="button" class="btn icon" aria-label="다음 지시" disabled={i === list.length - 1 || phase === 'running'} onClick={() => { setI(i + 1); setPhase('ready'); }}><Icon id="i-back" class="flip" /></button>
          </span>
        </div>
        <p class="ins-text" data-testid="ins-text">{ins.text}</p>
        <div class="field-row"><b>빠르기</b><Stepper testid="rec-bpm" value={bpm} unit="BPM" min={40} max={160} step={5} downLabel="느리게" upLabel="빠르게" onChange={setBpm} /></div>
        <WakeNotice state={wake} />
        {calibration ? null : <Banner kind="unsure" title="보정 전">기본 보정값으로 판정합니다(원음은 그대로 기록).</Banner>}
        <button type="button" class="btn primary l block" data-testid="rec-start" disabled={phase === 'running'} onClick={() => void run()}>
          <Icon id="i-mic" />{phase === 'running' ? '기록 중…' : phase === 'done' ? '다시 기록' : '시작'}
        </button>
        {judged.length ? (
          <ol class="rec-list" data-testid="rec-judgments">
            {judged.map((j) => <li key={j.index}>{j.index + 1}번째: {chordVerdictView(j).text}, {timingView(j).text}{j.strings.length ? `, 줄 ${j.strings.map((v) => (v === 'ok' ? '○' : v === 'muted' ? '×' : '=')).join('')}` : ''}</li>)}
          </ol>
        ) : null}
        {phase === 'done' && rec ? (
          <>
            <button type="button" class="btn l block" data-testid="rec-save" onClick={() => void save()}>JSON·WAV 저장</button>
            <button type="button" class="btn ghost block" disabled={i === list.length - 1} onClick={() => { setI(i + 1); setPhase('ready'); }}>다음 지시</button>
          </>
        ) : null}
        {bundleN > 0 ? (
          <button type="button" class="btn l block" data-testid="rec-bundle" onClick={() => void saveBundle()}>기록 {bundleN}개 한 번에 저장(ZIP)</button>
        ) : null}
        {bundleN >= 30 ? <p class="foot-note">기록이 많으면 메모리를 많이 씁니다. 30개쯤에서 한 번 저장하고 이어 가세요.</p> : null}
        {msg ? <p class="foot-note" role="status" data-testid="rec-msg">{msg}</p> : null}
      </div>
    </div>
  );
}
