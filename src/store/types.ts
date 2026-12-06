/**
 * 저장소 계층(11_plan 2.3·2.4). 화면은 이 인터페이스만 쓴다.
 * 1단계는 IndexedDB 구현(idb-store.ts), 2단계 앱 포장 때는 같은 인터페이스로 네이티브 저장소 구현을 추가하면 된다.
 */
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
  view: { transpose: number; easy: boolean };
  updatedAt: number;
}

export interface PracticeSession {
  id: string;
  songId: string;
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

export interface AppSettings {
  tuning: Tuning;
  a4: number;
  hand: Hand;
}

export type StoreErrorCode = 'quota' | 'unavailable' | 'unknown';

export class StoreError extends Error {
  constructor(public code: StoreErrorCode, message: string) {
    super(message);
    this.name = 'StoreError';
  }
}

export const STORE_ERROR_TEXT: Record<StoreErrorCode, { title: string; body: string }> = {
  quota: { title: '저장 공간이 부족해 저장하지 못했습니다', body: '아이폰 저장 공간을 비우거나 쓰지 않는 곡을 지운 뒤 다시 저장하세요.' },
  unavailable: { title: '이 브라우저에서는 저장할 수 없습니다', body: '개인 정보 보호 브라우징을 끄거나 사파리에서 다시 여세요. 지금 연 곡은 앱을 닫으면 사라집니다.' },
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
