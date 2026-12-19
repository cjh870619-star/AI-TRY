/**
 * 앱 진입: 하단 탭(튜너/라이브러리/코드/설정) + 전체 화면(악보 보기, 가져오기 미리보기·실패, 붙여넣기, 단축어 안내).
 * 가져오기 수신: ① URL 해시(#import= / #importraw=, 시작 때와 hashchange) ② 홈 화면 앱 클립보드 배너(누를 때만 읽음).
 * 4차(개발팀 I): 연습 기록 화면, 할 줄 아는 코드(설정 KNOWN_CHORDS_KEY), 코드 전환 연습 화면(개발팀 H의 DrillScreen) 연결.
 * 5차(개발팀 K): 기본 곡집(분류·난이도·출처, ./songbook.ts), 개인 가져오기 설정(기본 꺼짐) —
 *   가져오기는 설정을 읽은 뒤 해석하고, 꺼짐으로 막히면 안내 → [설정 열기] → 켜기 → [다시 가져오기](받은 내용은 메모리에만).
 */
import type { ComponentType } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { IconDefs, Icon } from './Icons.tsx';
import { TunerScreen } from './TunerScreen.tsx';
import { WebMicSource } from '../audio/web-mic-source.ts';
import { TabBar, type Tab } from './TabBar.tsx';
import { LibraryScreen } from './LibraryScreen.tsx';
import { CatalogScreen } from './CatalogScreen.tsx';
import { CATALOG, catalogSongId, receiveCatalogSong } from '../catalog/index.ts';
import { captureUtm, chooseAnalytics, setAnalytics, track, trackOpen } from '../analytics/index.ts';
import { ANALYTICS_KEY, UNSET, normalizeAnalytics, songTag, type AnalyticsRecord } from '../analytics/track.ts';
import { AnalyticsConsent, consentAllowed } from './AnalyticsConsent.tsx';
import { AboutScreen } from './AboutScreen.tsx';
import { PrivacyScreen } from './PrivacyScreen.tsx';
import { BackupSection, saveFile } from './BackupSection.tsx';
import { backupFileName, makeBackup, parseBackup, restoreBackup, type Backup, type RestoreContext } from '../store/backup.ts';
import { GOAL_KEY, goalView, normalizeGoal, type PracticeGoal } from '../practice/practice-goal.ts';
import { dateDay, normalizeStages, STAGE_KEY, stageIdForLesson, upsertStage, type StageEvent } from '../stage/stage.ts';
import { StageCard, StageScreen } from './StageScreen.tsx';
import { isReturnAfter7d, localClock, mondayOf, weekStreak } from './history-model.ts';
import { useBackNavigation } from './nav-back.ts';
import type { PlayAlongRecord } from './accomp/PlaybackBar.tsx';
import { LessonScreen, type LessonSong } from './LessonScreen.tsx';
import { TipsScreen } from './TipsScreen.tsx';
import { tipForPattern } from '../tips/tips-content.ts';
import { LESSONS_KEY, decodeLesson, isLessonHash, lessonId, normalizeLessons, upsertLesson, type LessonSet } from '../lesson/lesson.ts';
import { sheetSizeOf } from '../store/settings.ts';
import { SettingsScreen } from './SettingsScreen.tsx';
import { SongScreen } from './SongScreen.tsx';
import { ImportFailScreen, ImportPreview, ImportSheet, PasteScreen, ShortcutGuide } from './ImportScreens.tsx';
import { Banner } from './Common.tsx';
import { applyTheme, keepBootTheme, readMirror, StyleContext, type Theme } from './theme.ts';
import {
  styleOf, schemeOf,
  openStore, requestPersistOnce, loadAppSettings, saveAppSettings, DEFAULT_SETTINGS, STORE_ERROR_TEXT, toStoreError, KNOWN_CHORDS_KEY, personalImportOn, SETTINGS_KEY,
  type AppSettings, type PersistState, type PracticeSession, type Song, type Store,
} from '../store/index.ts';
import { fail, type ImportFailure, type ImportPayload, type ImportSuccess } from '../import/index.ts';
import {
  isImportHash, isStandalone, receiveFromClipboard, receiveFromHash, receiveFromPaste, receivePayload, shouldOfferClipboard, songFromImport,
  takeImportHash, type Received, type ReceiveChannel,
} from './import-receive.ts';
import { buildBook } from './songbook.ts';
import { isShareQuery, receiveFromShare, takeShareQuery } from './share-target.ts';
import { builtinToSong, builtinViewKey, loadBuiltinSources } from './builtin.ts';
import { CalibrationScreen } from './CalibrationScreen.tsx';
import { PracticeScreen } from './PracticeScreen.tsx';
import { RecordScreen } from './RecordScreen.tsx';
import { ChordListScreen, ChordRootScreen, ChordDetailScreen } from './ChordsScreen.tsx';
import { ChordCheckScreen } from './ChordCheckScreen.tsx';
import { newAudioContext } from '../practice/eval-mic.ts';
import { LicensesScreen } from './LicensesScreen.tsx';
import { pickCalibration } from '../practice/calibration-pick.ts';
import type { Calibration } from '../store/index.ts';
import { HistoryScreen } from './HistoryScreen.tsx';
import { drillPartner, markAllKnown, normalizeKnown, toggleKnown, chordKey } from './known-chords.ts';
import type { LearnModule } from './learn/contract.ts';
import { OnboardingBar, OnboardingOffer, type BarMode } from './onboarding/OnboardingBar.tsx';
import { FirstRunNotice } from './FirstRunNotice.tsx';
import { InAppNotice } from './InAppNotice.tsx';
import { deviceHint, FIRST_RUN_NOTICE_KEY, isNoticeDismissed } from './first-run-notice.ts';
import { inAppBrowser } from './device.ts';
import {
  ONBOARDING_KEY, FIRST_SONG_ID, addInTune, extraPlayedFrom, guideMatches, nextGuide, normalizeOnboarding, onboardingRecord, startDecision,
  tuningChange, finishOnPlay, skipState, markStartedOnSettings,
  type Guide, type GuideView, type OnboardingRecord, type OnboardingState,
} from './onboarding/onboarding-state.ts';
import { openStrings } from '../dsp/tuning.ts';

/**
 * 코드 전환 연습 화면 연결 자리: 개발팀 H가 ./DrillScreen.tsx 에서 `export function DrillScreen(props: DrillScreenProps)`를
 * 내보내면 빌드 때 자동으로 붙는다(파일이 없으면 진입 카드·단추를 숨김). SongScreen의 PlaybackBar 연결과 같은 방식.
 */
export interface DrillScreenProps {
  store: Store;
  settings: AppSettings;
  onBack(): void;
  initial?: [string, string];
  onOpenCalibration?(): void;
}
const drillMods = import.meta.glob<{ DrillScreen?: ComponentType<DrillScreenProps> }>('./DrillScreen.tsx', { eager: true });
const DrillScreen = Object.values(drillMods)[0]?.DrillScreen;

/**
 * 6차 배우기 길 연결 자리: 개발팀 M이 ./learn/index.ts 에서 LearnModule(./learn/contract.ts)을 내보내면 빌드 때 붙는다.
 * 파일이 없거나 일부 컴포넌트가 없으면 그 진입점(라이브러리 카드·연습 결과 다음 곡·배우기 길 화면)을 숨긴다.
 */
const learnMods = import.meta.glob<LearnModule>('./learn/index.ts', { eager: true });
const Learn: LearnModule | undefined = Object.values(learnMods)[0];

type ImportSource = ReceiveChannel;
/** 연습·보정·검증 기록 중에는 링크 가져오기로 화면을 바꾸지 않고 끝난 뒤 연다(보안 검토 하6) */
const BUSY_SCREENS = new Set(['practice', 'calib', 'record', 'chordCheck', 'drill']);

type Screen =
  | { kind: 'tab' }
  /** from = 'history'면 뒤로 → 연습 기록(재작업 하8), 'learn'이면 뒤로 → 배우기 길(6차) */
  | { kind: 'song'; id: string; from?: 'history' | 'learn' | 'catalog' | 'lesson' | 'stage' }
  /** 추천안 1차: 수업 묶음(initial = 바로 볼 묶음) */
  | { kind: 'lesson'; initial?: string }
  /** 12. 19. 알아두기(initial = 바로 열 글, back = 돌아갈 화면) */
  | { kind: 'tips'; initial?: string; back?: Screen; backLabel?: string }
  | { kind: 'stage' }
  | { kind: 'paste' }
  | { kind: 'guide' }
  | { kind: 'preview'; payload: ImportPayload; result: ImportSuccess; dup: Song | null; error: { title: string; body: string } | null; saving: boolean; source: ImportSource }
  | { kind: 'fail'; failure: ImportFailure }
  | { kind: 'calib'; back: Screen }
  | { kind: 'practice'; id: string; from?: 'history' | 'learn' | 'catalog' | 'lesson' | 'stage' }
  | { kind: 'record' }
  | { kind: 'licenses' }
  | { kind: 'about' }
  /** D11 개인정보·이용 안내(back = 돌아갈 화면) */
  | { kind: 'privacy'; back: Screen; backLabel: string; backTab: Tab }
  /** 코드 탭(13c): 근음별 전체 / 상세(back = 돌아갈 화면, backLabel = 뒤로 단추 글자) / 확인 */
  | { kind: 'chordRoot'; root: string }
  | { kind: 'chord'; name: string; shapeIndex: number; back: Screen; backLabel: string }
  | { kind: 'chordCheck'; name: string; shapeIndex: number; back: Screen; ctx: AudioContext | null }
  /** 4차: 연습 기록 / 코드 전환 연습(back = 돌아갈 화면) */
  | { kind: 'history' }
  | { kind: 'drill'; initial?: [string, string]; back: Screen }
  /** 6차: 배우기 길(개발팀 M의 LearnPathScreen) */
  | { kind: 'learn' }
  /** 무료판 D8: 곡 받기 */
  | { kind: 'catalog' };

const SOURCES = loadBuiltinSources();
/** 기본 곡집 정보(분류·난이도·사용 코드·출처) — 시작 때 한 번 */
const BOOK = buildBook(SOURCES);
/** D9: 이용 통계에 곡 ID를 그대로 싣는 곡(기본곡·곡 받기). 나머지는 personal */
const KNOWN_SONG_IDS: ReadonlySet<string> = new Set([...SOURCES.map((b) => b.id), ...CATALOG.map((e) => catalogSongId(e.id))]);
/** 추천안 1차: 기록 파일 되살리기 기준(기본곡·곡 받기 ID, 기본곡 보기 키) */
const RESTORE_CTX: RestoreContext = {
  builtinIds: new Set(SOURCES.map((b) => b.id)),
  catalogIds: new Set(CATALOG.map((e) => catalogSongId(e.id))),
  viewKeys: new Set(SOURCES.map((b) => `view:${b.id}`)),
  knownSongIds: KNOWN_SONG_IDS,
};

function clearImportHash() {
  if (isImportHash(location.hash)) history.replaceState(null, '', location.pathname + location.search);
}

/** theme-boot.js가 적용한 값(설정을 읽기 전까지 화면 코드의 useStyle()에 씀) */
const bootTheme: Theme = readMirror();

export function App() {
  const [tab, setTab] = useState<Tab>('tuner');
  const [screen, setScreen] = useState<Screen>({ kind: 'tab' });
  // D9 이용 통계: 동의 기록, 이번 실행에서 선택 화면을 닫았는가
  const [anRec, setAnRec] = useState<AnalyticsRecord>(UNSET);
  const [consentClosed, setConsentClosed] = useState(false);
  // 추천안 1차: 오늘의 연습 목표(기기 안 저장)
  const [goal, setGoal] = useState<PracticeGoal | null>(null);
  // 추천안 1차: 수업 묶음(기기 안 저장), 묶음에서 연 곡의 뒤로 = 그 묶음
  const [lessons, setLessons] = useState<LessonSet[]>([]);
  /** 리텐션 1차 ⑦: 공연 일정 */
  const [stages, setStages] = useState<StageEvent[]>([]);
  const lastLesson = useRef<string | undefined>(undefined);
  const [sheet, setSheet] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  // 7차: 저장소 설정을 읽기 전에는 theme-boot.js가 적용한 사본을 그대로 둔다(기본값으로 덮어 깜빡이지 않게)
  const [settingsReady, setSettingsReady] = useState(false);
  const theme: Theme = settingsReady ? { style: styleOf(settings), scheme: schemeOf(settings) } : bootTheme;
  useEffect(() => { if (settingsReady) applyTheme(theme); }, [settingsReady, theme.style, theme.scheme]);
  const [imported, setImported] = useState<Song[]>([]);
  const [builtin, setBuiltin] = useState<Song[]>(() => SOURCES.map((b) => builtinToSong(b)));
  const [storeKind, setStoreKind] = useState<'indexeddb' | 'memory'>('indexeddb');
  const [persist, setPersist] = useState<PersistState | null>(null);
  const [cals, setCals] = useState<Calibration[]>([]);
  const [storeError, setStoreError] = useState<keyof typeof STORE_ERROR_TEXT | null>(null);
  const [clipOffer, setClipOffer] = useState(false);
  const [ready, setReady] = useState(false);
  // 코드 탭 검색어·스크롤(탭을 바꿔도 유지, 저장하지 않음)
  const [chordQuery, setChordQuery] = useState('');
  const chordScroll = useRef(0);
  // 가져오기 해석 중(워커, 최대 2초) 표시
  const [reading, setReading] = useState(false);
  // 저장 중인 쓰기 수(시험·디버그용 data-pending 표시)
  const [pending, setPending] = useState(0);
  const storeRef = useRef<Promise<Store> | null>(null);
  // 4차: 할 줄 아는 코드(정규화 키), 연습 기록(기록 화면을 열 때 읽음, null = 읽는 중), 전환 연습 화면에 넘길 저장소
  const [known, setKnown] = useState<string[]>([]);
  const [sessions, setSessions] = useState<PracticeSession[] | null>(null);
  const [storeObj, setStoreObj] = useState<Store | null>(null);
  // 6차: 배우기 길 추천용 전체 연습 기록(시작 때·저장·삭제 뒤 다시 읽음, null = 읽는 중). 기록 화면용 sessions와 별개
  const [allSessions, setAllSessions] = useState<PracticeSession[] | null>(null);
  // 6차 U1 첫 실행 안내: 저장값(onboarding 키), 진행 중 단계(메모리만), 끝냄 한 줄 안내, 기존 사용자 제안, 2단계 맞은 줄
  const [onbRec, setOnbRec] = useState<OnboardingRecord | null>(null);
  const [guide, setGuide] = useState<Guide | null>(null);
  const [guideOff, setGuideOff] = useState(false);

  // 첫 화면 안내(마케팅 FIX 2건: 아이폰 전용 고지 + 내장곡으로 바로 해 보기). 닫으면 기기에 저장한다
  const [noticeOff, setNoticeOff] = useState(() => isNoticeDismissed((k) => localStorage.getItem(k)));
  const device = deviceHint(navigator.userAgent, navigator.maxTouchPoints ?? 0);
  const [offer, setOffer] = useState(false);
  const offerSaved = useRef(false);
  const [inTune, setInTune] = useState<ReadonlySet<number>>(() => new Set());
  // 4단계에서 반주가 한 번 재생됨(done 저장, 막대를 한 줄 완료 안내로 줄임 — 검토 중1)
  const [guidePlayed, setGuidePlayed] = useState(false);
  // 링크 가져오기(#import)로 시작했으면 안내를 자동 시작하지 않는다(해시는 곧 지워지므로 처음 값을 기억)
  const startedWithImport = useRef(isImportHash(location.hash) || isLessonHash(location.hash) || isShareQuery(location.search));
  // 5차: 개인 가져오기(설정을 읽기 전에는 꺼짐으로 보고, 해시 가져오기는 설정을 읽은 뒤 해석)
  const personalRef = useRef(false);
  const settingsLoaded = useRef<{ done: Promise<void>; resolve: () => void } | null>(null);
  if (!settingsLoaded.current) { let resolve = () => {}; const done = new Promise<void>((r) => { resolve = r; }); settingsLoaded.current = { done, resolve }; }
  const [blocked, setBlocked] = useState<{ payload: ImportPayload; channel: ReceiveChannel } | null>(null);
  const [focusPersonal, setFocusPersonal] = useState(false);
  const screenRef = useRef(screen);
  screenRef.current = screen;
  // 12. 19.: 휴대폰 뒤로 동작·가장자리 밀기로 돌아가기(nav-back.ts)
  useBackNavigation(screen.kind !== 'tab', screen);
  const tabRef = useRef(tab);
  // 12. 19.: 하위 화면은 맨 위에서 시작하고, 탭 화면(라이브러리 등)으로 돌아오면 보던 자리로
  const tabScroll = useRef<Record<string, number>>({});
  const prevKind = useRef(screen.kind);
  // 되돌리는 중(목록이 다 그려지기 전)에는 짧아진 높이로 잘린 위치를 기록하지 않는다
  const restoring = useRef<{ y: number; until: number } | null>(null);
  useEffect(() => {
    const onScroll = () => {
      const r = restoring.current;
      if (r && Date.now() < r.until && window.scrollY < r.y) return;
      restoring.current = null;
      if (screenRef.current.kind === 'tab') tabScroll.current[tabRef.current] = window.scrollY;
    };
    const stop = () => { restoring.current = null; };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('touchstart', stop, { passive: true });
    window.addEventListener('wheel', stop, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('touchstart', stop); window.removeEventListener('wheel', stop); };
  }, []);
  useLayoutEffect(() => {
    const prev = prevKind.current;
    prevKind.current = screen.kind;
    if (screen.kind !== 'tab') { restoring.current = null; if (prev !== screen.kind) window.scrollTo(0, 0); return; }
    if (prev === 'tab') return;
    const y = tabScroll.current[tabRef.current] ?? 0;
    window.scrollTo(0, y);
    if (y <= 0) return;
    // 목록·카드가 뒤늦게 그려져 높이가 늘면 다시 맞춘다(최대 1.5초, 사용자가 손대면 멈춤)
    restoring.current = { y, until: Date.now() + 1500 };
    let n = 0;
    const tick = () => {
      const r = restoring.current;
      if (!r || Date.now() > r.until) { restoring.current = null; return; }
      if (window.scrollY < r.y - 2) window.scrollTo(0, r.y);
      if (++n < 90) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, [screen]);
  tabRef.current = tab;
  const pendingLink = useRef<string | null>(null);
  const pendingLesson = useRef<string | null>(null);
  const [lessonFail, setLessonFail] = useState(false);
  // 연습 등이 끝나 다른 화면으로 가면 미뤄 둔 링크를 연다
  useEffect(() => {
    if (pendingLink.current && !BUSY_SCREENS.has(screen.kind)) {
      const h = pendingLink.current;
      pendingLink.current = null;
      void runReceive(() => receiveFromHash({ location: { hash: h, pathname: '', search: '' }, history: { replaceState() {} }, personalImport: personalRef.current }));
    }
    if (pendingLesson.current && !BUSY_SCREENS.has(screen.kind)) {
      const h = pendingLesson.current;
      pendingLesson.current = null;
      void openLesson(h);
    }
  }, [screen.kind]);

  const getStore = () => (storeRef.current ??= openStore());

  async function reloadSongs(store: Store) {
    setImported(await store.listSongs());
  }

  // 시작: 저장소 열기 → 설정·곡 읽기 → 영구 저장 요청 → 해시 가져오기 확인
  useEffect(() => {
    let alive = true;
    let settingsOk = false;
    (async () => {
      try {
        const store = await getStore();
        if (!alive) return;
        setStoreKind(store.kind);
        setStoreObj(store);
        // 7차 재작업: IndexedDB를 못 열어 메모리 저장소면 저장값이 비어 있으므로 첫 화면 사본의 스타일·밝기를 유지(C로 덮지 않음)
        const raw = await loadAppSettings(store);
        const loaded = store.kind === 'memory' ? keepBootTheme(raw, bootTheme) : raw;
        personalRef.current = personalImportOn(loaded);
        setSettings(loaded);
        settingsOk = true;
        setSettingsReady(true);
        settingsLoaded.current!.resolve();
        setKnown(normalizeKnown(await store.getSetting(KNOWN_CHORDS_KEY)));
        await reloadSongs(store);
        const views = await Promise.all(SOURCES.map((b) => store.getSetting<Song['view']>(builtinViewKey(b.id))));
        setBuiltin(SOURCES.map((b, i) => builtinToSong(b, views[i])));
        setCals(await store.listCalibrations());
        const sessionList = await store.listSessions();
        setAllSessions(sessionList);
        // 6차: 첫 실행 안내 자동 시작·제안 판단(저장값은 여기서 쓰지 않음)
        setGoal(normalizeGoal(await store.getSetting(GOAL_KEY)));
        setStages(normalizeStages(await store.getSetting(STAGE_KEY)));
        setLessons(normalizeLessons(await store.getSetting(LESSONS_KEY), KNOWN_SONG_IDS));
        const rec = normalizeOnboarding(await store.getSetting(ONBOARDING_KEY));
        setOnbRec(rec);
        // D9: 동의 기록 읽기 → 그날·그 주 첫 실행(보내기를 고른 경우만 전송)
        const an0 = normalizeAnalytics(await store.getSetting(ANALYTICS_KEY));
        setAnalytics(an0);
        const an1 = trackOpen(new Date(), isStandalone());
        setAnRec(an1);
        if (JSON.stringify(an1) !== JSON.stringify(an0)) await store.setSetting(ANALYTICS_KEY, an1);
        const decision = startDecision({
          record: rec,
          importedCount: (await store.listSongs()).length,
          sessionCount: sessionList.length,
          knownCount: normalizeKnown(await store.getSetting(KNOWN_CHORDS_KEY)).length,
          calibrationCount: (await store.listCalibrations()).length,
          appSettingSaved: (await store.getSetting(SETTINGS_KEY)) !== undefined,
          storeKind: store.kind,
          // 저장소를 읽는 동안 사용자가 이미 다른 탭으로 옮겼으면 자동 시작하지 않음(다음 실행에 다시 판단)
          screenIsTab: screenRef.current.kind === 'tab' && tabRef.current === 'tuner',
          startedWithImport: startedWithImport.current,
        });
        if (decision === 'start') setGuide({ step: 1 }); else if (decision === 'offer') setOffer(true);
        setPersist(await requestPersistOnce(store));
      } catch (e) {
        setStoreError(toStoreError(e).code);
        // 설정을 읽기 전에 실패: 기본 설정에 첫 화면 사본의 스타일·밝기를 넣어 사본을 덮어쓰지 않음
        if (!settingsOk) setSettings(keepBootTheme(DEFAULT_SETTINGS, bootTheme));
      }
      settingsLoaded.current!.resolve();
      setSettingsReady(true);
      setReady(true);
    })();
    // D9: utm 두 값만 메모리에 두고 주소창 쿼리를 지움(공유 쿼리는 그 처리가 먼저라 건드리지 않음, 해시는 그대로)
    captureUtm(location, history, isShareQuery(location.search));
    // 공유 쿼리가 있으면 그것만 처리(해시와 동시에 해석해 미리보기가 덮이지 않게)
    if (isShareQuery(location.search)) void checkShare(); else void checkHash();
    const onHash = () => void checkHash();
    const onVis = () => { if (document.visibilityState === 'visible') offerClipboard(); };
    window.addEventListener('hashchange', onHash);
    document.addEventListener('visibilitychange', onVis);
    offerClipboard();
    return () => {
      alive = false;
      window.removeEventListener('hashchange', onHash);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  function offerClipboard() {
    setClipOffer(shouldOfferClipboard({
      standalone: isStandalone(),
      hasClipboard: typeof navigator.clipboard?.readText === 'function',
      busy: screenRef.current.kind !== 'tab',
    }));
  }

  async function checkHash() {
    if (isLessonHash(location.hash)) { await openLessonHash(); return; }
    if (!isImportHash(location.hash)) return;
    // 연습·보정·검증 기록 중이면 해시만 먼저 지우고(해석 전) 끝난 뒤 연다(보안 검토 하6)
    if (BUSY_SCREENS.has(screenRef.current.kind)) { pendingLink.current = takeImportHash(); return; }
    // 해시를 해석 전에 지우고(중1 ④) 설정(개인 가져오기)을 읽은 뒤 워커에서 2초 제한으로 해석(중1 ⑤)
    const h = takeImportHash();
    if (h === null) return;
    await runReceive(async () => {
      await settingsLoaded.current!.done;
      return receiveFromHash({ location: { hash: h, pathname: '', search: '' }, history: { replaceState() {} }, personalImport: personalRef.current });
    });
  }

  /** 추천안 1차: 수업 묶음 링크(#lesson=). 해시를 지우고, 없는 곡 받기 곡은 앱 안 파일에서 받아 넣고, 묶음을 저장해 보여 준다 */
  async function openLessonHash() {
    const h = location.hash;
    // R12(12. 19. 홍보 검수): 카카오톡 등 앱 안 브라우저에서는 주소의 #lesson=을 남긴다.
    // 지우면 '사파리/크롬에서 열기'나 카톡 메뉴의 '다른 브라우저로 열기'가 묶음 없는 주소를 넘긴다(같은 묶음은 다시 열어도 하나로 합쳐짐)
    if (!inAppBrowser(navigator.userAgent)) { try { history.replaceState(history.state, '', location.pathname + location.search); } catch { /* 무시 */ } }
    // 연습 중이면 끝난 뒤 연다
    if (BUSY_SCREENS.has(screenRef.current.kind)) { pendingLesson.current = h; return; }
    await openLesson(h);
  }
  async function openLesson(h: string) {
    const d = decodeLesson(h, KNOWN_SONG_IDS);
    if (!d) { setLessonFail(true); setTab('library'); setScreen({ kind: 'tab' }); return; }
    setLessonFail(false);
    try {
    await settingsLoaded.current!.done;
    const st = await getStore();
    for (const id of d.songIds) {
      const e = CATALOG.find((c) => catalogSongId(c.id) === id);
      if (e) await receiveCatalogSong(st, e, Date.now()).catch(() => undefined);
    }
    await reloadSongs(st);
    const l: LessonSet = { id: lessonId(d.title, d.songIds), title: d.title, songIds: d.songIds, at: Date.now(), ...(d.event ? { event: d.event } : {}) };
    const cur = normalizeLessons(await st.getSetting(LESSONS_KEY), KNOWN_SONG_IDS);
    const keepMine = cur.find((x) => x.id === l.id)?.mine;
    const next = upsertLesson(cur, keepMine ? { ...l, mine: true } : l);
    await st.setSetting(LESSONS_KEY, next);
    setLessons(next);
    // 리텐션 1차 ⑦: 공연 날짜가 담긴 묶음이면 공연 일정도 만든다(같은 묶음이면 하나, 날짜가 바뀌면 새로 고침)
    if (d.event) await addStageFromLesson(st, l, d.event);
    track('lesson-open');
    setTab('library'); setScreen({ kind: 'lesson', initial: l.id });
    } catch (e) { setStoreError(toStoreError(e).code); }
  }
  async function addStageFromLesson(st: Store, l: LessonSet, event: { date: string; title: string }) {
    const cur = normalizeStages(await st.getSetting(STAGE_KEY));
    const id = stageIdForLesson(l.id);
    const old = cur.find((x) => x.id === id);
    const same = old && old.date === event.date;
    const ev: StageEvent = { id, title: event.title, date: event.date, songIds: l.songIds, at: old?.at ?? Date.now(), lessonId: l.id,
      ...(old?.showLeft ? { showLeft: true } : {}), ...(same && old?.doneSeen ? { doneSeen: true } : {}),
      ...(old?.time ? { time: old.time } : {}), ...(old?.place ? { place: old.place } : {}) };
    const next = upsertStage(cur, ev);
    await st.setSetting(STAGE_KEY, next);
    setStages(next);
  }
  function saveStages(next: StageEvent[]) {
    setStages(next);
    void guard((st) => st.setSetting(STAGE_KEY, next));
  }
  function saveLessons(next: LessonSet[]) {
    setLessons(next);
    void guard((st) => st.setSetting(LESSONS_KEY, next));
  }
  /** 무료판 D3: 갤럭시 공유 메뉴로 열린 경우(쿼리는 해석 전에 지움). 설정(개인 가져오기)을 읽은 뒤 해석 */
  async function checkShare() {
    const shared = takeShareQuery();
    if (!shared) return;
    await runReceive(async () => {
      await settingsLoaded.current!.done;
      return receiveFromShare(shared, { personalImport: personalRef.current });
    });
  }

  async function runReceive(fn: () => Promise<Received | null>) {
    setSheet(false);
    setClipOffer(false);
    setReading(true);
    let r: Received | null;
    try {
      r = await fn();
    } catch (e) {
      r = fail('parse-error', e instanceof Error ? e.message : undefined);
    } finally {
      setReading(false);
    }
    if (r) receive(r);
  }

  function receive(r: Received) {
    if (!r.ok) {
      if (r.retry) setBlocked(r.retry);
      setScreen({ kind: 'fail', failure: r });
      return;
    }
    setBlocked(null);
    setScreen({ kind: 'preview', payload: r.payload, result: r.result, dup: null, error: null, saving: false, source: r.channel });
  }

  async function fromClipboard() {
    setClipOffer(false);
    let text: string;
    try {
      text = await navigator.clipboard.readText();
    } catch {
      receive(fail('empty', device === 'android' ? '클립보드를 읽지 못했습니다. 붙여넣기 허용을 물으면 허용을 눌러 주세요' : "클립보드를 읽지 못했습니다. iOS가 묻는 '붙여넣기'를 눌러 주세요"));
      return;
    }
    await runReceive(() => receiveFromClipboard(text, { personalImport: personalRef.current }));
  }

  function closeImport() {
    clearImportHash();
    setTab('library');
    setScreen({ kind: 'tab' });
  }

  async function saveImport(edits: { title: string; artist: string; key: string }, mode: 'check' | 'overwrite' | 'new') {
    const cur = screenRef.current;
    if (cur.kind !== 'preview') return;
    setScreen({ ...cur, saving: true, error: null });
    try {
      const store = await getStore();
      const song = songFromImport(cur.result, cur.payload, edits);
      if (mode === 'check' && cur.payload.url) {
        const dups = await store.findSongsByUrl(cur.payload.url);
        if (dups.length) { setScreen({ ...cur, dup: dups[0]!, saving: false, error: null }); return; }
      }
      if (mode === 'overwrite' && cur.dup) { song.id = cur.dup.id; song.view = cur.dup.view; }
      await store.putSong(song);
      await reloadSongs(store);
      if (cur.source === 'link') track('link-open'); else if (cur.source === 'share') track('share-import');
      clearImportHash();
      setTab('library');
      setScreen({ kind: 'song', id: song.id });
    } catch (e) {
      const code = toStoreError(e).code;
      setScreen({ ...cur, dup: null, saving: false, error: STORE_ERROR_TEXT[code] });
    }
  }

  async function guard(fn: (store: Store) => Promise<void>) {
    setPending((n) => n + 1);
    try {
      await fn(await getStore());
      setStoreError(null);
    } catch (e) {
      setStoreError(toStoreError(e).code);
    } finally {
      setPending((n) => n - 1);
    }
  }

  function changeSettings(next: AppSettings) {
    if (sheetSizeOf(settings) === 'normal' && sheetSizeOf(next) !== 'normal') track('text-large-on');
    // 6차 재작업(검토 하3): 새 사용자 자동 안내 중 설정을 저장하면 started를 남겨 다음 실행에도 1단계부터 다시 시작
    if (markStartedOnSettings(guide, onbRec)) saveOnboarding('started');
    personalRef.current = personalImportOn(next);
    setSettings(next);
    void guard((s) => saveAppSettings(s, next));
  }

  function changeKnown(next: string[]) {
    setKnown(next);
    void guard((s) => s.setSetting(KNOWN_CHORDS_KEY, next));
  }

  /** 리텐션 1차 측정: 새 기록 저장 때 — 7일 이상 쉬었다 돌아옴, 다가오는 공연 준비곡 연습(⑦) */
  function noteNewSession(ps: PracticeSession) {
    const list = allSessions ?? [];
    if (list.some((x) => x.id === ps.id)) return;
    if (isReturnAfter7d(list, ps)) track('return-after-7d');
    const today = localClock().day(Date.now());
    if (stages.some((e) => dateDay(e.date) >= today && e.songIds.includes(ps.songId))) track('stage-practice');
  }

  // 리텐션 1차 ①: 주 연속 2주 이상인 사람이 그 주 처음 열 때 한 번
  useEffect(() => {
    if (!allSessions?.length) return;
    if (weekStreak(allSessions, Date.now(), localClock()) < 2) return;
    const wk = String(mondayOf(localClock().day(Date.now())));
    try { if (localStorage.getItem('uke.streakWeekSent') === wk) return; localStorage.setItem('uke.streakWeekSent', wk); } catch { return; }
    track('streak-week-2p');
  }, [allSessions]);

  /** 리텐션 1차 ⑤: 반주 따라 치기 기록(사용자가 [기록하기]를 누를 때만). 실패하면 던져서 반주 바가 다시 누르게 안내 */
  const savePlayAlong = (song: Song) => async (r: PlayAlongRecord) => {
    const ps: PracticeSession = {
      id: r.id, songId: song.id, kind: 'play', startedAt: r.startedAt, durationSec: r.sec, bpm: r.bpm, calibrationId: 'none', tuning: settings.tuning,
      events: [], summary: { chordMatchRate: 0, timingOkRate: 0, mutedByString: [0, 0, 0, 0] },
    };
    try {
      const st = await getStore();
      noteNewSession(ps);
      await st.putSession(ps);
      setAllSessions(await st.listSessions());
      setStoreError(null);
    } catch (e) { setStoreError(toStoreError(e).code); throw e; }
  };

  function openHistory() {
    track('history-open');
    setSessions(null);
    setScreen({ kind: 'history' });
    void guard(async (st) => { setSessions(await st.listSessions()); });
  }

  /** 전환 연습 화면(H) 열기. 화면이 없거나 저장소가 아직 없으면 undefined → 진입점 숨김 */
  const openDrill = DrillScreen && storeObj
    ? (back: Screen, initial?: [string, string]) => setScreen(initial ? { kind: 'drill', initial, back } : { kind: 'drill', back })
    : undefined;

  /** 6차: 배우기 길 컴포넌트에 넘기는 공통 입력(안내를 마쳤으면 첫 곡을 친 것으로 봄) */
  const learnInput = { builtin, book: BOOK, known, sessions: allSessions, extraPlayed: extraPlayedFrom(onbRec) };

  // ---------- 6차 첫 실행 안내 ----------
  function saveOnboarding(state: OnboardingState) {
    const r = onboardingRecord(state);
    setOnbRec(r);
    void guard((st) => st.setSetting(ONBOARDING_KEY, r));
  }
  /** 그 단계 화면 열기. 3단계는 누름 처리 안에서 AudioContext를 만든다(iOS 마이크 조건) */
  function openGuideStep(g: Guide) {
    if (g.step === 1 || g.step === 2) { setTab('tuner'); setScreen({ kind: 'tab' }); return; }
    if (g.step === 3) {
      const name = g.chord ?? 'C';
      setTab('chords');
      setScreen({ kind: 'chordCheck', name, shapeIndex: 0, back: { kind: 'chord', name, shapeIndex: 0, back: { kind: 'tab' }, backLabel: '코드' }, ctx: newAudioContext() });
      return;
    }
    setTab('library');
    setScreen({ kind: 'song', id: FIRST_SONG_ID });
  }
  function startGuide() {
    setGuideOff(false);
    setOffer(false);
    setInTune(new Set());
    setGuidePlayed(false);
    setGuide({ step: 1 });
    setTab('tuner');
    setScreen({ kind: 'tab' });
  }
  function guideNext() {
    if (!guide) return;
    const n = nextGuide(guide);
    setGuide(n);
    if (n && n.step >= 3) openGuideStep(n);
  }
  function guideFinish() {
    if (onbRec?.state !== 'done') saveOnboarding('done');
    setGuide(null);
    setGuidePlayed(false);
    setTab('library');
    setScreen({ kind: 'tab' });
  }
  function guideSkip() {
    // 재생해서 이미 done이면 skipped로 덮어쓰지 않음
    const st = skipState(onbRec);
    if (st) saveOnboarding(st);
    setGuide(null);
    setGuidePlayed(false);
    setGuideOff(true);
  }
  /** 첫 화면 안내 닫기: 기기에 저장해 다시 띄우지 않는다 */
  function dismissFirstRun() {
    try { localStorage.setItem(FIRST_RUN_NOTICE_KEY, '1'); } catch { /* 저장 실패(생활 보호 모드 등)는 무시 */ }
    setNoticeOff(true);
  }
  // 6차 재작업(검토 중1, PM 결정 1): 4단계 곡 화면에서 반주가 처음 재생 상태가 되면 done 저장(목표 도달).
  // 곡 화면·반주 막대(SongScreen·accomp)는 고치지 않고, 반주 막대의 data-status 값을 지켜본다.
  const onFirstSong = guide?.step === 4 && screen.kind === 'song' && screen.id === FIRST_SONG_ID;
  useEffect(() => {
    if (!onFirstSong || guidePlayed) return;
    const check = () => {
      const status = document.querySelector('[data-testid="playback-bar"]')?.getAttribute('data-status') ?? null;
      if (!finishOnPlay(guide, status, null)) return false;
      setGuidePlayed(true);
      if (onbRec?.state !== 'done') saveOnboarding('done');
      return true;
    };
    if (check()) return;
    const mo = new MutationObserver(() => { if (check()) mo.disconnect(); });
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-status'] });
    return () => mo.disconnect();
  }, [onFirstSong, guidePlayed, guide, onbRec]);
  // 끝냄 한 줄 안내는 다른 화면으로 이동하면 사라짐
  useEffect(() => { setGuideOff(false); }, [screen, tab]);
  // 튜닝을 바꾸면 맞은 줄을 비움
  useEffect(() => { setInTune(new Set()); }, [settings.tuning]);
  // 기존 사용자 제안: 라이브러리에 처음 보이는 순간 offered 저장(다음 실행부터 안 보임)
  useEffect(() => {
    if (offer && !guide && tab === 'library' && screen.kind === 'tab' && !offerSaved.current) {
      offerSaved.current = true;
      saveOnboarding('offered');
    }
  }, [offer, guide, tab, screen.kind]);
  function changeGoal(g: PracticeGoal | null) {
    setGoal(g);
    void guard((st) => st.setSetting(GOAL_KEY, g ?? undefined));
  }
  /** 추천안 1차: 기록 파일 미리 만들기(설정 화면을 열 때) */
  async function prepareBackup() {
    const st = await getStore();
    const b = await makeBackup(st, SOURCES.map((x) => builtinViewKey(x.id)));
    return { name: backupFileName(new Date()), text: JSON.stringify(b), count: b.sessions.length };
  }
  /** 추천안 1차: 기록 파일 합치기 → 화면 상태 다시 읽기 */
  async function importBackup(b: Backup) {
    const st = await getStore();
    const r = await restoreBackup(st, b, RESTORE_CTX);
    // 곡 받기 곡은 앱 안 파일에서 다시 받는다
    for (const id of r.catalogIds) { const e = CATALOG.find((c) => catalogSongId(c.id) === id); if (e) await receiveCatalogSong(st, e, Date.now()).catch(() => undefined); }
    setLessons(normalizeLessons(await st.getSetting(LESSONS_KEY), KNOWN_SONG_IDS));
    await reloadSongs(st);
    const list = await st.listSessions();
    setAllSessions(list);
    setKnown(normalizeKnown(await st.getSetting(KNOWN_CHORDS_KEY)));
    const s2 = await loadAppSettings(st);
    personalRef.current = personalImportOn(s2);
    setSettings(s2);
    const views = await Promise.all(SOURCES.map((x) => st.getSetting<Song['view']>(builtinViewKey(x.id))));
    setBuiltin(SOURCES.map((x, i) => builtinToSong(x, views[i])));
    setGoal(normalizeGoal(await st.getSetting(GOAL_KEY)));
    setStages(normalizeStages(await st.getSetting(STAGE_KEY)));
    return r;
  }
  /** D9: 선택 화면·설정에서 보내기/보내지 않기 */
  function chooseStats(c: 'on' | 'off') {
    const r = chooseAnalytics(c, new Date(), isStandalone());
    setAnRec(r);
    setConsentClosed(true);
    void guard((st) => st.setSetting(ANALYTICS_KEY, r));
  }
  // D9 E5: 곡 화면을 열 때(기본곡·곡 받기 곡은 곡 ID, 개인 가져오기 곡은 personal)
  const openSongId = screen.kind === 'song' ? screen.id : null;
  useEffect(() => { if (openSongId) track(`song-open-${songTag(openSongId, KNOWN_SONG_IDS)}`); }, [openSongId]);
  // D9 선택 화면: 처음 안내를 마치거나 건너뛴(또는 기존 사용자 제안을 본) 뒤, 아직 고르지 않았으면 탭 화면에서 1회
  const showConsent = ready && consentAllowed() && anRec.choice === 'unset' && !consentClosed && !guide && !offer && screen.kind === 'tab'
    && (onbRec?.state === 'done' || onbRec?.state === 'skipped' || onbRec?.state === 'offered');
  const openLearn = Learn?.LearnPathScreen ? () => setScreen({ kind: 'learn' }) : undefined;

  function changeView(song: Song, view: Song['view']) {
    if (song.origin.kind === 'builtin') {
      setBuiltin((list) => list.map((s) => (s.id === song.id ? { ...s, view } : s)));
      void guard((s) => s.setSetting(builtinViewKey(song.id), view));
    } else {
      const next = { ...song, view };
      setImported((list) => list.map((s) => (s.id === song.id ? next : s)));
      void guard((s) => s.putSong(next));
    }
  }

  const all = [...imported, ...builtin];
  const openSong = screen.kind === 'song' || screen.kind === 'practice' ? all.find((s) => s.id === screen.id) : undefined;
  const calibration = pickCalibration(cals, settings.tuning);
  const storeBanner = storeError
    ? <Banner kind="bad" title={STORE_ERROR_TEXT[storeError].title} testid="store-error">{STORE_ERROR_TEXT[storeError].body}</Banner>
    : storeKind === 'memory' && ready
      ? <Banner kind="unsure" title={STORE_ERROR_TEXT.unavailable.title} testid="store-memory">{STORE_ERROR_TEXT.unavailable.body}</Banner>
      : null;
  const lessonBanner = lessonFail
    ? <Banner kind="unsure" title="수업 묶음 링크를 열지 못했습니다" testid="lesson-fail">링크가 잘렸거나, 이 앱에 없는 곡만 들어 있습니다. 보낸 분께 링크를 다시 받아 주세요. <button class="btn ghost small" type="button" data-testid="lesson-fail-close" onClick={() => setLessonFail(false)}>닫기</button></Banner>
    : null;

  // 첫 화면 안내는 닫기 전까지 튜너(첫 화면) 위에 뜬다. 안내 막대(1~4)와 겹치지 않게 그 아래에 둔다
  const showFirstRun = !noticeOff;
  // 첫 실행 안내 1·2단계(튜너 시작 단추를 누르게 하는 단계)에는 기기 안내를 튜너 아래로 내린다.
  // 위에 두면 작은 화면에서 '튜너 시작' 단추가 탭 막대 아래로 밀려 보이지 않는다(onboarding-flow 지적 4)
  const noticeBelow = guide?.step === 1 || guide?.step === 2;
  const firstRunNotice = (
    <FirstRunNotice hint={device}
      onTry={() => setScreen({ kind: 'song', id: FIRST_SONG_ID })}
      onDismiss={dismissFirstRun} />
  );
  /** 리텐션 1차 ⑦: 공연 준비곡으로 고를 수 있는 곡(기본곡 + 가져온 곡) */
  const stageSongs = [...builtin, ...imported].map((x) => ({ id: x.id, title: x.title }));
  let body;
  if (screen.kind === 'song' && openSong) {
    const from = screen.from;
    body = <SongScreen song={openSong} settings={settings} credit={openSong.origin.kind === 'builtin' ? BOOK.get(openSong.id)?.credit : undefined}
      category={openSong.origin.kind === 'builtin' ? BOOK.get(openSong.id)?.category : undefined} backLabel={from === 'history' ? '연습 기록' : from === 'learn' ? '배우기 길' : from === 'catalog' ? '곡 받기' : from === 'lesson' ? '수업 묶음' : from === 'stage' ? '공연 일정' : '라이브러리'}
      onBack={() => (from === 'history' ? openHistory() : from === 'learn' ? setScreen({ kind: 'learn' }) : from === 'catalog' ? setScreen({ kind: 'catalog' }) : from === 'lesson' ? setScreen({ kind: 'lesson', initial: lastLesson.current }) : from === 'stage' ? setScreen({ kind: 'stage' }) : setScreen({ kind: 'tab' }))} onView={(v) => changeView(openSong, v)}
      onPractice={() => setScreen(from ? { kind: 'practice', id: openSong.id, from } : { kind: 'practice', id: openSong.id })}
      onChord={(name) => setScreen({ kind: 'chord', name, shapeIndex: 0, back: screen, backLabel: openSong.title })}
      onPlayAlong={savePlayAlong(openSong)}
      onStrumHelp={() => { setScreen({ kind: 'tips', initial: tipForPattern(openSong.meta.strumPatternId, openSong.meta.timeSig), back: screen, backLabel: openSong.title }); track('tips-open'); }} />;
  } else if (screen.kind === 'chordRoot') {
    body = <ChordRootScreen root={screen.root} settings={settings} known={known} onBack={() => setScreen({ kind: 'tab' })}
      onRoot={(root) => setScreen({ kind: 'chordRoot', root })}
      onChord={(name) => setScreen({ kind: 'chord', name, shapeIndex: 0, back: screen, backLabel: '코드' })} />;
  } else if (screen.kind === 'chord') {
    const cur = screen;
    body = <ChordDetailScreen key={cur.name} name={cur.name} shapeIndex={cur.shapeIndex} settings={settings} backLabel={cur.backLabel}
      onShape={(i) => setScreen({ ...cur, shapeIndex: i })}
      onBack={() => setScreen(cur.back)}
      known={known.includes(chordKey(cur.name) ?? '')}
      onKnown={(on) => changeKnown(toggleKnown(known, cur.name, on))}
      onDrill={openDrill ? () => openDrill(cur, drillPartner(cur.name)) : undefined}
      // 누름 안에서 AudioContext를 만들어 넘긴다(iOS 마이크·오디오 시작 조건)
      onCheck={(i) => setScreen({ kind: 'chordCheck', name: cur.name, shapeIndex: i, back: { ...cur, shapeIndex: i }, ctx: newAudioContext() })} />;
  } else if (screen.kind === 'chordCheck') {
    const cur = screen;
    body = <ChordCheckScreen key={`${cur.name}-${cur.shapeIndex}-${settings.tuning}`} name={cur.name} shapeIndex={cur.shapeIndex} settings={settings} calibration={calibration}
      initialContext={cur.ctx}
      onBack={() => setScreen(cur.back)}
      onCalibrate={() => setScreen({ kind: 'calib', back: { ...cur, ctx: null } })}
      onTuner={() => { setTab('tuner'); setScreen({ kind: 'tab' }); }}
      // 튜닝 설정 의심 안내의 [설정 바꾸기]: 기존 설정 저장 경로 + 누름 안에서 새 AudioContext로 확인 화면을 다시 연다
      onTuning={(t) => { changeSettings({ ...settings, tuning: t }); setScreen({ ...cur, ctx: newAudioContext() }); }} />;
  } else if (screen.kind === 'practice' && openSong) {
    body = <PracticeScreen song={openSong} settings={settings} calibration={calibration} history={allSessions}
      lessonTitle={lessons.find((l) => !l.mine && l.songIds.includes(openSong.id))?.title ?? null}
      onBack={() => setScreen(screen.from ? { kind: 'song', id: openSong.id, from: screen.from } : { kind: 'song', id: openSong.id })}
      onCalibrate={() => setScreen({ kind: 'calib', back: screen })}
      onSave={(ps) => guard(async (st) => { noteNewSession(ps); await st.putSession(ps); setAllSessions(await st.listSessions()); })}
      onTuner={() => { setTab('tuner'); setScreen({ kind: 'tab' }); }}
      resultExtra={<>
        {goal ? <p class="goal-line" data-testid="result-goal">{goalView(allSessions ?? [], goal, Date.now(), localClock()).text}</p> : null}
        {Learn?.NextSongLine ? <Learn.NextSongLine {...learnInput} currentSongId={openSong.id} onOpenSong={(id) => setScreen({ kind: 'song', id })} /> : null}
      </>} />;
  } else if (screen.kind === 'calib') {
    body = <CalibrationScreen settings={settings}
      onSave={async (c) => { const st = await getStore(); await st.putCalibration(c); setCals(await st.listCalibrations()); }}
      onClose={() => setScreen(screen.back)}
      onTuner={() => { setTab('tuner'); setScreen({ kind: 'tab' }); }} />;
  } else if (screen.kind === 'history') {
    body = <HistoryScreen sessions={sessions} songs={all}
      onBack={() => { setTab('library'); setScreen({ kind: 'tab' }); }}
      onOpenSong={(id) => setScreen({ kind: 'song', id, from: 'history' })}
      onOpenDrill={openDrill ? (pair) => openDrill({ kind: 'history' }, pair) : undefined}
      onDelete={(id) => guard(async (st) => { await st.deleteSession(id); const list = await st.listSessions(); setSessions(list); setAllSessions(list); })}
      goal={goal} onGoal={changeGoal} />;
  } else if (screen.kind === 'learn' && Learn?.LearnPathScreen) {
    body = <Learn.LearnPathScreen {...learnInput}
      onBack={() => { setTab('library'); setScreen({ kind: 'tab' }); }}
      onOpenSong={(id) => setScreen({ kind: 'song', id, from: 'learn' })}
      onChord={(name) => setScreen({ kind: 'chord', name: chordKey(name) ?? name, shapeIndex: 0, back: { kind: 'learn' }, backLabel: '배우기 길' })}
      onDrill={openDrill ? (pair) => openDrill({ kind: 'learn' }, pair) : undefined} />;
  } else if (screen.kind === 'drill' && DrillScreen && storeObj) {
    const cur = screen;
    body = <DrillScreen key={cur.initial ? cur.initial.join('|') : 'drill'} store={storeObj} settings={settings} initial={cur.initial}
      onBack={() => { if (cur.back.kind === 'history') openHistory(); else setScreen(cur.back); }}
      onOpenCalibration={() => setScreen({ kind: 'calib', back: cur })} />;
  } else if (screen.kind === 'catalog') {
    body = <CatalogScreen songs={imported}
      onBack={() => { setTab('library'); setScreen({ kind: 'tab' }); }}
      onReceive={async (e) => {
        const store = await getStore();
        const got = await receiveCatalogSong(store, e, Date.now(), undefined, (err) => {
          const t = STORE_ERROR_TEXT[toStoreError(err).code];
          return Object.assign(new Error('store'), { userText: `${t.title}. ${t.body}` });
        });
        if (got === 'saved') track(`song-get-${catalogSongId(e.id)}`);
        await reloadSongs(store);
      }}
      onOpen={(e) => setScreen({ kind: 'song', id: catalogSongId(e.id), from: 'catalog' })} />;
  } else if (screen.kind === 'lesson') {
    const lessonSongs: LessonSong[] = [
      ...builtin.map((s) => ({ id: s.id, title: s.title, sub: s.artist ? `기본곡 · ${s.artist}` : '기본곡' })),
      ...CATALOG.map((e) => ({ id: catalogSongId(e.id), title: e.title, sub: e.koTitle && e.koTitle !== e.title ? `곡 받기 · ${e.koTitle}` : '곡 받기' })),
    ];
    body = <LessonScreen key={screen.initial ?? 'list'} lessons={lessons} songs={lessonSongs} initial={screen.initial}
      onBack={() => { setTab('library'); setScreen({ kind: 'tab' }); }}
      onPasteLink={(h) => {
        if (isLessonHash(h)) { void openLesson(h); return true; }
        if (isImportHash(h)) {
          void runReceive(async () => { await settingsLoaded.current!.done; return receiveFromHash({ location: { hash: h, pathname: '', search: '' }, history: { replaceState() {} }, personalImport: personalRef.current }); });
          return true;
        }
        return false;
      }}
      onOpenSong={async (id, lid) => {
        lastLesson.current = lid;
        // 곡 받기 곡을 아직 안 받았으면(내가 만든 묶음) 앱 안 파일에서 받아 넣고 연다
        const e = CATALOG.find((c) => catalogSongId(c.id) === id);
        if (e && !imported.some((s) => s.id === id)) { const st = await getStore(); await receiveCatalogSong(st, e, Date.now()).catch(() => undefined); await reloadSongs(st); }
        setScreen({ kind: 'song', id, from: 'lesson' });
      }}
      onSave={(l) => { saveLessons(upsertLesson(lessons, l)); track('lesson-make'); if (l.event) { const ev = l.event; void guard((st) => addStageFromLesson(st, l, ev)); track('stage-set'); } }}
      onDelete={(id) => saveLessons(lessons.filter((x) => x.id !== id))} />;
  } else if (screen.kind === 'stage') {
    body = <StageScreen stages={stages} songs={stageSongs} sessions={allSessions ?? []} onSave={saveStages}
      onBack={() => setScreen({ kind: 'tab' })} onOpenSong={(id) => setScreen({ kind: 'song', id, from: 'stage' })} />;
  } else if (screen.kind === 'tips') {
    const cur = screen;
    body = <TipsScreen key={cur.initial ?? 'list'} initial={cur.initial} tuning={settings.tuning} backLabel={cur.backLabel}
      onBack={() => { if (cur.back) setScreen(cur.back); else { setTab('library'); setScreen({ kind: 'tab' }); } }} />;
  } else if (screen.kind === 'privacy') {
    const cur = screen;
    body = <PrivacyScreen backLabel={cur.backLabel} onClose={() => { setTab(cur.backTab); setScreen(cur.back); }} />;
  } else if (screen.kind === 'about') {
    body = <AboutScreen onClose={() => { setTab('settings'); setScreen({ kind: 'tab' }); }} />;
  } else if (screen.kind === 'licenses') {
    body = <LicensesScreen onClose={() => { setTab('settings'); setScreen({ kind: 'tab' }); }} />;
  } else if (screen.kind === 'record') {
    body = <RecordScreen settings={settings} calibration={calibration} onClose={() => { setTab('settings'); setScreen({ kind: 'tab' }); }} />;
  } else if (screen.kind === 'preview') {
    body = <ImportPreview result={screen.result} payload={screen.payload} duplicate={screen.dup} saving={screen.saving} error={screen.error} channel={screen.source}
      onCancel={closeImport} onSave={(e, m) => void saveImport(e, m)} />;
  } else if (screen.kind === 'fail') {
    body = <ImportFailScreen failure={screen.failure} onClose={closeImport}
      onOpenSettings={() => { setFocusPersonal(true); setTab('settings'); setScreen({ kind: 'tab' }); }} />;
  } else if (screen.kind === 'paste') {
    body = <PasteScreen onCancel={() => setScreen({ kind: 'tab' })} onNext={(t) => void runReceive(() => receiveFromPaste(t, { personalImport: personalRef.current }))} />;
  } else if (screen.kind === 'guide') {
    body = <ShortcutGuide onClose={() => setScreen({ kind: 'tab' })} personalImport={personalImportOn(settings)} />;
  } else {
    body = (
      <>
        {tab === 'tuner' ? (
          <>
            {showFirstRun && !noticeBelow ? firstRunNotice : null}
            <TunerScreen makeSource={() => new WebMicSource()} settings={settings} onSettings={changeSettings} noiseFloorDb={calibration?.noiseRmsDb}
              onInTune={guide?.step === 2 ? (n) => setInTune((cur) => addInTune(cur, n)) : undefined} />
            {showFirstRun && noticeBelow ? firstRunNotice : null}
          </>
        ) : null}
        {tab === 'library' ? (
          <LibraryScreen builtin={builtin} imported={imported} book={BOOK}
            banner={<>{storeBanner}{lessonBanner}{offer && !guide ? <OnboardingOffer onStart={startGuide} onClose={() => setOffer(false)} /> : null}<StageCard stages={stages} sessions={allSessions ?? []} songs={stageSongs} onOpen={() => setScreen({ kind: 'stage' })}
              onSeenDone={(id) => saveStages(stages.map((x) => (x.id === id ? { ...x, doneSeen: true } : x)))} />{Learn?.LearnCard ? <Learn.LearnCard {...learnInput} onOpenSong={(id) => setScreen({ kind: 'song', id })} onOpenPath={openLearn ?? (() => {})} /> : null}</>}
            known={known} onHistory={openHistory} onCatalog={() => setScreen({ kind: 'catalog' })}
            onLessons={() => setScreen({ kind: 'lesson' })}
            onTips={() => { setScreen({ kind: 'tips' }); track('tips-open'); }}
            onStages={() => setScreen({ kind: 'stage' })}
            todayText={goal || allSessions?.length ? goalView(allSessions ?? [], goal, Date.now(), localClock()).text : undefined}
            onChord={(name) => setScreen({ kind: 'chord', name: chordKey(name) ?? name, shapeIndex: 0, back: { kind: 'tab' }, backLabel: '라이브러리' })}
            onOpen={(s) => setScreen({ kind: 'song', id: s.id })}
            onImport={() => setSheet(true)}
            onRename={(s, title) => guard(async (st) => { await st.putSong({ ...s, title, updatedAt: Date.now() }); await reloadSongs(st); })}
            onDelete={(s) => guard(async (st) => { await st.deleteSong(s.id); await reloadSongs(st); })} />
        ) : null}
        {tab === 'chords' ? (
          <ChordListScreen settings={settings} query={chordQuery} onQuery={setChordQuery}
            scrollY={chordScroll.current} onLeave={(y) => { chordScroll.current = y; }}
            onRoot={(root) => setScreen({ kind: 'chordRoot', root })}
            known={known} onKnownMany={(names) => changeKnown(markAllKnown(known, names))}
            onDrill={openDrill ? () => openDrill({ kind: 'tab' }) : undefined}
            onChord={(name) => setScreen({ kind: 'chord', name, shapeIndex: 0, back: { kind: 'tab' }, backLabel: '코드' })} />
        ) : null}
        {tab === 'settings' ? (
          <SettingsScreen settings={settings} onSettings={changeSettings} storeKind={storeKind} persist={persist} calibration={calibration} calibrationCount={cals.length}
            onCalibrate={() => setScreen({ kind: 'calib', back: { kind: 'tab' } })}
            onClearCalibrations={() => guard(async (st) => { for (const c of await st.listCalibrations()) await st.deleteCalibration(c.id); setCals([]); })}
            onRecordMode={() => setScreen({ kind: 'record' })}
            onLicenses={() => setScreen({ kind: 'licenses' })}
            onAbout={() => setScreen({ kind: 'about' })}
            onPrivacy={() => setScreen({ kind: 'privacy', back: { kind: 'tab' }, backLabel: '설정', backTab: 'settings' })}
            analytics={ready ? anRec.choice : undefined} onAnalytics={chooseStats}
            extra={ready ? <BackupSection prepare={prepareBackup} parse={(t) => parseBackup(t, RESTORE_CTX)} onRestore={importBackup} /> : undefined}
            onReplayGuide={startGuide}
            focusPersonal={focusPersonal}
            onRetryImport={blocked ? () => {
              const b = blocked;
              setBlocked(null);
              setFocusPersonal(false);
              void runReceive(() => receivePayload(b.payload, b.channel, { personalImport: personalRef.current }));
            } : undefined}
            onClearAll={() => guard(async (st) => {
              await st.clearAll();
              setImported([]);
              setKnown([]);
              personalRef.current = false;
              setBlocked(null);
              setSettings(DEFAULT_SETTINGS);
              setBuiltin(SOURCES.map((b) => builtinToSong(b)));
              setCals([]);
              setPersist(null);
              // 6차: onboarding 저장값도 지워짐. 같은 실행 중에는 자동 시작하지 않음
              setOnbRec(null);
              setOffer(false);
              // D9: 동의 기록도 지워짐 → 다시 고르기 전에는 보내지 않음(이번 실행에는 선택 화면을 다시 띄우지 않음)
              setAnalytics({ ...UNSET });
              setAnRec({ ...UNSET });
              setConsentClosed(true);
            })} />
        ) : null}
        {showConsent ? (
          <AnalyticsConsent onChoose={chooseStats} onClose={() => setConsentClosed(true)}
            onMore={() => setScreen({ kind: 'privacy', back: { kind: 'tab' }, backLabel: '돌아가기', backTab: tab })} />
        ) : null}
        {clipOffer ? (
          <div class="clip-offer" data-testid="clip-banner">
            <button type="button" class="clip-main" onClick={() => void fromClipboard()}>
              <Icon id="i-clip" /><span><b>클립보드에 곡이 있습니다 — 가져오기</b><small>{device === 'android' ? '곡 페이지에서 악보를 복사했다면 누르세요. 붙여넣기 허용을 물으면 허용을 누르세요.' : '단축어로 복사했다면 누르세요. iOS가 붙여넣기 허용을 묻습니다.'}</small></span>
            </button>
            <button type="button" class="btn icon ghost" aria-label="배너 닫기" onClick={() => setClipOffer(false)}><Icon id="i-close" /></button>
          </div>
        ) : null}
        <TabBar tab={tab} onChange={(t) => { setTab(t); setFocusPersonal(false); setScreen({ kind: 'tab' }); }} />
        {sheet ? (
          <ImportSheet onClose={() => setSheet(false)} clipboardAvailable={typeof navigator.clipboard?.readText === 'function'}
            onClipboard={() => { setSheet(false); void fromClipboard(); }}
            onPaste={() => { setSheet(false); setScreen({ kind: 'paste' }); }}
            onGuide={() => { setSheet(false); setScreen({ kind: 'guide' }); }} />
        ) : null}
      </>
    );
  }

  // 안내 막대: 탭·코드 상세·코드 확인·곡 화면에서만 그림(그 밖의 화면에서는 상태만 유지)
  const guideView: GuideView = screen.kind === 'tab' ? { kind: 'tab', tab }
    : screen.kind === 'chordCheck' ? { kind: 'chordCheck', name: screen.name }
      : screen.kind === 'chord' ? { kind: 'chord', name: screen.name }
        : screen.kind === 'song' ? { kind: 'song', id: screen.id } : { kind: 'other' };
  const barMode: BarMode | null = guideView.kind === 'other' ? null
    : guide ? (guideMatches(guide, guideView) ? { kind: 'step', guide } : { kind: 'paused', guide })
      : guideOff ? { kind: 'off' } : null;
  const bar = barMode ? (
    <OnboardingBar mode={barMode} tuning={settings.tuning} strings={openStrings(settings.tuning)} inTune={inTune}
      played={guidePlayed}
      onTuning={(t) => { const next = tuningChange(settings, t); if (next) changeSettings(next); }}
      onNext={guideNext} onFinish={guideFinish} onSkip={guideSkip}
      onResume={() => { if (guide) openGuideStep(guide); }}
      onCloseOff={() => setGuideOff(false)} />
  ) : null;

  return (
    <StyleContext.Provider value={theme.style}>
    <div class={`app${screen.kind === 'tab' ? ' with-tabs' : ''}${bar ? ' with-guide' : ''}`} data-ready={ready ? '1' : '0'} data-pending={pending}>
      <IconDefs />
      <InAppNotice />
      {bar}
      {body}
      {reading ? (
        <div class="reading" role="status" aria-live="polite" data-testid="import-reading">
          <Icon id="i-wait" /><span>악보를 읽는 중입니다…</span>
        </div>
      ) : null}
    </div>
    </StyleContext.Provider>
  );
}
