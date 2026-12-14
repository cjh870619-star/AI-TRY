// E9 .ics 생성 — 4-4 V1(문법)·V2(줄 접기·한글)·V3(고정 파일 비교)
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import ICAL from 'ical.js';
import { buildIcs, foldLine, escapeText, icsStartDate } from '../../src/lib/ics.js';

const opts = (over = {}) => ({
  time: '08:00', repeat: 'daily', appUrl: 'https://cjh870619-star.github.io/plant-note/',
  uidHost: 'cjh870619-star.github.io', now: new Date('2026-12-12T00:30:00Z'), ...over,
});
const enc = new TextEncoder();

describe('E9 V1 문법(RFC 5545 파서 ical.js로 읽기)', () => {
  for (const repeat of ['daily', 'every2', 'monThu']) {
    it(`반복 ${repeat}: 오류 없이 읽히고 값이 맞음`, () => {
      const text = buildIcs(opts({ repeat, time: '07:30' }));
      const comp = new ICAL.Component(ICAL.parse(text));
      expect(comp.getFirstPropertyValue('version')).toBe('2.0');
      expect(comp.getFirstPropertyValue('prodid')).toBe('-//plant-note//KO');
      const tz = comp.getFirstSubcomponent('vtimezone');
      expect(tz.getFirstPropertyValue('tzid')).toBe('Asia/Seoul');
      const ev = comp.getFirstSubcomponent('vevent');
      expect(ev.getFirstPropertyValue('summary')).toBe('식물 물 확인하기');
      expect(ev.getFirstPropertyValue('description')).toBe('식물 노트를 열어 오늘 확인할 식물을 보세요');
      expect(ev.getFirstPropertyValue('uid')).toBe('plant-note-daily-check@cjh870619-star.github.io');
      const dt = ev.getFirstProperty('dtstart');
      expect(dt.getParameter('tzid')).toBe('Asia/Seoul');
      expect(dt.getFirstValue().toString()).toMatch(/T07:30:00$/);
      const rr = ev.getFirstPropertyValue('rrule');
      if (repeat === 'daily') expect(rr.toString()).toBe('FREQ=DAILY');
      if (repeat === 'every2') expect(rr.toString()).toBe('FREQ=DAILY;INTERVAL=2');
      if (repeat === 'monThu') expect(rr.toString()).toBe('FREQ=WEEKLY;BYDAY=MO,TH');
      const al = ev.getFirstSubcomponent('valarm');
      expect(al.getFirstPropertyValue('action')).toBe('DISPLAY');
      expect(ev.getFirstPropertyValue('duration').toString()).toBe('PT10M');
    });
  }
  it('줄 끝은 모두 CRLF', () => {
    const text = buildIcs(opts());
    expect(text.endsWith('\r\n')).toBe(true);
    expect(text.replace(/\r\n/g, '').includes('\n')).toBe(false);
  });
  it('시작일: 내일(한국 날짜), 주 2회면 다음 월·목', () => {
    expect(icsStartDate(new Date('2026-12-12T00:30:00Z'), 'daily')).toBe('2026-12-13'); // 토 → 일
    expect(icsStartDate(new Date('2026-12-12T00:30:00Z'), 'monThu')).toBe('2026-12-14'); // 다음 월
    expect(icsStartDate(new Date('2026-12-14T16:00:00Z'), 'monThu')).toBe('2026-12-17'); // KST 화 01시 → 목
    expect(icsStartDate(new Date('2026-12-11T15:30:00Z'), 'daily')).toBe('2026-12-13'); // KST 12일 00:30 → 13일
  });
  it('잘못된 시각은 거부', () => {
    expect(() => buildIcs(opts({ time: '25:00' }))).toThrow();
    expect(() => buildIcs(opts({ repeat: 'hourly' }))).toThrow();
  });
});

describe('E9 V2 줄 접기·한글', () => {
  it('75옥텟 넘는 줄 없음', () => {
    for (const line of buildIcs(opts({ appUrl: 'https://cjh870619-star.github.io/' + 'a'.repeat(200) + '/' })).split('\r\n')) {
      expect(enc.encode(line).length).toBeLessThanOrEqual(75);
    }
  });
  it('긴 한글 줄을 글자 중간에서 자르지 않고, 풀면 원문과 같음', () => {
    const src = 'DESCRIPTION:' + '식물 노트를 열어 오늘 확인할 식물을 보세요, 세미콜론; 쉼표, '.repeat(4);
    const folded = foldLine(src);
    const parts = folded.split('\r\n');
    expect(parts.length).toBeGreaterThan(2);
    for (const [i, p] of parts.entries()) {
      expect(enc.encode(p).length).toBeLessThanOrEqual(75);
      if (i > 0) expect(p.startsWith(' ')).toBe(true);
      expect(p.includes('�')).toBe(false);
      // 각 줄이 그 자체로 온전한 UTF-8 (바이트 → 글자 → 바이트 동일)
      expect(new TextDecoder('utf-8', { fatal: true }).decode(enc.encode(p))).toBe(p);
    }
    expect(folded.replace(/\r\n /g, '')).toBe(src);
  });
  it('쉼표·세미콜론·역슬래시·줄바꿈 이스케이프', () => {
    expect(escapeText('a,b;c\\d\ne')).toBe('a\\,b\;c\\\\d\\ne');
  });
});

describe('E9 V3 고정 파일 비교(DTSTAMP 제외)', () => {
  const strip = (s) => s.replace(/^DTSTAMP:.*\r\n/m, '');
  it('매일 08:00 — 기대 파일과 바이트 일치', () => {
    const exp = readFileSync(new URL('../fixtures/expected-daily-0800.ics', import.meta.url));
    const got = enc.encode(strip(buildIcs(opts({ now: new Date('2026-12-12T05:00:00Z') }))));
    expect(Buffer.from(got).equals(Buffer.from(strip(exp.toString('utf8')), 'utf8'))).toBe(true);
  });
  it('같은 now면 DTSTAMP까지 완전 일치', () => {
    const exp = readFileSync(new URL('../fixtures/expected-daily-0800.ics', import.meta.url), 'utf8');
    expect(buildIcs(opts())).toBe(exp);
  });
});
