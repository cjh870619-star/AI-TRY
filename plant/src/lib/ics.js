// E9 .ics 생성 (11_plan 4-4): 매일 같은 시각 '식물 물 확인하기' 반복 일정 1개
import { todayKst, addDays, dowOf } from './dates.js';

const enc = new TextEncoder();
export const REPEATS = { daily: 'FREQ=DAILY', every2: 'FREQ=DAILY;INTERVAL=2', monThu: 'FREQ=WEEKLY;BYDAY=MO,TH' };

export function escapeText(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** 75옥텟 접기. 글자(UTF-8 코드포인트) 중간에서 자르지 않음. 이어지는 줄은 공백 1칸으로 시작. */
export function foldLine(line) {
  const out = [];
  let cur = '';
  let curBytes = 0;
  let limit = 75;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (curBytes + n > limit) {
      out.push(cur);
      cur = ' ';
      curBytes = 1;
      limit = 75;
    }
    cur += ch;
    curBytes += n;
  }
  out.push(cur);
  return out.join('\r\n');
}

/** 시작일: 내일(한국 날짜). 주 2회(월·목)는 내일 이후 첫 월·목. */
export function icsStartDate(now = new Date(), repeat = 'daily') {
  let d = addDays(todayKst(now), 1);
  if (repeat === 'monThu') while (![1, 4].includes(dowOf(d))) d = addDays(d, 1);
  return d;
}

const stampUtc = (now) => now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

export function buildIcs({ time = '08:00', repeat = 'daily', appUrl, uidHost, now = new Date() }) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!m) throw new Error('잘못된 시각');
  if (!REPEATS[repeat]) throw new Error('잘못된 반복');
  const start = icsStartDate(now, repeat).replace(/-/g, '');
  const host = (uidHost || 'plant-note.local').replace(/[^A-Za-z0-9.-]/g, '');
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//plant-note//KO', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VTIMEZONE', 'TZID:Asia/Seoul', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0900', 'TZOFFSETTO:+0900', 'TZNAME:KST', 'END:STANDARD', 'END:VTIMEZONE',
    'BEGIN:VEVENT',
    `UID:plant-note-daily-check@${host}`,
    `DTSTAMP:${stampUtc(now)}`,
    `DTSTART;TZID=Asia/Seoul:${start}T${m[1]}${m[2]}00`,
    'DURATION:PT10M',
    `RRULE:${REPEATS[repeat]}`,
    `SUMMARY:${escapeText('식물 물 확인하기')}`,
    `DESCRIPTION:${escapeText('식물 노트를 열어 오늘 확인할 식물을 보세요')}`,
    ...(appUrl ? [`URL:${appUrl}`] : []),
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0M', `DESCRIPTION:${escapeText('식물 물 확인하기')}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ];
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
