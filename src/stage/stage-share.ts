/**
 * 공연 소식 보내기(12. 19. 홍보 전 F1) → 대표 의견 반영(12. 19. 16시): 초대장처럼.
 * - 초대장 글(카카오톡 등에 그대로 붙는 글)과 초대장 그림(1080×1350)을 만든다. 사용자가 누를 때만 휴대폰 공유 창을 연다.
 * - '내 달력에 넣기'용 .ics(아이폰·갤럭시 기본 달력이 여는 일정 파일)도 만든다. 서버·계정·지도 API 없음.
 * 순수 함수(그림은 캔버스에 그리는 함수만 브라우저 필요).
 */
import { dateDay, dateLabel } from './stage.ts';
import { WEEKDAY_KO, weekdayIdx } from '../ui/history-model.ts';

const SONGS_SHOWN = 5;
const clean = (t: string, max: number): string => t.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** '14:30' → '오후 2시 30분', '09:00' → '오전 9시', '12:00' → '낮 12시'. 형식이 아니면 그대로 */
export function timeLabel(t: string | undefined): string {
  const m = /^(\d{2}):(\d{2})$/.exec(t ?? '');
  if (!m) return clean(t ?? '', 20);
  const h = +m[1]!, mi = +m[2]!;
  const part = h === 12 ? '낮' : h < 12 ? '오전' : '오후';
  const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${part} ${h12}시${mi ? ` ${mi}분` : ''}`;
}

export interface InviteInput {
  title: string;
  /** 'YYYY-MM-DD' */
  date: string;
  time?: string;
  place?: string;
  songTitles: readonly string[];
  /** 앱 주소(쿼리·해시 제외). 비면 주소 줄을 뺀다 */
  appUrl?: string;
}

/** 카카오톡 등에 붙는 초대장 글 */
export function inviteText(x: InviteInput): string {
  const title = clean(x.title, 30) || '공연';
  const when = [dateLabel(x.date), timeLabel(x.time)].filter(Boolean).join(' ');
  const lines = ['🎵 우쿨렐레 공연에 초대합니다', '', `「${title}」`, `📅 ${when}`];
  const place = clean(x.place ?? '', 40);
  if (place) lines.push(`📍 ${place}`);
  const songs = x.songTitles.map((t) => clean(t, 40)).filter(Boolean);
  if (songs.length) {
    lines.push('', '연주할 곡');
    for (const s of songs.slice(0, SONGS_SHOWN)) lines.push(`· ${s}`);
    if (songs.length > SONGS_SHOWN) lines.push(`· 외 ${songs.length - SONGS_SHOWN}곡`);
  }
  lines.push('', '오셔서 들어 주시면 큰 힘이 됩니다.');
  lines.push(x.appUrl ? `\n우쿨렐레 연습 앱 '와썹 우쿨렐레'에서 보냄\n${x.appUrl}` : "\n우쿨렐레 연습 앱 '와썹 우쿨렐레'에서 보냄");
  return lines.join('\n');
}

/** 지금 주소에서 앱 주소만(쿼리·해시 제외) */
export function appBaseUrl(href: string | undefined = globalThis.location?.href): string {
  try { const u = new URL(href ?? ''); return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin + u.pathname : ''; } catch { return ''; }
}

/** 달력 모양 날짜 칸: '12월' / '30' / '목' */
export function calendarParts(date: string): { month: string; day: string; weekday: string } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return { month: '', day: '', weekday: '' };
  return { month: `${+m[2]!}월`, day: String(+m[3]!), weekday: WEEKDAY_KO[weekdayIdx(dateDay(date))] ?? '' };
}

const icsEsc = (s: string): string => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,');
const pad = (n: number): string => String(n).padStart(2, '0');

/**
 * '내 달력에 넣기' 일정 파일. 시간이 있으면 그 시각부터 2시간(기기 현지 시각), 없으면 하루 종일.
 * 하루 전 오전 9시 알림 하나. 개인정보는 사용자가 넣은 이름·장소뿐.
 */
export function stageIcs(x: InviteInput & { id: string }, now: Date = new Date()): string {
  const d = x.date.replace(/-/g, '');
  const tm = /^(\d{2}):(\d{2})$/.exec(x.time ?? '');
  const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}00Z`;
  let when: string[];
  if (tm) {
    const start = +tm[1]! * 60 + +tm[2]!;
    const endMin = Math.min(start + 120, 23 * 60 + 59);
    when = [`DTSTART:${d}T${tm[1]}${tm[2]}00`, `DTEND:${d}T${pad(Math.floor(endMin / 60))}${pad(endMin % 60)}00`];
  } else {
    const nd = new Date(Date.UTC(+x.date.slice(0, 4), +x.date.slice(5, 7) - 1, +x.date.slice(8, 10) + 1));
    when = [`DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${nd.getUTCFullYear()}${pad(nd.getUTCMonth() + 1)}${pad(nd.getUTCDate())}`];
  }
  const songs = x.songTitles.map((t) => clean(t, 40)).filter(Boolean);
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Wassup Ukulele//Stage//KO', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:${x.id.replace(/[^A-Za-z0-9-]/g, '')}@wassup-ukulele`, `DTSTAMP:${stamp}`, ...when,
    `SUMMARY:${icsEsc(clean(x.title, 30) || '공연')}`,
  ];
  const place = clean(x.place ?? '', 40);
  if (place) lines.push(`LOCATION:${icsEsc(place)}`);
  if (songs.length) lines.push(`DESCRIPTION:${icsEsc(`연주할 곡: ${songs.join(', ')}`)}`);
  lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(clean(x.title, 30) || '공연')}`, tm ? 'TRIGGER:-P1D' : 'TRIGGER:-PT15H', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

/** 초대장 그림(1080×1350). 글꼴은 앱이 쓰는 고운바탕(제목)·본문 글꼴 */
export const INVITE_W = 1080;
export const INVITE_H = 1350;

export interface InviteColors { bg: string; paper: string; accent: string; ink: string; ink2: string; line: string }
export const INVITE_COLORS: InviteColors = { bg: '#B8146F', paper: '#FFFDF9', accent: '#B8146F', ink: '#18181B', ink2: '#5C5C64', line: '#EADFE5' };

/** 한 줄에 맞게 글자를 줄여 자른다(끝에 …) */
function fit(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t}…`;
}
/** 최대 두 줄로 나눈다(글자 단위) */
function wrap2(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  if (ctx.measureText(text).width <= maxW) return [text];
  let i = text.length;
  while (i > 1 && ctx.measureText(text.slice(0, i)).width > maxW) i--;
  const sp = text.lastIndexOf(' ', i);
  const cut = sp > i * 0.5 ? sp : i;
  return [text.slice(0, cut).trim(), fit(ctx, text.slice(cut).trim(), maxW)];
}

export function drawInvite(ctx: CanvasRenderingContext2D, x: InviteInput, c: InviteColors = INVITE_COLORS): void {
  const W = INVITE_W, H = INVITE_H, M = 64;
  const SERIF = '"UkeGowunB", "Nanum Myeongjo", serif';
  const SANS = '"UkeSansA", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
  ctx.fillStyle = c.bg; ctx.fillRect(0, 0, W, H);
  // 종이
  const px = M, py = M, pw = W - M * 2, ph = H - M * 2;
  ctx.fillStyle = c.paper;
  ctx.beginPath(); ctx.roundRect(px, py, pw, ph, 36); ctx.fill();
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  // 머리
  ctx.fillStyle = c.accent; ctx.font = `600 34px ${SANS}`;
  ctx.fillText('우쿨렐레 공연에 초대합니다', W / 2, py + 108);
  ctx.strokeStyle = c.line; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(W / 2 - 60, py + 140); ctx.lineTo(W / 2 + 60, py + 140); ctx.stroke();
  // 제목(두 줄까지)
  ctx.fillStyle = c.ink; ctx.font = `700 76px ${SERIF}`;
  const tl = wrap2(ctx, clean(x.title, 30) || '공연', pw - 120);
  let y = py + 250;
  for (const l of tl) { ctx.fillText(l, W / 2, y); y += 92; }
  // 달력 칸
  const cp = calendarParts(x.date);
  const cw = 260, ch = 280, cx = W / 2 - cw / 2, cy = y + 10;
  ctx.fillStyle = '#FFFFFF'; ctx.strokeStyle = c.line; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(cx, cy, cw, ch, 28); ctx.fill(); ctx.stroke();
  ctx.save(); ctx.beginPath(); ctx.roundRect(cx, cy, cw, 74, [28, 28, 0, 0]); ctx.clip();
  ctx.fillStyle = c.accent; ctx.fillRect(cx, cy, cw, 74); ctx.restore();
  ctx.fillStyle = '#FFFFFF'; ctx.font = `700 40px ${SANS}`; ctx.fillText(cp.month, W / 2, cy + 52);
  ctx.fillStyle = c.ink; ctx.font = `800 132px ${SANS}`; ctx.fillText(cp.day, W / 2, cy + 200);
  ctx.fillStyle = c.ink2; ctx.font = `600 38px ${SANS}`; ctx.fillText(`${cp.weekday}요일`, W / 2, cy + 252);
  y = cy + ch + 78;
  // 시간·장소
  ctx.fillStyle = c.ink; ctx.font = `700 46px ${SANS}`;
  const tlab = timeLabel(x.time);
  if (tlab) { ctx.fillText(fit(ctx, tlab, pw - 100), W / 2, y); y += 64; }
  const place = clean(x.place ?? '', 40);
  if (place) { ctx.fillStyle = c.ink2; ctx.font = `600 40px ${SANS}`; ctx.fillText(fit(ctx, place, pw - 100), W / 2, y); y += 60; }
  // 연주할 곡
  const songs = x.songTitles.map((t) => clean(t, 40)).filter(Boolean);
  if (songs.length) {
    y += 24;
    ctx.strokeStyle = c.line; ctx.beginPath(); ctx.moveTo(px + 90, y - 34); ctx.lineTo(px + pw - 90, y - 34); ctx.stroke();
    ctx.fillStyle = c.accent; ctx.font = `700 32px ${SANS}`; ctx.fillText('연주할 곡', W / 2, y + 14); y += 66;
    ctx.fillStyle = c.ink; ctx.font = `500 36px ${SANS}`;
    const room = Math.max(1, Math.floor((py + ph - 80 - y) / 50));
    const shown = songs.length > room ? songs.slice(0, room - 1) : songs;
    for (const s of shown) { ctx.fillText(fit(ctx, s, pw - 160), W / 2, y); y += 50; }
    if (shown.length < songs.length) { ctx.fillStyle = c.ink2; ctx.fillText(`외 ${songs.length - shown.length}곡`, W / 2, y); }
  }
  // 바닥
  ctx.fillStyle = c.ink2; ctx.font = `500 26px ${SANS}`;
  ctx.fillText('와썹 우쿨렐레', W / 2, py + ph - 44);
}
