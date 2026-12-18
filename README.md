# Wassup Ukulele (우쿨렐레 연습 앱)

아이폰(사파리)과 갤럭시(크롬·삼성 인터넷)에서 쓰는 우쿨렐레 연습 웹앱(PWA)입니다. 무료이며 광고·결제·계정·서버가 없습니다. 하단 탭 4개(튜너 / 라이브러리 / 코드 / 설정), 악보 보기(반주 재생·현재 줄 강조), 악보 가져오기(iOS 단축어 → URL 해시 또는 클립보드), 기기 보정, 연습 평가(실시간 판정·결과·기록 저장), 개발용 검증 기록 모드를 갖췄습니다.
코드 탭: 192개 코드 찾기(검색·근음별·기초 코드 20개), 상세(큰 운지·잡는 순서·팁·구성음·소리 듣기), 마이크로 한 번 쳐서 코드·줄별 울림 확인(결과는 저장하지 않음).

## 1. 준비

- Node.js 20 이상(작성 환경 22.23.5), npm 10
- 브라우저 시험(Playwright): Playwright 자체 Chromium 또는 시스템 Chrome
  - 자체 Chromium을 쓰려면 `npx playwright install chromium` 후 `PW_BUNDLED=1`을 붙여 실행
  - 아니면 `/usr/bin/google-chrome`을 자동으로 쓰고, 다른 경로는 `CHROME_PATH=/경로/chrome`으로 지정

```bash
cd app
npm install
```

## 2. 명령

| 목적 | 명령 | 결과 |
|---|---|---|
| 단위 시험 | `npm test` | Vitest(Node): 생성기·피치 엔진·악보/가져오기 모듈·저장소(fake-indexeddb)·운지 그림 스냅숏·단축어 코드 |
| 튜너 정확도 측정 | `npm run bench:tuner` | 평가용 시드(단일음 11~13, 줄 전환 11~13)로 측정해 `reports/accuracy-tuner.json` 기록, 기준 미달이면 종료 코드 1 (약 10~15분) |
| 튜너 조정용 측정 | `npm run bench:tuner -- --split train` | 조정용 시드(단일음 1~3, 줄 전환 1~2). 임계값은 이 시드로만 정함. 보고서 파일을 덮어쓰므로 끝나면 평가용으로 다시 실행 |
| 빠른 측정(격자 1/10) | `npm run bench:tuner -- --quick` | 같은 파일에 `mode: "quick"`로 기록 (약 1분) |
| 코드 일치 정확도 | `npm run bench:chord` | `reports/accuracy-chord.json` (약 1.5분, `-- --quick` 약 20초) |
| 안 울린 줄 정확도 | `npm run bench:strings` | `reports/accuracy-strings.json` (약 2분, 수치 보고용이라 종료 코드 항상 0) |
| 온셋·박자 정확도 | `npm run bench:onset` | `reports/accuracy-onset.json` (약 7.5분, `-- --quick` 약 45초) |
| **연습 평가 실시간 경로(정식 지표)** | `npm run bench:session` | 앱과 같은 실시간 세션 경로로 코드 일치·박자를 측정 → `reports/accuracy-session.json`(개발팀 D) |
| 코드 확인 정확도(코드 탭) | `npm run bench:chordcheck` | 한 번 치기 확인 엔진을 실시간 경로로 측정 → `reports/accuracy-chordcheck.json`(평가 시드 5~9, `-- --quick` 빠른 측정). 한계(재작업 2 뒤, 평가 시드, 합성음 기준, 사용자 승인 하에 배포 2026. 12. 6.): 정상 일치 97.8%·오거부 0%·혼동 수용 0.9%는 기준 충족. 미달 3건 — ① 줄 하나 뮤트 탐지(판정 가능 기준) 79.3%(목표 80%, SNR 20dB에서 더 낮음) ② 정상 줄 '안 울림' 오표시(신뢰도 high·medium, 보정 있음) 약한 스트럼 2.5%·업 스트럼 2.5%·기초 밖 코드 5.0%(목표 2%) ③ 0.15~0.8초 안 빠른 다시 치기에서 유령 결과 1/400. 화면은 high가 아니면 '안 울렸을 수 있음'으로 약하게 표시하고, 빨간 고칠 점은 high 또는 같은 줄 연속 2번일 때만 띄움. 실기기 녹음으로 재측정 필요 |
| 보정 정확도 | `npm run bench:calibration` | 줄 f0·루프백 지연(콘솔 출력) |
| **실녹음 평가** | `npm run bench:real -- <폴더 또는 .zip>` | 검증 기록 모드로 내보낸 JSON+WAV(또는 묶음 ZIP)를 D 엔진·튜너 엔진으로 다시 판정 → `reports/accuracy-real.json`(개방현 판별, 정상 코드 일치·오거부, 막은 줄 검출, 박자, 기록 당시 판정과 같은 비율). `--out <파일>`로 위치 변경 |
| 반주 시험만 | `npm run test:accomp` / `npm run e2e:accomp` | 개발팀 E 단위·브라우저 시험 |
| 시험용 음원 만들기 | `npm run fixtures` | `test/fixtures/` 합성 WAV 3개(튜너 A4+7센트, 보정 시퀀스, 연습 시퀀스) |
| 브라우저 시험 | `npm run e2e` | 시험용 WAV 생성 → 빌드 → 미리보기 서버 → Chromium 프로젝트 3개(아래 6장), 작업자 1개 |
| 형식 검사 | `npm run typecheck` | TypeScript strict(소스 + 시험 전체) |
| 빌드 | `npm run build` | 앱 소스 형식 검사(`tsconfig.build.json`) → `dist/` 정적 파일 + 서비스 워커(sw.js) |
| 로컬 미리보기 | `npm run preview` | http://localhost:4173/ |
| 개발 서버 | `npm run dev` | http://localhost:5173/ |

### 실기기 점검
- 갤럭시: [docs/android-checklist.md](docs/android-checklist.md) (첫 화면 안내, 마이크 권한 경로, 공유 메뉴로 곡 가져오기, 곡 링크 보내기, 큰 글씨)
- 앱 전체: [docs/iphone-checklist.md](docs/iphone-checklist.md) (튜너 기준음 50종, 홈 화면·사파리 탭 마이크, 가져오기 10회 연속, 단축어, 보정, 연습 평가, 실녹음 기록 → `bench:real`)
- 반주: [docs/accomp-iphone-checklist.md](docs/accomp-iphone-checklist.md)

### 아이폰에서 직접 확인하려면
마이크는 HTTPS(또는 localhost)에서만 열립니다. 가장 쉬운 방법은 GitHub Pages(무료)입니다.

1. GitHub에서 새 저장소를 만듭니다(예: `uke`, 공개).
2. 이 `app` 폴더에서 빌드합니다: `npm ci && npm run build` → `dist/` 폴더가 생깁니다.
3. `dist/` 안의 파일 전부를 저장소의 `gh-pages` 가지 맨 위에 올립니다.
   ```bash
   cd dist
   git init -b gh-pages && git add -A && git commit -m "앱 배포"
   git remote add origin https://github.com/<내 아이디>/uke.git
   git push -f origin gh-pages
   ```
   저장소 → Settings → Pages → Build and deployment에서 Source를 **Deploy from a branch**, Branch를 `gh-pages` / `/(root)`로 저장합니다.
4. 1~2분 뒤 `https://<내 아이디>.github.io/uke/` 가 열립니다(Settings → Pages 맨 위에 주소가 보임). 앱은 상대 경로(`base: './'`)로 빌드되어 하위 경로에서도 동작합니다.
5. 아이폰 사파리로 그 주소를 엽니다. 처음 '튜너 시작'을 누르면 마이크 허용을 묻습니다. 홈 화면 앱으로 쓰려면 공유 → '홈 화면에 추가'.
6. 고친 뒤 다시 올릴 때는 2~3을 반복합니다. 서비스 워커가 새 버전을 받으면 다음 실행 때 바뀝니다.

Firebase Hosting을 쓰면 `firebase init hosting`(공개 폴더 `dist`, 단일 페이지 앱 '아니요') → `firebase deploy`. 어느 쪽이든 앱 주소가 정해지면 단축어 코드의 `APP_URL`을 그 주소로 바꿉니다(앱 안 [코드 복사]는 자동).

## 3. 구조

```
src/
  dsp/            순수 TS 분석 엔진 (DOM 없음, Node에서 직접 시험)
    fft.ts        기수 2 FFT
    biquad.ts     필터(튜너 전처리: 고역 통과 120 Hz + 저역 통과 1.5 kHz)
    pitch.ts      YIN(FFT 차분 함수, 포물선 보간, 약수 주기 검사)
    comb.ts       배음 상쇄 빗살 필터(앞 줄이 울리는 중 줄 전환 처리)
    tuning.ts     표준 GCEA / 로우 G 개방현
    tuner.ts      createTuner({sampleRate, tuning, a4}).push(block) → 결과 | null
  audio/
    source.ts             입력원 어댑터 인터페이스 AudioSource
    web-mic-source.ts     getUserMedia → AudioWorklet('capture') 구현
    capture.worklet.ts    128샘플 블록 → 1024샘플 묶음 → MessagePort
    dsp.worker.ts         Web Worker: PCM 받아 튜너 엔진 실행
    tuner-session.ts      입력원 ↔ 워커 연결, 결과를 화면에 전달
    eval.worker.ts        보정(CalibRecorder)·연습 평가(D 엔진 세션) 워커, 소음 감시
  practice/       보정·연습 평가 연결(개발팀 C 2차)
    calib-recorder.ts 보정 진행(순수 TS), runner.ts 연습 실행기(마이크+클릭 같은 시계), eval-mic.ts 마이크↔워커
    model.ts        박 이벤트·요약·마디별·저장 형식·검증 지시 세트, noise-monitor.ts, calibration-pick.ts, export.ts(WAV·JSON)
  music/          악보 모듈(개발팀 B): ChordPro, 코드 이름, 조옮김, 쉬운 코드, 운지 사전
  import/         가져오기 모듈(개발팀 B): 페이로드 검증, 사이트 파서(개인 가져오기를 켠 경우만), 범용 파서, 해시·클립보드 수신
  store/          저장소 계층(개발팀 C)
    types.ts        Song·PracticeSession·Calibration·AppSettings, Store 인터페이스, 오류 코드
    idb-store.ts    IndexedDB 구현(DB 'uke' v1: songs/sessions/calibrations/settings, 단계별 MIGRATIONS)
    memory-store.ts IndexedDB를 못 열 때 대체(경고 배너 표시)
    settings.ts     앱 설정 검증, 1단계 localStorage 튜너 설정 옮기기
    index.ts        openStore(), requestPersistOnce()(navigator.storage.persist 첫 실행 1회)
  ui/             Preact 화면, tokens.css(디자인팀 13_design 그대로 복사)
    App.tsx         탭·화면 전환, 해시/클립보드 수신, 저장
    CalibrationScreen.tsx, PracticeScreen.tsx, RecordScreen.tsx  보정·연습 평가·검증 기록
    TunerScreen.tsx 튜너(개발팀 A), LibraryScreen.tsx, SongScreen.tsx, SettingsScreen.tsx, ImportScreens.tsx
    ChordDiagram.tsx 운지 그림 SVG(4줄·5프렛·손가락 번호·바레·nfr·왼손 반전)
    song-view.ts    조옮김→쉬운 코드→화면 줄 계산(순수 함수), import-receive.ts 수신·곡 만들기
    builtin.ts      기본곡 연결(src/builtin/index.ts 의 builtinSongs, 없으면 예시곡 1개)
docs/
  shortcut-guide.md iOS 단축어 '우쿨렐레로 보내기' 만드는 법
  shortcut.js       단축어 'JavaScript 실행'에 넣는 공개용 코드(선택한 글·<pre>만. 앱이 ?raw로 읽어 주소를 채워 보여 줌)
  shortcut-personal.js 개인 가져오기를 켠 경우에만 보여 주는 개인용 단축어 코드
test/
  gen/            합성음·증강 생성기(Karplus-Strong, 백색·분홍 잡음, 잔향, 마이크 근사, 시드 PRNG)
  unit/           Vitest 단위 시험
  bench/          정확도 측정(bench:tuner)
  e2e/            Playwright 시험
  fixtures/       e2e용 합성 WAV(npm run fixtures로 다시 생성)
reports/accuracy-{tuner,chord,strings,onset}.json (벤치 결과), accuracy-real.json(bench:real)
```

### 다른 입력원(예: Capacitor 네이티브 플러그인) 붙이는 법
`AudioSource`를 구현해 `start(pcmPort)`에서 받은 `MessagePort`로 `{type:'pcm', data: Float32Array}`를 보내면 됩니다. 분석 엔진(`src/dsp`)과 워커는 그대로 씁니다. 워커 없이 직접 쓰려면:

```ts
import { createTuner } from './src/dsp/tuner.ts';
const tuner = createTuner({ sampleRate: 48000, tuning: 'standard', a4: 440 });
const r = tuner.push(block); // Float32Array, 길이 자유(보통 128). 새 분석 프레임이 나오면 결과, 아니면 null
```

## 4. 연습 평가·보정

| 화면 | 흐름 | 구현 |
|---|---|---|
| 기기 보정(설정 → 보정하기, 또는 연습 시작 때 안내) | 보정 시작 → 조용히 2초 → 4번 줄부터 각 2회 튕김 → 스피커 클릭 8번(루프백) → 실패하면(또는 첫 화면에서 '탭으로 재기'를 고르면) 탭: 클릭 0.6초 간격 최대 32번, 기본은 책상·몸통 두드림 소리를 마이크로 받고(D 온셋 검출, 화면 터치 지연 없음) 화면 누르기는 대체 수단. 탭마다 D `evaluateTapCalibration`으로 확정(8탭 이상·예상 오차 ≤15ms)·계속·다시, 3번 연속 다시면 '루프백 다시 시도'·'보정 없이 진행' 선택 → 저장 | `src/practice/tap-cal.ts`·`mic-tap.ts`, `src/practice/calib-recorder.ts`(워커 안에서 D 엔진 measureNoiseFloor·measurePluck·measureLatencyLoopback 사용, YIN으로 어느 줄인지 판별), `CalibrationScreen.tsx`. 저장소 `calibrations`, 튜너는 보정 잡음 RMS를 잡음 게이트에 씀 |
| 연습 평가(악보 → 연습 시작) | 보정 확인 → 빠르기(곡의 50~100%, 기본 75%)·스피커/이어폰 → 시작 → 클릭 4번 → 박마다 다운 1회 → 실시간 판정 → 결과 → 기록 저장 | `src/practice/runner.ts`: AudioContext 하나를 마이크(`WebMicSource(ctx)` → AudioWorklet이 블록 시각 `t`를 붙여 `eval.worker.ts`로)와 E의 `AccompPlayer.countIn`(카운트인 + 곡 끝까지 메트로놈 클릭)이 같이 씀 → D 엔진 `createPracticeSession`. 반주는 끄고 클릭만. 스피커면 클릭 가림(maskClicks) 켬 |
| 결과 | 코드 일치율(불확실 제외), 박자 정확률(빠름·느림·놓침 수), 자주 안 울린 줄 상위 2개(신뢰도 high만 셈, medium은 '약한 판정'으로 따로), 줄 구분 불가 수, 마디별(누르면 그 마디부터), 느리게 다시(−10%), 다시 연습 | `src/practice/model.ts` |
| 예외 | 보정 없음 → 안내(지금 보정 / 보정 없이 시작=기본값) / 카운트인 중 소음이 보정 잡음 +20dB 넘으면 경고 / 8박 연속 소리 없음 → 자동 일시정지, 그 마디부터 이어서 / 화면 숨김 → 멈추고 결과 저장 | `noise-monitor.ts`, `PracticeScreen.tsx` |
| 검증 기록 모드(개발용) | 설정 아래 '버전' 글자를 3초 안에 7번 → 지시(개방현 4줄 각 3회, 코드 10종 × 정상 3 + 줄 하나 막기 4) → 시작 → 판정 + 원음 → JSON·WAV 저장(공유 시트, 안 되면 다운로드) | `RecordScreen.tsx`, `src/practice/export.ts`. 원음은 기기에만 |

- 평가 범위(QA 지적 16에 대한 결정): 곡의 스트로크 패턴 전체가 아니라 **박마다 다운 1회**만 판정한다. 업 스트로크·패턴 박자는 판정하지 않는다(화면에 안내).
- **120 BPM 초과**(PM 결정): 코드·줄 판정을 끄고 박자만 판정한다. 준비 화면에 안내, 진행 중 '박자만', 결과의 코드 일치는 '–'.
- **줄 점검**: 시작 전 화면이 '4번 줄 G를 튕기세요 → 3번 줄 C …'처럼 줄을 하나씩 지시하고, 그 줄을 기대 줄로 ±250센트까지 받아 측정(많이 풀린 줄도 인식). ±15센트 밖이면 바로 [튜너 열기], 끝나면 [튜너 열기]/[그냥 시작], 1분 동안 소리가 없으면 마이크를 끔(`src/practice/tune-check.ts`, 최근 4초만 보관). 보정의 줄 단계도 같은 방식.
- **튜너 줄 고정**: 튜너 화면의 줄 칸을 누르면 그 줄만 듣고(다시 누르면 자동), '4번 줄 G 고정 · 다시 누르면 자동'을 표시. 엔진 쪽 `setLockedString`(개발팀 A)이 있으면 워커가 전달. 자동 모드에서 엔진이 '여러 줄 울림'(`status: 'multi'`)을 주면 '여러 줄 울림 — 한 줄씩 튕기세요' 표시.
- **화면 꺼짐 방지**: 튜너 측정·보정·연습·검증 기록 중 Screen Wake Lock을 잡고, 화면이 다시 보이면 다시 잡는다. 미지원·거부면 '자동 잠금을 길게 바꾸세요' 안내(`src/practice/wake-lock.ts`).
- 검증 기록 모드는 지시마다 [JSON·WAV 저장] 외에 **[기록 N개 한 번에 저장(ZIP)]**(압축 없는 ZIP, `src/practice/zip.ts`)을 제공한다. 메모리에만 두므로 30개쯤에서 한 번 저장 권장.
- 줄 칸 표시: 신뢰도 high '안 울림'은 진하게, medium(옥타브 겹침)은 '안 울림?'으로 약하게(점선 테두리), 유니즌(low)은 '구분 불가'(점선 원). 다른 코드를 친 박은 줄 판정을 '판정 없음'으로 숨김.

## 5. 가져오기 흐름

| 경로 | 조작 | 앱 쪽 처리 |
|---|---|---|
| 사파리 탭 | 공유 → 우쿨렐레로 보내기 → [저장하고 악보 열기] (3번) | 시작 때와 `hashchange`에서 `#import=`(압축) 또는 `#importraw=`(비압축, iOS 16.4 미만) 해독 → 미리보기 → 저장 후 `history.replaceState`로 해시 제거 |
| 홈 화면 앱 | 공유 → 보내기(클립보드 복사) → 앱 열기 → 배너 → 붙여넣기 허용 → 저장 | 앱이 앞으로 오면(`visibilitychange`) 홈 화면 모드일 때만 '클립보드에 곡이 있습니다 — 가져오기' 배너. 누를 때만 `navigator.clipboard.readText()` |
| 직접 붙여넣기 | 가져오기 → 텍스트 붙여넣기 → 다음 → 저장 | 범용 파서 |

- 미리보기: 제목·가수·키(고칠 수 있음), 인식한 코드(운지 없는 코드는 점선), 인식 못 한 코드 안내, 처음 8줄. 같은 주소의 곡이 있으면 [덮어쓰기] / [새 곡으로 저장].
- 실패: 사유별 문구(받은 내용이 잘림, 코드 없음, 너무 큼 등) + 원인 코드.
- 단축어 만드는 법: `docs/shortcut-guide.md` (앱 안 '단축어 설정 방법 보기'에서도 주소가 채워진 코드를 복사 가능)

### 개인 가져오기(기본 꺼짐)

- 설정 → **개인 가져오기(코드 사이트 악보 읽기)** 토글. 기본 꺼짐이고, 이 설정이 생기기 전부터 쓰던 기기도 꺼짐으로 시작합니다(`src/store/settings.ts` `personalImportOn`).
- 꺼져 있으면: 직접 붙여 넣은 글, 페이지에서 선택한 글, 다른 사이트의 `<pre>` 블록 같은 **범용 텍스트**(`[C]` 인라인, 가사 위 코드 줄, ChordPro)만 가져옵니다. 사이트 전용 파서가 맡는 주소의 페이로드와 사이트 전용 `[코드][박]` 형식은 해석하지 않고 '설정 → 개인 가져오기를 켜면 개인 연습용으로 가져올 수 있습니다' 안내와 [설정 열기]를 보여 줍니다(`src/import` `isPersonalSource`, 실패 코드 `personal-off`).
- 켜는 법(3단계): 안내 화면 [설정 열기] → 토글 켜기 → [다시 가져오기](방금 받은 내용을 다시 보낼 필요 없음, 메모리에만 보관). 설정 탭에서 미리 켜 두면 이후에는 예전과 똑같이 동작합니다.
- 꺼져 있으면 사이트 전용 파서가 맡는 코드 사이트 주소에서 보낸 글은 사용자가 직접 선택한 글도 받지 않습니다(보수적 기준, 안내 문구에 표시).
- 단축어는 둘입니다. 공개용 `docs/shortcut.js`는 선택한 글과 보이는 `<pre>`만 읽고, 앱의 '단축어 설정 방법 보기'는 기본으로 이것만 보여 줍니다. 개인용 `docs/shortcut-personal.js`(코드 사이트 전용 읽기 포함)는 개인 가져오기를 켠 경우에만 그 화면에 나옵니다.
- 개인 가져오기를 켠 경우의 사이트별 동작은 `docs/shortcut-guide.md` 10장 '개인 가져오기를 켠 경우'에 있습니다. 가져온 곡은 개인 연습용이며 이 기기 안에만 저장됩니다. 다른 사람과 공유하지 마세요.

## 6. 다른 팀 연결 자리

- **기본곡(콘텐츠팀)**: `src/builtin/index.ts`에서 `export const builtinSongs: {id,title,chordpro,license,category?,melody?}[]`. 라이브러리 '기본 곡집'(5차)은 `category`(없으면 license로 추정: public-domain → 민요·옛 노래, original → 창작곡, 'progression' → 코드 진행 연습)로 분류하고, 난이도(곡 코드의 운지 사전 난이도 최고값: 2 이하 쉬움·3 보통·4 이상 어려움, 쉬움이어도 코드 6종 이상이면 보통)·사용 코드·곡 출처(ChordPro `{lyricist}`·`{composer}`·license·`#` 주석)를 자동으로 계산합니다(`src/ui/songbook.ts`). `import.meta.glob`으로 읽으므로 파일이 없어도 빌드되고(예시곡 1개), 생기면 그대로 연결됩니다. 기본곡의 조옮김·쉬운 코드 보기 설정은 settings `view:<id>`에 저장.
- **반주 바(개발팀 E)**: `src/ui/accomp/PlaybackBar.tsx`가 악보 보기 하단에 자동으로 붙습니다. `onPosition.lineIndex`로 악보의 현재 줄을 강조(`.ln.now`, aria-current)하고 화면 가운데로 스크롤합니다. props(`src/ui/SongScreen.tsx`): `song`, `chordpro`(조옮김·쉬운 코드 반영, `[C:4]` 박 포함), `bpm`, `timeSig`, `strumPatternId`, `settings`(tuning·a4·hand).
- **연습 평가 엔진(개발팀 D)**: `src/dsp/eval`을 워커에서 그대로 씀(수정 없음).
- **2단계 앱 포장**: 화면은 `Store` 인터페이스만 씁니다. 네이티브 저장소는 같은 인터페이스 구현을 `openStore()`에서 고르면 됩니다. 공유 확장 수신은 `import-receive.ts`의 `receive` 흐름(페이로드 `{v:1,url,title,html|text}`)에 연결합니다.

## 7. 브라우저 시험 구성

| 프로젝트 | 가짜 마이크 WAV | 시험 |
|---|---|---|
| chromium | `a4_plus7c_48k.wav`(A4+7센트) | 튜너, 오프라인, 탭·가져오기·라이브러리·악보·설정, 반주(E), 현재 줄 강조 |
| calib | `calib_seq_48k.wav`(잡음 3초 → 4줄 각 2회) | 보정 화면 끝까지(루프백 실패 → 두드림 탭 경로 확인 → 화면 탭 일정 → 확정 / 들쭉날쭉 → 다시 ×3 → 보정 없이 진행) |
| practice | `practice_seq_48k.wav`(%noloop, 박 0 = 4.0초, C·Am·F·G7 박마다 다운, 라벨은 `test/gen/eval-fixtures.ts`) | 연습 평가 판정 = 라벨, 자동 일시정지, 화면 숨김, 검증 기록 JSON·WAV |

- 가짜 마이크는 앱의 클릭을 듣지 못하므로 시험만 `window.__ukeE2E = { beat0FileSec: 4 }`로 박 0을 파일 시간축에 맞춥니다(실제 앱에서는 쓰지 않음). 크롬 가짜 마이크의 시작 지연(실측 10~31ms)은 시험용 보정값의 지연 20ms로 둡니다.
- `workers: 1`: 시간에 민감한 시험(반주 실시간 예약, 연습 판정)을 브라우저 여러 개와 동시에 돌리지 않기 위함.

## 8. 보안·외부 호출
- 외부 CDN·글꼴·URL 호출 없음(모든 파일 번들). CSP(index.html 메타): `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self'; worker-src 'self'; connect-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'` — `'unsafe-inline'`·`blob:` 없음. 앱 화면 e2e(test/e2e의 app·tuner·offline·calib·practice: 튜너·가져오기·악보·현재 줄 강조·보정·줄 점검·연습·검증 기록·라이선스 화면)가 `test/e2e/fixtures.ts`로 `securitypolicyviolation`과 페이지 오류 0건을 확인합니다. 반주 e2e(accomp-*, 개발팀 E)는 이 걸이를 쓰지 않습니다(live·melody는 페이지 오류만, render는 없음).
- 배포 호스트에서는 HTTP 헤더로 `Content-Security-Policy`(위 값 + `frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`를 주는 것을 권장합니다(meta로는 frame-ancestors를 걸 수 없음).
- 가져오기 링크(`#import=`)는 읽자마자 주소창에서 지우고, 연습·보정·검증 기록 중에는 끝난 뒤 엽니다. 미리보기에 '링크로 받은 내용 / 클립보드에서 읽은 내용'을 표시합니다.
- 단축어는 선택한 글이나 보이는 `<pre>` 같은 악보 부분만(개인용 단축어는 사이트 전용 악보 블록과 제목·가수 값·원키 한 줄도), 숨은 글·주석·쿼리 없이 보냅니다. 셋 다 없으면 아무것도 보내지 않고 앱이 '악보 부분을 찾지 못했습니다 — 선택한 뒤 다시 보내세요'를 보여 줍니다(`#import-none=`). 사본이 사파리 방문 기록·클립보드에 남을 수 있음과 지우는 법은 [docs/shortcut-guide.md](docs/shortcut-guide.md) 8장.
- 가져온 글·제목은 텍스트 노드로만 그립니다(innerHTML 없음). 해시·클립보드 입력은 크기 한도·형식 검증 후 `normalizePayload`를 거칩니다. 앱은 가져온 곡의 주소에 접속하지 않습니다.
- 비밀키 없음. 마이크 소리는 기기 안에서만 분석합니다. 검증 기록 모드에서만 원음을 파일로 내보낼 수 있고(사용자가 누를 때), 전송하지 않습니다.

## 9. 라이선스
앱 코드 MIT. 번들에 들어가는 의존성: preact(MIT), workbox-window(MIT). 빌드 때 `dist/THIRD_PARTY_LICENSES.txt`(번들에 실제로 들어간 패키지의 라이선스 전문)를 만들고, 설정 → 오픈소스 라이선스 화면에서 보여 줍니다(`vite.config.ts`의 thirdPartyLicenses). 시험 전용: fake-indexeddb(Apache-2.0), preact-render-to-string(MIT), jsdom(MIT). 개발 도구 의존성은 MIT/Apache-2.0/BSD/ISC 등 허용 라이선스(GPL·AGPL 없음).
