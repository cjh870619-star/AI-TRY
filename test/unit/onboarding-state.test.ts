// 6차 U1 첫 실행 안내(개발팀 L): 저장 상태 정규화·전이, 새/기존 사용자 판정, 로우G 반영, 안내 단계 이동 규칙
import { describe, expect, it } from 'vitest';
import {
  ONBOARDING_KEY, FIRST_SONG_ID, normalizeOnboarding, onboardingRecord, isNewUser, startDecision, extraPlayedFrom,
  withTuning, nextGuide, guideMatches, addInTune, STEP_NAMES, FEEDBACK_URL, type StartInput,
} from '../../src/ui/onboarding/onboarding-state.ts';
import { createMemoryStore } from '../../src/store/memory-store.ts';
import { DEFAULT_SETTINGS, loadAppSettings, saveAppSettings } from '../../src/store/settings.ts';

const fresh: StartInput = {
  record: null, importedCount: 0, sessionCount: 0, knownCount: 0, calibrationCount: 0,
  appSettingSaved: false, storeKind: 'indexeddb', screenIsTab: true, startedWithImport: false,
};

describe('저장 상태(onboarding 키)', () => {
  it('키 이름은 onboarding', () => expect(ONBOARDING_KEY).toBe('onboarding'));
  it('정상값은 그대로, 손상값·모르는 값은 없음(null)', () => {
    expect(normalizeOnboarding({ v: 1, state: 'done', at: 5 })).toEqual({ v: 1, state: 'done', at: 5 });
    expect(normalizeOnboarding({ v: 1, state: 'skipped', at: 1 })?.state).toBe('skipped');
    expect(normalizeOnboarding({ v: 1, state: 'offered', at: 1 })?.state).toBe('offered');
    for (const bad of [undefined, null, 'done', 3, {}, { v: 2, state: 'done', at: 1 }, { v: 1, state: 'weird', at: 1 }, { v: 1, state: 'done', at: 'x' }, { v: 1, state: 'done', at: Number.NaN }]) {
      expect(normalizeOnboarding(bad)).toBeNull();
    }
  });
  it('상태 기록 만들기: 끝내기 = skipped, 마치기 = done, 제안 표시 = offered', () => {
    expect(onboardingRecord('skipped', 10)).toEqual({ v: 1, state: 'skipped', at: 10 });
    expect(onboardingRecord('done', 11)).toEqual({ v: 1, state: 'done', at: 11 });
    expect(onboardingRecord('offered', 12)).toEqual({ v: 1, state: 'offered', at: 12 });
  });
  it('저장소에 쓰고 다시 읽으면 같은 상태(상태 전이: 없음 → offered → done)', async () => {
    const st = createMemoryStore();
    expect(normalizeOnboarding(await st.getSetting(ONBOARDING_KEY))).toBeNull();
    await st.setSetting(ONBOARDING_KEY, onboardingRecord('offered', 1));
    expect(normalizeOnboarding(await st.getSetting(ONBOARDING_KEY))?.state).toBe('offered');
    await st.setSetting(ONBOARDING_KEY, onboardingRecord('done', 2));
    expect(normalizeOnboarding(await st.getSetting(ONBOARDING_KEY))).toEqual({ v: 1, state: 'done', at: 2 });
    await st.clearAll();
    expect(normalizeOnboarding(await st.getSetting(ONBOARDING_KEY))).toBeNull();
  });
  it('안내를 마쳤을 때만 Hello, Ukulele를 친 곡으로 넘긴다', () => {
    expect(FIRST_SONG_ID).toBe('original-hello-ukulele');
    expect(extraPlayedFrom(onboardingRecord('done', 1))).toEqual(['original-hello-ukulele']);
    expect(extraPlayedFrom(onboardingRecord('skipped', 1))).toEqual([]);
    expect(extraPlayedFrom(onboardingRecord('offered', 1))).toEqual([]);
    expect(extraPlayedFrom(null)).toEqual([]);
  });
});

describe('새 사용자·기존 사용자 판정', () => {
  it('아무 데이터도 없으면 새 사용자 → 자동 시작', () => {
    expect(isNewUser(fresh)).toBe(true);
    expect(startDecision(fresh)).toBe('start');
  });
  it.each([
    ['가져온 곡', { importedCount: 1 }],
    ['연습 기록', { sessionCount: 2 }],
    ['할 줄 아는 코드', { knownCount: 1 }],
    ['보정 기록', { calibrationCount: 1 }],
    ['설정 저장값(app)', { appSettingSaved: true }],
  ] as const)('%s이 있으면 기존 사용자 → 자동으로 띄우지 않고 제안 1회', (_n, patch) => {
    const s = { ...fresh, ...patch };
    expect(isNewUser(s)).toBe(false);
    expect(startDecision(s)).toBe('offer');
  });
  it('저장값이 있으면(마침·건너뜀·제안함) 아무것도 하지 않음 → 매번 뜨지 않음', () => {
    for (const state of ['done', 'skipped', 'offered'] as const) {
      expect(startDecision({ ...fresh, record: onboardingRecord(state, 1) })).toBe('none');
      expect(startDecision({ ...fresh, importedCount: 3, record: onboardingRecord(state, 1) })).toBe('none');
    }
  });
  it('저장소를 못 쓰는 브라우저(memory)는 자동 시작하지 않고 제안만', () => {
    expect(startDecision({ ...fresh, storeKind: 'memory' })).toBe('offer');
  });
  it('링크 가져오기로 시작했거나 화면이 탭이 아니면 아무것도 하지 않음(상태도 안 씀)', () => {
    expect(startDecision({ ...fresh, startedWithImport: true })).toBe('none');
    expect(startDecision({ ...fresh, screenIsTab: false })).toBe('none');
    expect(startDecision({ ...fresh, importedCount: 1, startedWithImport: true })).toBe('none');
  });
});

describe('1단계 줄 선택(로우G 반영)', () => {
  it('로우G를 고르면 설정 tuning이 lowG가 되고 다른 값은 유지', () => {
    const s = { ...DEFAULT_SETTINGS, a4: 442, hand: 'left' as const, personalImport: true as const };
    expect(withTuning(s, 'lowG')).toEqual({ ...s, tuning: 'lowG' });
    expect(withTuning(withTuning(s, 'lowG'), 'standard')).toEqual({ ...s, tuning: 'standard' });
  });
  it('저장 경로(saveAppSettings)로 쓰면 다시 읽어도 lowG', async () => {
    const st = createMemoryStore();
    await saveAppSettings(st, withTuning(DEFAULT_SETTINGS, 'lowG'));
    expect((await loadAppSettings(st)).tuning).toBe('lowG');
  });
});

describe('안내 단계 이동', () => {
  it('1 → 2 → 3(C) → 3(G7) → 4 → 끝(null)', () => {
    let g = nextGuide({ step: 1 });
    expect(g).toEqual({ step: 2 });
    g = nextGuide(g!);
    expect(g).toEqual({ step: 3, chord: 'C' });
    g = nextGuide(g!);
    expect(g).toEqual({ step: 3, chord: 'G7' });
    g = nextGuide(g!);
    expect(g).toEqual({ step: 4 });
    expect(nextGuide(g!)).toBeNull();
  });
  it('단계 화면 판정: 그 단계 화면이 아니면 접힌 막대', () => {
    const tuner = { kind: 'tab', tab: 'tuner' } as const;
    expect(guideMatches({ step: 1 }, tuner)).toBe(true);
    expect(guideMatches({ step: 2 }, tuner)).toBe(true);
    expect(guideMatches({ step: 1 }, { kind: 'tab', tab: 'library' })).toBe(false);
    expect(guideMatches({ step: 3, chord: 'C' }, { kind: 'chordCheck', name: 'C' })).toBe(true);
    expect(guideMatches({ step: 3, chord: 'G7' }, { kind: 'chordCheck', name: 'C' })).toBe(false);
    expect(guideMatches({ step: 3, chord: 'C' }, { kind: 'chord', name: 'C' })).toBe(false);
    expect(guideMatches({ step: 4 }, { kind: 'song', id: FIRST_SONG_ID })).toBe(true);
    expect(guideMatches({ step: 4 }, { kind: 'song', id: 'pd-frere-jacques' })).toBe(false);
  });
  it('맞은 줄 모으기: 같은 줄 반복은 무시', () => {
    let s: ReadonlySet<number> = new Set();
    s = addInTune(s, 4);
    const same = addInTune(s, 4);
    expect(same).toBe(s);
    s = addInTune(s, 1);
    expect([...s].sort()).toEqual([1, 4]);
  });
  it('단계 이름 4개, 의견 보내기 주소에 쿼리 없음', () => {
    expect(STEP_NAMES).toEqual(['악기 줄', '줄 맞추기', '첫 코드', '첫 곡']);
    expect(FEEDBACK_URL).toBe('https://github.com/cjh870619-star/AI-TRY/issues/new');
  });
});
