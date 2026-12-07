// 연습 기록 화면 계산(개발팀 I, 4차 U2): 연속 연습일·이번 주·최근 7일·자주 틀린 코드·자주 안 울린 줄·연습 시간 추정.
// 날짜는 '기기 현지 날짜'. 시험은 Asia/Seoul(UTC+9, 서머타임 없음) 날짜 함수를 주입해 기기 시간대와 무관하게 결정적으로 돈다.
import { describe, it, expect } from 'vitest';
import {
  dayNumber, mondayOf, sessionDuration, streakDays, weekSummary, last7Days, weakChords, weakStrings, recentItems,
  hasEstimate, parseDrillId, sessionTitle, dateTimeLabel, fixedOffsetClock, localClock, durationLabel,
} from '../../src/ui/history-model.ts';
import type { PracticeSession } from '../../src/store/types.ts';

const SEOUL = fixedOffsetClock(9 * 60);
/** 서울 시각 → epoch ms */
const kst = (y: number, mo: number, d: number, h = 12, mi = 0) => Date.UTC(y, mo - 1, d, h - 9, mi);

type Ev = PracticeSession['events'][number];
const ev = (expected: string, chord: Ev['chord'], extra: Partial<Ev> = {}): Ev => ({
  bar: 0, beat: 0, expected, chord, chordScore: 0.9, strings: ['ok', 'ok', 'ok', 'ok'], stringConf: [1, 1, 1, 1], onsetOffsetMs: 0, timing: 'ok', ...extra,
});
let n = 0;
function ses(startedAt: number, o: Partial<PracticeSession> = {}): PracticeSession {
  return {
    id: `s${++n}`, songId: 'builtin-sample', startedAt, bpm: 60, calibrationId: 'c', tuning: 'standard',
    events: [ev('C', 'match')], summary: { chordMatchRate: 1, timingOkRate: 1, mutedByString: [0, 0, 0, 0] }, ...o,
  };
}

describe('날짜(서울 시각 기준)', () => {
  it('자정 경계: 23:59와 00:00은 다른 날, UTC로는 같은 날이어도 서울 날짜로 나눔', () => {
    const a = SEOUL.day(kst(2026, 12, 7, 23, 59));
    const b = SEOUL.day(kst(2026, 12, 8, 0, 0));
    expect(b - a).toBe(1);
    // 서울 12. 8. 08:59 = UTC 12. 7. 23:59 → 서울 날짜로 12. 8.
    expect(SEOUL.day(kst(2026, 12, 8, 8, 59))).toBe(b);
    expect(SEOUL.day(kst(2026, 12, 8, 0, 0))).toBe(dayNumber(2026, 12, 8));
  });
  it('주 시작은 월요일: 2026. 12. 7.(월) ~ 12. 13.(일)', () => {
    expect(mondayOf(dayNumber(2026, 12, 7))).toBe(dayNumber(2026, 12, 7));
    expect(mondayOf(dayNumber(2026, 12, 13))).toBe(dayNumber(2026, 12, 7));
    expect(mondayOf(dayNumber(2026, 12, 14))).toBe(dayNumber(2026, 12, 14));
    expect(mondayOf(dayNumber(2026, 12, 6))).toBe(dayNumber(2026, 11, 30));
  });
  it('localClock은 기기 현지 날짜(Date의 연·월·일)를 쓴다', () => {
    const t = new Date(2026, 11, 7, 23, 30).getTime();
    expect(localClock().day(t)).toBe(dayNumber(2026, 12, 7));
  });
  it('날짜·시간 표시: 12. 7.(월) 09:05', () => {
    expect(dateTimeLabel(kst(2026, 12, 7, 9, 5), SEOUL)).toBe('12. 7.(월) 09:05');
    expect(dateTimeLabel(kst(2026, 12, 13, 23, 59), SEOUL)).toBe('12. 13.(일) 23:59');
  });
});

describe('연속 연습일', () => {
  const now = kst(2026, 12, 7, 20);
  it('기록 없음 → 0', () => {
    expect(streakDays([], now, SEOUL)).toBe(0);
  });
  it('오늘 포함 3일 연속 → 3 (하루 여러 번은 1일)', () => {
    const s = [ses(kst(2026, 12, 7, 8)), ses(kst(2026, 12, 7, 19)), ses(kst(2026, 12, 6, 23, 59)), ses(kst(2026, 12, 5, 0, 1))];
    expect(streakDays(s, now, SEOUL)).toBe(3);
  });
  it('오늘 아직 안 했으면 어제까지 이어진 날 수', () => {
    const s = [ses(kst(2026, 12, 6, 21)), ses(kst(2026, 12, 5, 21))];
    expect(streakDays(s, now, SEOUL)).toBe(2);
  });
  it('어제도 안 했으면 끊김 → 0', () => {
    expect(streakDays([ses(kst(2026, 12, 5, 21)), ses(kst(2026, 12, 4, 21))], now, SEOUL)).toBe(0);
  });
  it('중간에 하루 빠지면 거기서 끊김', () => {
    const s = [ses(kst(2026, 12, 7, 9)), ses(kst(2026, 12, 6, 9)), ses(kst(2026, 12, 4, 9)), ses(kst(2026, 12, 3, 9))];
    expect(streakDays(s, now, SEOUL)).toBe(2);
  });
  it('자정 직후: 서울 00:30에 보면 어제(23:50) 연습이 이어짐, UTC 날짜로 세면 틀리는 경우', () => {
    const at = kst(2026, 12, 8, 0, 30);
    // 12. 7. 23:50, 12. 6. 08:00(UTC로는 12. 5.)
    const s = [ses(kst(2026, 12, 7, 23, 50)), ses(kst(2026, 12, 6, 8, 0))];
    expect(streakDays(s, at, SEOUL)).toBe(2);
  });
  it('미래 시각 기록(기기 시계 변경)은 오늘로 세지 않음', () => {
    expect(streakDays([ses(kst(2026, 12, 9, 9))], now, SEOUL)).toBe(0);
  });
});

describe('연습 시간', () => {
  it('durationSec가 있으면 그 값(추정 아님)', () => {
    expect(sessionDuration(ses(0, { durationSec: 95 }))).toEqual({ sec: 95, estimated: false });
  });
  it('없으면 박 수 ÷ BPM × 60으로 추정: 이벤트 32박, 80 BPM → 24초', () => {
    const events = Array.from({ length: 32 }, () => ev('C', 'match'));
    expect(sessionDuration(ses(0, { events, bpm: 80 }))).toEqual({ sec: 24, estimated: true });
  });
  it('BPM이 이상하면 0초 추정', () => {
    expect(sessionDuration(ses(0, { bpm: 0 }))).toEqual({ sec: 0, estimated: true });
  });
  it('hasEstimate: 추정치가 하나라도 있으면 true', () => {
    expect(hasEstimate([ses(0, { durationSec: 10 })])).toBe(false);
    expect(hasEstimate([ses(0, { durationSec: 10 }), ses(0)])).toBe(true);
  });
});

describe('이번 주 합계(월~일)', () => {
  it('일요일 23:59 기록은 그 주, 월요일 00:00 기록은 다음 주', () => {
    const s = [
      ses(kst(2026, 12, 13, 23, 59), { durationSec: 600 }), // 일
      ses(kst(2026, 12, 7, 0, 0), { durationSec: 300 }), // 월
      ses(kst(2026, 12, 7, 18, 0), { durationSec: 60 }), // 월(같은 날)
      ses(kst(2026, 12, 6, 23, 59), { durationSec: 999 }), // 지난주 일
    ];
    const w = weekSummary(s, kst(2026, 12, 13, 23, 59, ), SEOUL);
    expect(w).toEqual({ days: 2, sec: 960 });
    const next = weekSummary([...s, ses(kst(2026, 12, 14, 0, 0), { durationSec: 120 })], kst(2026, 12, 14, 0, 1), SEOUL);
    expect(next).toEqual({ days: 1, sec: 120 });
  });
  it('추정치(이전 기록)도 합산', () => {
    const events = Array.from({ length: 60 }, () => ev('C', 'match'));
    expect(weekSummary([ses(kst(2026, 12, 8, 9), { events, bpm: 60 })], kst(2026, 12, 8, 10), SEOUL)).toEqual({ days: 1, sec: 60 });
  });
});

describe('최근 7일 막대', () => {
  it('오늘 포함 7칸(오래된 날 → 오늘), 날짜별 분(반올림 전 초 합 ÷ 60)', () => {
    const s = [
      ses(kst(2026, 12, 7, 9), { durationSec: 90 }),
      ses(kst(2026, 12, 7, 23, 59), { durationSec: 30 }),
      ses(kst(2026, 12, 1, 0, 0), { durationSec: 600 }),
      ses(kst(2026, 11, 30, 23, 59), { durationSec: 999 }), // 7일 밖
    ];
    const bars = last7Days(s, kst(2026, 12, 7, 23, 59), SEOUL);
    expect(bars.map((b) => b.label)).toEqual(['화', '수', '목', '금', '토', '일', '월']);
    expect(bars.map((b) => b.dayOfMonth)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(bars.map((b) => b.minutes)).toEqual([10, 0, 0, 0, 0, 0, 2]);
    expect(bars[6]!.today).toBe(true);
  });
});

describe('자주 틀린 코드 상위 3(최근 30일, 판정 5회 이상)', () => {
  const now = kst(2026, 12, 7, 12);
  const many = (name: string, match: number, mismatch: number, uncertain = 0): Ev[] => [
    ...Array.from({ length: match }, () => ev(name, 'match')),
    ...Array.from({ length: mismatch }, () => ev(name, 'mismatch')),
    ...Array.from({ length: uncertain }, () => ev(name, 'uncertain')),
  ];
  it('틀린 비율 순, 판정 4회 이하 코드 제외, 불확실은 판정 수에서 제외', () => {
    const s = [ses(now, {
      events: [...many('F', 2, 4), ...many('G7', 4, 2), ...many('Am', 9, 1), ...many('C', 8, 0), ...many('Dm', 1, 3, 10), ...many('E7', 3, 3)],
    })];
    const w = weakChords(s, now, SEOUL);
    expect(w.map((x) => x.name)).toEqual(['F', 'E7', 'G7']);
    expect(w[0]).toEqual({ name: 'F', judged: 6, wrong: 4, rate: 4 / 6 });
  });
  it('30일 경계: 29일 전까지 포함, 30일 전은 제외', () => {
    const s = [
      ses(kst(2026, 11, 8, 0, 0), { events: many('F', 0, 5) }), // 29일 전
      ses(kst(2026, 11, 7, 23, 59), { events: many('G', 0, 5) }), // 30일 전
    ];
    expect(weakChords(s, now, SEOUL).map((x) => x.name)).toEqual(['F']);
  });
  it('표기 차이는 같은 코드로 묶음(A#·Bb)', () => {
    const s = [ses(now, { events: [...many('A#', 1, 2), ...many('Bb', 0, 2)] })];
    expect(weakChords(s, now, SEOUL)).toEqual([{ name: 'Bb', judged: 5, wrong: 4, rate: 0.8 }]);
  });
  it('틀린 적 없는 코드는 목록에 없음', () => {
    expect(weakChords([ses(now, { events: many('C', 10, 0) })], now, SEOUL)).toEqual([]);
  });
});

describe('자주 안 울린 줄(최근 30일)', () => {
  it('mutedByString 합계 상위 2(0회 제외)', () => {
    const now = kst(2026, 12, 7);
    const s = [
      ses(now, { summary: { chordMatchRate: 1, timingOkRate: 1, mutedByString: [0, 3, 1, 0] } }),
      ses(now, { summary: { chordMatchRate: 1, timingOkRate: 1, mutedByString: [0, 1, 4, 0] } }),
      ses(kst(2026, 10, 1), { summary: { chordMatchRate: 1, timingOkRate: 1, mutedByString: [99, 0, 0, 0] } }),
    ];
    expect(weakStrings(s, now, SEOUL)).toEqual([{ stringIdx: 2, count: 5 }, { stringIdx: 1, count: 4 }]);
  });
});

describe('최근 기록 목록', () => {
  it('새 기록부터, 곡 이름 / 전환 연습 이름, 코드 맞음 %, 박자 %', () => {
    const songs = [{ id: 'song-a', title: '아리랑' }];
    const s = [
      ses(kst(2026, 12, 6, 9), { songId: 'song-a', events: [ev('C', 'match'), ev('C', 'mismatch'), ev('C', 'uncertain'), ev('C', 'match', { timing: 'late' })], summary: { chordMatchRate: 2 / 3, timingOkRate: 0.75, mutedByString: [0, 0, 0, 0] } }),
      ses(kst(2026, 12, 7, 9), { songId: 'drill:C|Am', kind: 'drill', durationSec: 60 }),
      ses(kst(2026, 12, 5, 9), { songId: 'gone' }),
    ];
    const items = recentItems(s, songs, SEOUL);
    expect(items.map((i) => i.title)).toEqual(['전환 연습 C↔Am', '아리랑', '지운 곡']);
    expect(items[0]!.drill).toEqual(['C', 'Am']);
    expect(items[1]).toMatchObject({ chordPct: 67, timingPct: 75, songId: 'song-a', when: '12. 6.(일) 09:00' });
    expect(items[2]!.songId).toBeNull();
  });
  it('코드 판정이 하나도 없으면(빠른 템포 박자만) 코드 %는 null', () => {
    const s = [ses(0, { events: [ev('C', 'uncertain')], summary: { chordMatchRate: 0, timingOkRate: 1, mutedByString: [0, 0, 0, 0] } })];
    expect(recentItems(s, [], SEOUL)[0]!.chordPct).toBeNull();
  });
  it('전환 연습 id 해석·제목(♭ 표기)', () => {
    expect(parseDrillId('drill:Bb|Gm')).toEqual(['Bb', 'Gm']);
    expect(parseDrillId('drill:C')).toBeNull();
    expect(parseDrillId('builtin-sample')).toBeNull();
    expect(sessionTitle(ses(0, { songId: 'drill:Bb|F', kind: 'drill' }), [])).toBe('전환 연습 B♭↔F');
  });
});

describe('재작업 중1: 1분 미만 연습이 0분으로 보이지 않게(규칙: 초로 더한 뒤 표시할 때 내림, 1분 미만은 \'1분 미만\')', () => {
  it('durationLabel', () => {
    expect(durationLabel(0)).toBe('0분');
    expect(durationLabel(28)).toBe('1분 미만');
    expect(durationLabel(59.9)).toBe('1분 미만');
    expect(durationLabel(60)).toBe('1분');
    expect(durationLabel(90)).toBe('1분 30초');
    expect(durationLabel(125.7)).toBe('2분 5초');
    expect(durationLabel(3665)).toBe('1시간 1분');
    expect(durationLabel(7200)).toBe('2시간');
  });
  it('28초 전환 연습 하나: 이번 주 합계 28초(\'1분 미만\'), 오늘 막대는 연습함·\'<1\'', () => {
    const now = kst(2026, 12, 7, 20);
    const s = [ses(kst(2026, 12, 7, 19), { songId: 'drill:C|Am', kind: 'drill', durationSec: 28 })];
    const w = weekSummary(s, now, SEOUL);
    expect(w).toEqual({ days: 1, sec: 28 });
    expect(durationLabel(w.sec)).toBe('1분 미만');
    const today = last7Days(s, now, SEOUL)[6]!;
    expect(today).toMatchObject({ sec: 28, minutes: 0, played: true, valueLabel: '<1' });
    expect(last7Days(s, now, SEOUL)[5]).toMatchObject({ sec: 0, played: false, valueLabel: '0' });
  });
  it('30초 두 번 = 60초 → 1분(반올림 없이 초로 먼저 더함), 90초 → 막대 1', () => {
    const now = kst(2026, 12, 7, 20);
    const two = [ses(kst(2026, 12, 7, 9), { durationSec: 30 }), ses(kst(2026, 12, 7, 10), { durationSec: 30 })];
    expect(durationLabel(weekSummary(two, now, SEOUL).sec)).toBe('1분');
    expect(last7Days([ses(kst(2026, 12, 7, 9), { durationSec: 90 })], now, SEOUL)[6]).toMatchObject({ minutes: 1, valueLabel: '1' });
  });
});
