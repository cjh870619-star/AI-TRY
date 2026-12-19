/**
 * 저장소 계층(11_plan 2.3·2.4). 화면은 이 인터페이스만 쓴다.
 * 1단계는 IndexedDB 구현(idb-store.ts), 2단계 앱 포장 때는 같은 인터페이스로 네이티브 저장소 구현을 추가하면 된다.
 */
// 무료판 D2: 저장 안내 문구는 기기(아이폰·갤럭시)에 맞춘다(순수 문구 모듈)
import { currentPlatform, storageFullText, storageUnavailableText } from '../ui/device.ts';

export type Tuning = 'standard' | 'lowG';
export type Hand = 'right' | 'left';
export type TimeSig = '4/4' | '3/4' | '6/8';

export interface Song {
  id: string;
  title: string;
  artist?: string;
  origin: {
    kind: 'builtin' | 'import';
    site?: string;
    url?: string;
    importedAt?: number;
    license?: 'public-domain' | 'original' | 'private-use';
  };
  chordpro: string;
  meta: { key?: string; timeSig: TimeSig; bpm: number; strumPatternId: string };
  melody?: { beat: number; midi: number; dur: number }[];
  view: { transpose: number; easy: boolean; range?: [number, number] };
  updatedAt: number;
}

export interface PracticeSession {
  id: string;
  /** 곡 연습: 곡 id / 코드 전환 연습: 'drill:<코드1>|<코드2>' */
  songId: string;
  /**
   * 없으면 'song'(이전 기록). 'drill' = 코드 전환 연습(4차).
   * 'play' = 반주 따라 치기(리텐션 1차 ⑤): 사용자가 [기록하기]를 누른 것만. 판정 없음(events 빈 배열, summary 0 값).
   * 시간·연속·함께한 날에는 들어가고, 지난번 비교·배우기 길·끝까지 쳐 본 곡에서는 뺀다.
   */
  kind?: 'song' | 'drill' | 'play';
  /** 리텐션 1차 ⑥: 곡 연습이 끝까지 가서 멈춘 경우만 true([그만]·화면 꺼짐은 없음). 이 기능 이전 기록은 없음 */
  completed?: boolean;
  /** 실제 연습 시간(초). 4차 이전 기록은 없음 → 박 수·BPM으로 추정 */
  durationSec?: number;
  /** 구간 반복 연습이면 [시작 마디, 끝 마디](포함) */
  range?: [number, number];
  startedAt: number;
  bpm: number;
  calibrationId: string;
  tuning: Tuning;
  events: {
    bar: number; beat: number; expected: string;
    chord: 'match' | 'mismatch' | 'uncertain'; chordScore: number;
    strings: ('ok' | 'muted' | 'undetermined')[]; stringConf: number[];
    onsetOffsetMs: number | null; timing: 'ok' | 'early' | 'late' | 'missed';
  }[];
  summary: { chordMatchRate: number; timingOkRate: number; mutedByString: number[] };
}

/** 기기 보정 기록 = D 엔진 EvalCalibration + 저장용 id·시각 */
export interface Calibration {
  id: string;
  createdAt: number;
  sampleRate: number;
  tuning: Tuning;
  a4: number;
  noiseFloorDb: Float32Array;
  noiseFftSize: number;
  noiseRmsDb: number;
  strings: { f0: number; levelDb: number; harmonicRatios: number[] }[];
  latencyMs: number;
  latencyMethod: 'loopback' | 'tap' | 'none';
  /** 탭 보정일 때 탭을 받은 방법(3차). 옛 기록에는 없음 */
  latencyTapSource?: 'mic' | 'screen';
  /** 탭 보정 예상 오차(ms, 95% 반폭, 개발팀 D evaluateTapCalibration) */
  latencyErrorMs?: number;
}

/** 7차: 화면 스타일 A 모노 계측 · B 공방 노래책 · C 무대 조명(기본) */
export type ThemeStyle = 'A' | 'B' | 'C';
/** 7차: 밝기 — 시스템 따름(기본) · 라이트 · 다크 */
export type ThemeScheme = 'system' | 'light' | 'dark';

export interface AppSettings {
  tuning: Tuning;
  a4: number;
  hand: Hand;
  /**
   * 5차: 개인 가져오기(코드 사이트 악보 읽기). 기본 꺼짐 — 없거나 true가 아니면 꺼짐(기존 사용자 포함).
   * 꺼짐이면 사이트 전용 해석(src/import/sites)과 그 원본 형식을 받아들이지 않는다(src/import isPersonalSource).
   */
  personalImport?: boolean;
  /** 7차: 화면 스타일. 없으면 'C'(기존 사용자 포함) — 읽을 때는 styleOf() */
  style?: ThemeStyle;
  /** 7차: 밝기. 없으면 'system' — 읽을 때는 schemeOf() */
  scheme?: ThemeScheme;
  /** 무료판 D5: 악보 글자 크기. 없으면 'normal' — 읽을 때는 sheetSizeOf() */
  sheetSize?: SheetSize;
}

/** 무료판 D5: 악보(가사·코드) 글자 크기 */
export type SheetSize = 'normal' | 'large' | 'xlarge';

export type StoreErrorCode = 'quota' | 'unavailable' | 'unknown';

export class StoreError extends Error {
  constructor(public code: StoreErrorCode, message: string) {
    super(message);
    this.name = 'StoreError';
  }
}

export const STORE_ERROR_TEXT: Record<StoreErrorCode, { title: string; body: string }> = {
  quota: { title: '저장 공간이 부족해 저장하지 못했습니다', body: storageFullText(currentPlatform()) },
  unavailable: { title: '이 브라우저에서는 저장할 수 없습니다', body: storageUnavailableText(currentPlatform()) },
  unknown: { title: '저장하지 못했습니다', body: '잠시 뒤 다시 시도하세요.' },
};

export function toStoreError(e: unknown): StoreError {
  if (e instanceof StoreError) return e;
  const name = (e as { name?: string } | null)?.name ?? '';
  const msg = e instanceof Error ? e.message : String(e);
  if (name === 'QuotaExceededError') return new StoreError('quota', msg);
  if (name === 'InvalidStateError' || name === 'SecurityError' || name === 'UnknownError') return new StoreError('unavailable', msg);
  return new StoreError('unknown', msg);
}

export interface Store {
  readonly kind: 'indexeddb' | 'memory';
  listSongs(): Promise<Song[]>;
  getSong(id: string): Promise<Song | undefined>;
  putSong(song: Song): Promise<void>;
  /** 곡과 그 곡의 연습 기록을 함께 지운다 */
  deleteSong(id: string): Promise<void>;
  findSongsByUrl(url: string): Promise<Song[]>;
  listSessions(songId?: string): Promise<PracticeSession[]>;
  putSession(s: PracticeSession): Promise<void>;
  deleteSession(id: string): Promise<void>;
  listCalibrations(): Promise<Calibration[]>;
  putCalibration(c: Calibration): Promise<void>;
  deleteCalibration(id: string): Promise<void>;
  getSetting<T = unknown>(key: string): Promise<T | undefined>;
  setSetting(key: string, value: unknown): Promise<void>;
  /** 모든 저장 데이터 삭제 */
  clearAll(): Promise<void>;
  close(): void;
}

/** 설정 키: 할 줄 아는 코드 이름 배열(정규화된 이름, 예: ['C','Am','F','G7']) */
export const KNOWN_CHORDS_KEY = 'knownChords';
