// 리텐션 1차 ⑦: 공연 일정(대표 의견 12. 19.)
import { describe, it, expect } from 'vitest';
import { fixedOffsetClock } from '../../src/ui/history-model.ts';
import { dateLabel, isDate, leftText, normalizeStages, practicedThisWeek, prepDays, stageCard, upsertStage, STAGE_MAX, type StageEvent } from '../../src/stage/stage.ts';
import { buildLessonLink, decodeLesson, LESSON_HASH, normalizeLessons } from '../../src/lesson/lesson.ts';
import type { PracticeSession } from '../../src/store/types.ts';

const ck = fixedOffsetClock(540);
const KST = (s: string) => Date.parse(`${s}+09:00`);
const ses = (songId: string, at: string, kind?: 'play'): PracticeSession => ({
  id: `${songId}${at}`, songId, startedAt: KST(at), durationSec: 60, bpm: 80, calibrationId: 'd', tuning: 'standard', events: [],
  summary: { chordMatchRate: 1, timingOkRate: 1, mutedByString: [0, 0, 0, 0] }, ...(kind ? { kind } : {}),
});
const ev = (id: string, date: string, extra: Partial<StageEvent> = {}): StageEvent => ({ id, title: '복지관 발표회', date, songIds: ['a', 'b'], at: KST('2026-12-01T09:00:00'), ...extra });
const now = KST('2026-12-19T10:00:00'); // 토요일, 이번 주 12. 14.(월)~12. 20.(일)

describe('날짜', () => {
  it('검사·표기', () => {
    expect(isDate('2026-12-31')).toBe(true);
    expect(isDate('2026-02-30')).toBe(false);
    expect(isDate('26-12-31')).toBe(false);
    expect(dateLabel('2026-12-31')).toBe('12. 31.(목)');
  });
  it('남은 날 문구(압박 표현 없음)', () => {
    expect(leftText(12)).toBe('공연까지 12일');
    expect(leftText(0)).toBe('오늘 공연입니다');
    expect(leftText(3)).not.toMatch(/D-|부족|서두/);
  });
});

describe('저장값', () => {
  it('모양이 틀린 것은 버리고 최대 10건, 날짜순', () => {
    const raw = [ev('x', '2027-01-05'), { id: 'bad', title: 1 }, ev('y', '2026-12-31'), { ...ev('z', '2026-13-01') }];
    expect(normalizeStages(raw).map((e) => e.id)).toEqual(['x', 'y']);
    let list: StageEvent[] = [];
    for (let i = 0; i < 12; i++) list = upsertStage(list, ev(`e${i}`, `2027-01-${String(10 + i).padStart(2, '0')}`));
    expect(list).toHaveLength(STAGE_MAX);
    expect(list[0]!.id).toBe('e2'); // 가장 이른 것부터 버림
    expect(upsertStage([ev('b', '2027-01-02'), ev('a', '2026-12-25')], ev('c', '2026-12-30')).map((e) => e.id)).toEqual(['a', 'c', 'b']);
  });
});

describe('라이브러리 카드', () => {
  const list = [ev('next', '2026-12-31'), ev('later', '2027-02-01')];
  const sessions = [ses('a', '2026-12-15T09:00:00'), ses('a', '2026-12-18T09:00:00', 'play'), ses('b', '2026-12-10T09:00:00'), ses('c', '2026-12-18T09:00:00')];
  it('가장 가까운 공연, 이번 주 준비곡 연습 횟수', () => {
    expect(stageCard(list, sessions, now, ck)).toMatchObject({ kind: 'next', dateText: '12. 31.(목)', daysLeft: 12, weekCount: 2, ev: { id: 'next' } });
  });
  it('준비곡마다 이번 주 연습했는지', () => {
    expect([...practicedThisWeek(sessions, ['a', 'b'], now, ck)]).toEqual(['a']);
  });
  it('공연 당일도 다가오는 공연', () => {
    expect(stageCard([ev('t', '2026-12-19')], [], now, ck)).toMatchObject({ kind: 'next', daysLeft: 0 });
  });
  it('지난 공연은 닫기 전까지 잘 마치셨어요(준비하며 연습한 날), 닫으면 다음 공연', () => {
    const past = ev('past', '2026-12-17');
    expect(stageCard([past, ...list], sessions, now, ck)).toMatchObject({ kind: 'done', prepDays: 2, ev: { id: 'past' } });
    expect(prepDays(sessions, past, ck)).toBe(2); // 12. 10.·12. 15.(12. 18.은 공연 뒤)
    expect(stageCard([{ ...past, doneSeen: true }, ...list], sessions, now, ck)?.kind).toBe('next');
  });
  it('일정이 없으면 카드 없음', () => expect(stageCard([], [], now, ck)).toBeNull());
});

describe('수업 묶음 링크의 공연 날짜', () => {
  const known = new Set(['a', 'b']);
  it('링크에 날짜·이름이 담기고 형식 번호는 1 그대로', () => {
    const link = buildLessonLink('화요반', ['a', 'b'], 'https://x.test/app/', { date: '2026-12-31', title: '복지관 발표회' });
    const hash = link.slice(link.indexOf(LESSON_HASH));
    expect(decodeLesson(hash, known)).toEqual({ title: '화요반', songIds: ['a', 'b'], event: { date: '2026-12-31', title: '복지관 발표회' } });
    const raw = JSON.parse(atob(hash.slice(LESSON_HASH.length).replace(/-/g, '+').replace(/_/g, '/'))) as { v: number };
    expect(raw.v).toBe(1);
  });
  it('날짜가 없거나 틀리면 일정 없이 묶음만', () => {
    const link = buildLessonLink('화요반', ['a'], 'https://x.test/', { date: '2026-02-30', title: 'x' });
    expect(decodeLesson(link.slice(link.indexOf(LESSON_HASH)), known)).toEqual({ title: '화요반', songIds: ['a'] });
  });
  it('기기에 저장된 묶음의 공연 날짜를 지우지 않음', () => {
    const l = normalizeLessons([{ id: 'L1', title: 't', songIds: ['a'], at: 1, event: { date: '2026-12-31', title: '발표회' } }], known);
    expect(l[0]!.event).toEqual({ date: '2026-12-31', title: '발표회' });
  });
});

describe('기록 파일', () => {
  it('공연 일정이 담기고, 불러오면 이 기기 것과 합쳐짐', async () => {
    const { createMemoryStore } = await import('../../src/store/memory-store.ts');
    const { makeBackup, restoreBackup } = await import('../../src/store/backup.ts');
    const a = createMemoryStore();
    await a.setSetting('stageEvents', [ev('s1', '2026-12-31')]);
    const b = await makeBackup(a, []);
    expect(b.settings.stageEvents).toBeTruthy();
    const c = createMemoryStore();
    await c.setSetting('stageEvents', [ev('s2', '2027-01-10'), ev('s1', '2026-12-31', { title: '이 기기 이름' })]);
    await restoreBackup(c, b);
    const got = normalizeStages(await c.getSetting('stageEvents'));
    expect(got.map((e) => [e.id, e.title]).sort()).toEqual([['s1', '이 기기 이름'], ['s2', '복지관 발표회']]);
  });
});
