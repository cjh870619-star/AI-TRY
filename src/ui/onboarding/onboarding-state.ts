/**
 * 6차 U1 첫 실행 안내(개발팀 L) 순수 모형: 저장 상태(설정 저장소 'onboarding' 키), 새/기존 사용자 판정, 단계 이동.
 * 설계: 30_design_v6.md 1.3·1.4. 진행 중 단계는 저장하지 않는다(App 메모리 상태).
 */
import type { AppSettings, Tuning } from '../../store/types.ts';

export const ONBOARDING_KEY = 'onboarding';
/** 4단계 첫 곡(C·G7) */
export const FIRST_SONG_ID = 'original-hello-ukulele';
/** 3단계 첫 코드 순서 */
export const FIRST_CHORDS = ['C', 'G7'] as const;
export const STEP_NAMES = ['악기 줄', '줄 맞추기', '첫 코드', '첫 곡'] as const;
/** 설정 > 도움말 > 의견 보내기(누를 때만 이동, 쿼리 없음) */
export const FEEDBACK_URL = 'https://github.com/cjh870619-star/AI-TRY/issues/new';

export type OnboardingState = 'done' | 'skipped' | 'offered';
export interface OnboardingRecord { v: 1; state: OnboardingState; at: number }

/** 저장값 → 기록. 손상값·모르는 값은 null(= 저장값 없음) */
export function normalizeOnboarding(x: unknown): OnboardingRecord | null {
  if (typeof x !== 'object' || x === null) return null;
  const o = x as Record<string, unknown>;
  if (o.v !== 1) return null;
  if (o.state !== 'done' && o.state !== 'skipped' && o.state !== 'offered') return null;
  if (typeof o.at !== 'number' || !Number.isFinite(o.at)) return null;
  return { v: 1, state: o.state, at: o.at };
}

export function onboardingRecord(state: OnboardingState, at: number = Date.now()): OnboardingRecord {
  return { v: 1, state, at };
}

/** 배우기 길 extraPlayed: 안내를 마쳤으면 첫 곡을 친 것으로 본다 */
export function extraPlayedFrom(rec: OnboardingRecord | null): string[] {
  return rec?.state === 'done' ? [FIRST_SONG_ID] : [];
}

export interface StartInput {
  record: OnboardingRecord | null;
  importedCount: number;
  sessionCount: number;
  knownCount: number;
  calibrationCount: number;
  /** 설정 저장소에 'app' 값이 있는가 */
  appSettingSaved: boolean;
  storeKind: 'indexeddb' | 'memory';
  /** 판단 시점 화면이 탭 화면인가 */
  screenIsTab: boolean;
  /** 링크 가져오기(#import)로 시작했는가 */
  startedWithImport: boolean;
}

/** 저장값 외의 데이터가 하나도 없는가 */
export function isNewUser(s: StartInput): boolean {
  return s.importedCount === 0 && s.sessionCount === 0 && s.knownCount === 0 && s.calibrationCount === 0
    && !s.appSettingSaved && s.storeKind === 'indexeddb';
}

/**
 * 앱 시작 때 1번: 'start' = 튜너 탭에서 1단계 자동 시작(저장값은 끝낼 때만 씀),
 * 'offer' = 라이브러리 맨 위 제안 배너(처음 보일 때 offered 저장), 'none' = 아무것도 안 함.
 */
export function startDecision(s: StartInput): 'start' | 'offer' | 'none' {
  if (s.record) return 'none';
  if (s.startedWithImport || !s.screenIsTab) return 'none';
  return isNewUser(s) ? 'start' : 'offer';
}

/** 1단계 줄 선택: 튜닝만 바꾼 설정 */
export function withTuning(settings: AppSettings, tuning: Tuning): AppSettings {
  return { ...settings, tuning };
}

export type GuideStep = 1 | 2 | 3 | 4;
export interface Guide { step: GuideStep; chord?: (typeof FIRST_CHORDS)[number] }

/** [다음] 한 번 → 다음 단계. 4단계 다음은 null(마침) */
export function nextGuide(g: Guide): Guide | null {
  if (g.step === 1) return { step: 2 };
  if (g.step === 2) return { step: 3, chord: 'C' };
  if (g.step === 3) return g.chord === 'C' ? { step: 3, chord: 'G7' } : { step: 4 };
  return null;
}

/** 안내 판정에 필요한 화면 요약 */
export type GuideView =
  | { kind: 'tab'; tab: string }
  | { kind: 'chordCheck'; name: string }
  | { kind: 'chord'; name: string }
  | { kind: 'song'; id: string }
  | { kind: 'other' };

/** 지금 화면이 그 단계 화면인가(아니면 접힌 막대) */
export function guideMatches(g: Guide, v: GuideView): boolean {
  if (g.step === 1 || g.step === 2) return v.kind === 'tab' && v.tab === 'tuner';
  if (g.step === 3) return v.kind === 'chordCheck' && v.name === (g.chord ?? 'C');
  return v.kind === 'song' && v.id === FIRST_SONG_ID;
}

/** 2단계 맞은 줄 모으기(같은 줄이면 같은 Set을 돌려줘 다시 그리지 않음) */
export function addInTune(s: ReadonlySet<number>, n: number): ReadonlySet<number> {
  if (s.has(n)) return s;
  const next = new Set(s);
  next.add(n);
  return next;
}
