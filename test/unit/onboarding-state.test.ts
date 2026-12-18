// 6차 U1 첫 실행 안내(개발팀 L): 저장 상태 정규화·전이, 새/기존 사용자 판정, 로우G 반영, 안내 단계 이동 규칙
import { describe, expect, it } from 'vitest';
import {
  ONBOARDING_KEY, FIRST_SONG_ID, normalizeOnboarding, onboardingRecord, isNewUser, startDecision, extraPlayedFrom,
  withTuning, nextGuide, guideMatches, addInTune, STEP_NAMES, FEEDBACK_URL, type StartInput,
  tuningChange, finishOnPlay, skipState, radioKeyTarget, markStartedOnSettings,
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
  it('단계 이름 4개, 의견 보내기는 메일(제목만, 본문 없음)', () => {
    expect(STEP_NAMES).toEqual(['악기 줄', '줄 맞추기', '첫 코드', '첫 곡']);
    expect(FEEDBACK_URL.startsWith('mailto:')).toBe(true);
    const q = new URLSearchParams(FEEDBACK_URL.split('?')[1]);
    expect([...q.keys()]).toEqual(['subject']);
    expect(q.get('subject')).toBe('[의견] Wassup Ukulele');
    expect(FEEDBACK_URL).not.toContain('body=');
  });
});

// ---------- 6차 재작업(검토 90_review_v6 지적 1·3·7) ----------
describe('재작업 지적 1: 4단계 반주가 처음 재생되면 done 저장(목표 도달)', () => {
  it('4단계 + playing + 아직 done 아님 → 저장', () => {
    expect(finishOnPlay({ step: 4 }, 'playing', null)).toBe(true);
    expect(finishOnPlay({ step: 4 }, 'playing', onboardingRecord('offered', 1))).toBe(true);
    expect(finishOnPlay({ step: 4 }, 'playing', onboardingRecord('started', 1))).toBe(true);
  });
  it('재생 전·다른 단계·이미 done·안내 없음이면 저장 안 함(한 번만)', () => {
    expect(finishOnPlay({ step: 4 }, 'stopped', null)).toBe(false);
    expect(finishOnPlay({ step: 4 }, null, null)).toBe(false);
    expect(finishOnPlay({ step: 3, chord: 'G7' }, 'playing', null)).toBe(false);
    expect(finishOnPlay(null, 'playing', null)).toBe(false);
    expect(finishOnPlay({ step: 4 }, 'playing', onboardingRecord('done', 1))).toBe(false);
  });
  it('done 뒤 [끝내기]를 눌러도 skipped로 덮어쓰지 않음', () => {
    expect(skipState(onboardingRecord('done', 1))).toBeNull();
    expect(skipState(null)).toBe('skipped');
    expect(skipState(onboardingRecord('started', 1))).toBe('skipped');
    expect(skipState(onboardingRecord('offered', 1))).toBe('skipped');
  });
});

describe('재작업 지적 3: 새로 고침 동작을 줄 선택과 무관하게 일관되게(1단계부터 다시)', () => {
  it('1단계 줄 선택: 값이 바뀔 때만 저장할 설정을 돌려줌(같은 값이면 null)', () => {
    expect(tuningChange(DEFAULT_SETTINGS, DEFAULT_SETTINGS.tuning)).toBeNull();
    expect(tuningChange({ ...DEFAULT_SETTINGS, tuning: 'standard' }, 'lowG')).toEqual({ ...DEFAULT_SETTINGS, tuning: 'lowG' });
  });
  it('안내 중 설정(app)을 저장할 때, 안내 저장값이 없을 때만 started를 남김(다시 보기·제안에서 시작한 안내는 덮어쓰지 않음)', () => {
    expect(markStartedOnSettings({ step: 1 }, null)).toBe(true);
    expect(markStartedOnSettings({ step: 2 }, null)).toBe(true);
    expect(markStartedOnSettings(null, null)).toBe(false);
    expect(markStartedOnSettings({ step: 1 }, onboardingRecord('started', 1))).toBe(false);
    for (const st of ['done', 'skipped', 'offered'] as const) expect(markStartedOnSettings({ step: 1 }, onboardingRecord(st, 1))).toBe(false);
  });
  it('started 저장값은 정규화에서 유지되고, Hello를 친 곡으로 넘기지 않음', () => {
    expect(normalizeOnboarding({ v: 1, state: 'started', at: 3 })).toEqual({ v: 1, state: 'started', at: 3 });
    expect(extraPlayedFrom(onboardingRecord('started', 1))).toEqual([]);
  });
  it('started(자동 시작한 안내를 마치지 않음) + 설정 저장값(app) → 다시 1단계 자동 시작(로우G를 골랐어도 같음)', () => {
    const rec = onboardingRecord('started', 1);
    expect(startDecision({ ...fresh, record: rec })).toBe('start');
    expect(startDecision({ ...fresh, record: rec, appSettingSaved: true })).toBe('start');
  });
  it('started라도 그 뒤 다른 데이터가 생겼으면 자동 시작 대신 제안 1회(매번 뜨지 않음)', () => {
    const rec = onboardingRecord('started', 1);
    expect(startDecision({ ...fresh, record: rec, sessionCount: 1 })).toBe('offer');
    expect(startDecision({ ...fresh, record: rec, importedCount: 1, appSettingSaved: true })).toBe('offer');
    expect(startDecision({ ...fresh, record: rec, startedWithImport: true })).toBe('none');
  });
});

describe('재작업 지적 7: 줄 선택 라디오 화살표 키', () => {
  it('→·↓ 다음, ←·↑ 이전(두 개라 서로 바뀜), 다른 키는 null', () => {
    expect(radioKeyTarget('standard', 'ArrowRight')).toBe('lowG');
    expect(radioKeyTarget('standard', 'ArrowDown')).toBe('lowG');
    expect(radioKeyTarget('lowG', 'ArrowLeft')).toBe('standard');
    expect(radioKeyTarget('lowG', 'ArrowUp')).toBe('standard');
    expect(radioKeyTarget('lowG', 'ArrowRight')).toBe('standard');
    expect(radioKeyTarget('standard', 'ArrowUp')).toBe('lowG');
    expect(radioKeyTarget('standard', 'Enter')).toBeNull();
    expect(radioKeyTarget('standard', 'Tab')).toBeNull();
  });
});
