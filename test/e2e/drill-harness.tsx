// e2e 전용 시험대(drill.spec.ts가 vite 개발 서버로 띄움): App 연결 없이 DrillScreen만 실제 저장소·마이크·워커 경로로 띄운다.
// 쿼리: theme=light|dark, initial=C|Am. 보정값은 window.__drillCal(테스트가 넣음)을 저장소에 넣고 시작한다.
import { render } from 'preact';
import { IconDefs } from '../../src/ui/Icons.tsx';
import { DrillScreen } from '../../src/ui/DrillScreen.tsx';
import { openStore, DEFAULT_SETTINGS, type Calibration } from '../../src/store/index.ts';
import workletUrl from '../../src/audio/capture.worklet.ts?worker&url';
import '../../src/ui/tokens.css';
import '../../src/ui/styles/base.css';
import '../../src/ui/styles/tuner.css';
import '../../src/ui/styles/songs.css';
import '../../src/ui/styles/chords.css';

const q = new URLSearchParams(location.search);
if (q.get('theme')) document.documentElement.dataset.theme = q.get('theme')!;
const w = window as unknown as { __drillCal?: Calibration & { noiseFloorDb: number[] | Float32Array }; __drillBack?: number; __drillCalOpen?: number; __drillReady?: boolean };

(async () => {
  // 개발 서버는 파일을 처음 요청할 때 변환하므로, 마이크를 연 뒤 캡처 워클릿을 늦게 받으면 가짜 WAV 앞부분을 놓쳐
  // 시간축이 어긋난다(실측: 모든 박이 '빠름'). 실제 앱(빌드 번들)에는 없는 일이라 시험대에서 미리 받아 둔다.
  await fetch(workletUrl).then((r) => r.text());
  try { const c = new AudioContext(); await c.audioWorklet.addModule(workletUrl); await c.close(); } catch { /* 미리 받기 실패는 무시 */ }
  const store = await openStore();
  if (w.__drillCal) await store.putCalibration({ ...w.__drillCal, noiseFloorDb: new Float32Array(w.__drillCal.noiseFloorDb) });
  const init = q.get('initial')?.split('|') as [string, string?] | undefined;
  render(
    <div class="app">
      <IconDefs />
      <DrillScreen store={store} settings={{ ...DEFAULT_SETTINGS, tuning: (q.get('tuning') as 'standard' | 'lowG') ?? 'standard' }} initial={init}
        onBack={() => { w.__drillBack = (w.__drillBack ?? 0) + 1; }} onOpenCalibration={() => { w.__drillCalOpen = (w.__drillCalOpen ?? 0) + 1; }} />
    </div>,
    document.getElementById('app')!,
  );
  w.__drillReady = true;
})();
