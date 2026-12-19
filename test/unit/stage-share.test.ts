// 12. 19. 공연 초대장(대표 의견 반영): 글·달력 칸·시간 표기·일정 파일
import { describe, it, expect } from 'vitest';
import { appBaseUrl, calendarParts, inviteText, stageIcs, timeLabel } from '../../src/stage/stage-share.ts';
import { normalizeStages } from '../../src/stage/stage.ts';

describe('초대장', () => {
  it('글: 제목·날짜 시간·장소·연주할 곡(5곡까지)·앱 주소', () => {
    const t = inviteText({ title: '목요반 발표회', date: '2026-12-31', time: '14:00', place: '○○ 복지관 강당', songTitles: ['1', '2', '3', '4', '5', '6', '7'], appUrl: 'https://x.example/app/' });
    expect(t).toContain('🎵 우쿨렐레 공연에 초대합니다');
    expect(t).toContain('「목요반 발표회」');
    expect(t).toContain('📅 12. 31.(목) 오후 2시');
    expect(t).toContain('📍 ○○ 복지관 강당');
    expect(t).toContain('· 5\n· 외 2곡');
    expect(t.endsWith('https://x.example/app/')).toBe(true);
  });
  it('시간·장소·곡이 없으면 그 줄을 뺀다', () => {
    const t = inviteText({ title: '송년', date: '2026-12-31', songTitles: [] });
    expect(t).not.toContain('📍');
    expect(t).not.toContain('연주할 곡');
    expect(t).toContain('📅 12. 31.(목)\n');
  });
  it('시간 표기', () => {
    expect(timeLabel('14:30')).toBe('오후 2시 30분');
    expect(timeLabel('09:00')).toBe('오전 9시');
    expect(timeLabel('12:00')).toBe('낮 12시');
    expect(timeLabel('00:10')).toBe('오전 12시 10분');
    expect(timeLabel(undefined)).toBe('');
  });
  it('달력 칸', () => {
    expect(calendarParts('2026-12-31')).toEqual({ month: '12월', day: '31', weekday: '목' });
  });
  it('appBaseUrl은 쿼리·해시를 뺀다', () => {
    expect(appBaseUrl('https://a.example/W/?x=1#lesson=2')).toBe('https://a.example/W/');
    expect(appBaseUrl('not a url')).toBe('');
  });
});

describe('내 달력에 넣기(.ics)', () => {
  const now = new Date(Date.UTC(2026, 11, 19, 7, 0, 0));
  it('시간이 있으면 그 시각부터 2시간, 장소·곡, 하루 전 알림', () => {
    const s = stageIcs({ id: 'Sabc', title: '송년, 발표회', date: '2026-12-31', time: '14:00', place: '강당; 2층', songTitles: ['아리랑'] }, now);
    expect(s).toContain('DTSTART:20261231T140000\r\nDTEND:20261231T160000');
    expect(s).toContain('SUMMARY:송년\\, 발표회');
    expect(s).toContain('LOCATION:강당\\; 2층');
    expect(s).toContain('DESCRIPTION:연주할 곡: 아리랑');
    expect(s).toContain('TRIGGER:-P1D');
    expect(s).toContain('DTSTAMP:20261219T070000Z');
  });
  it('시간이 없으면 하루 종일(다음 날 끝, 해 바뀜 포함)', () => {
    const s = stageIcs({ id: 'S1', title: 'a', date: '2026-12-31', songTitles: [] }, now);
    expect(s).toContain('DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101');
    expect(s).not.toContain('LOCATION');
  });
});

describe('공연 일정 저장: 시간·장소', () => {
  it('정리해서 읽고, 없으면 빼고, 제어 문자는 지운다', () => {
    const [a, b] = normalizeStages([
      { id: 'a', title: 'x', date: '2026-12-31', songIds: [], at: 1, time: '14:00', place: ' 복지관\u202e  강당 ' },
      { id: 'b', title: 'y', date: '2026-12-30', songIds: [], at: 1, time: 5, place: '' },
    ]);
    expect(a).toMatchObject({ time: '14:00', place: '복지관 강당' });
    expect(b!.time).toBeUndefined();
    expect(b!.place).toBeUndefined();
  });
});
