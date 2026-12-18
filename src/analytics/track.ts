/**
 * D9 이용 통계(GoatCounter). count.js를 쓰지 않고 보낼 값을 앱이 정한다(개발요청 16번 D9 상세, 안내문 15번 1-2절 5번).
 * - 고르기 전(unset)·보내지 않기(off)면 아무것도 보내지 않는다.
 * - 쿼리 키는 p·e·q·ns·rnd만. 직전 주소(r)·제목(t)·화면 크기(s)·b, 기기 ID, 곡 제목·내용, 점수는 보내지 않는다.
 * - navigator.sendBeacon 한 번. 실패하면 버린다(재시도·대기열 없음).
 * - 엔드포인트는 index.html의 <meta name="goatcounter">(Vite 빌드가 스크립트 태그의 data 속성을 지워서 meta로 둠). 자리표시([계정명])가 남아 있으면 보내지 않는다.
 * - 자동 시험: window.__ukeE2E.beacons 배열이 있으면 실제 전송 대신 그 배열에 넣는다.
 */

export type AnalyticsChoice = 'unset' | 'on' | 'off';
export interface AnalyticsRecord {
  v: 1;
  choice: AnalyticsChoice;
  /** 그날 첫 실행(E2) 보낸 날 YYYY-MM-DD(기기 시간) */
  lastDay?: string;
  /** 그 주 첫 실행(E3) 보낸 주 YYYY-Www */
  lastWeek?: string;
  /** 처음 연 주(몇 주째 쓰는지 구간 계산용, 밖으로 보내지 않음) */
  firstSeenWeek?: string;
  /** E1(처음 보내기 고름)을 보냈는가 */
  firstSent?: boolean;
}
export const ANALYTICS_KEY = 'analytics';
export const UNSET: AnalyticsRecord = { v: 1, choice: 'unset' };

export function normalizeAnalytics(x: unknown): AnalyticsRecord {
  if (typeof x !== 'object' || x === null) return { ...UNSET };
  const o = x as Record<string, unknown>;
  const choice: AnalyticsChoice = o.choice === 'on' || o.choice === 'off' ? o.choice : 'unset';
  const r: AnalyticsRecord = { v: 1, choice };
  if (typeof o.lastDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.lastDay)) r.lastDay = o.lastDay;
  if (typeof o.lastWeek === 'string' && /^\d{4}-W\d{2}$/.test(o.lastWeek)) r.lastWeek = o.lastWeek;
  if (typeof o.firstSeenWeek === 'string' && /^\d{4}-W\d{2}$/.test(o.firstSeenWeek)) r.firstSeenWeek = o.firstSeenWeek;
  if (o.firstSent === true) r.firstSent = true;
  return r;
}

const pad = (n: number) => String(n).padStart(2, '0');
export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
/** ISO 주(월요일 시작), 기기 시간 기준 */
export function weekKey(d: Date): string {
  const t = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dow = (t.getDay() + 6) % 7; // 월=0
  t.setDate(t.getDate() - dow + 3); // 그 주 목요일
  const year = t.getFullYear();
  const jan4 = new Date(year, 0, 4);
  const w = 1 + Math.round(((t.getTime() - jan4.getTime()) / 86400000 - 3 + ((jan4.getDay() + 6) % 7)) / 7);
  return `${year}-W${pad(w)}`;
}
/** 주 번호를 그 주 월요일 날짜(ms)로 */
function weekStart(k: string): number {
  const m = /^(\d{4})-W(\d{2})$/.exec(k);
  if (!m) return NaN;
  const jan4 = new Date(Number(m[1]), 0, 4);
  const mon = new Date(jan4);
  mon.setDate(jan4.getDate() - ((jan4.getDay() + 6) % 7) + (Number(m[2]) - 1) * 7);
  return mon.getTime();
}
/** 몇 주째 쓰는지 구간: 첫 주 w1, 2~4주째 w2-4, 5주째부터 w5p */
export function weekBucket(firstSeen: string, now: string): 'w1' | 'w2-4' | 'w5p' {
  const n = Math.round((weekStart(now) - weekStart(firstSeen)) / (7 * 86400000)) + 1;
  if (!Number.isFinite(n) || n <= 1) return 'w1';
  return n <= 4 ? 'w2-4' : 'w5p';
}

const clean = (v: string | null) => (v ?? '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 32);
/**
 * 시작 주소에서 utm_source·utm_campaign 두 값만 읽는다(값은 [a-z0-9-]만, 32자까지).
 * q = E2에 실을 쿼리(없으면 null), hadQuery = 주소창 쿼리를 지워야 하는가
 */
export function readUtm(search: string): { q: string | null; hadQuery: boolean } {
  const sp = new URLSearchParams(search);
  const src = clean(sp.get('utm_source'));
  const camp = clean(sp.get('utm_campaign'));
  const parts: string[] = [];
  if (src) parts.push(`utm_source=${src}`);
  if (camp) parts.push(`utm_campaign=${camp}`);
  return { q: parts.length ? `?${parts.join('&')}` : null, hadQuery: search.length > 1 };
}

export interface Hit { p: string; event: boolean; q?: string | null; ns?: boolean }
export function hitUrl(endpoint: string, h: Hit, rnd: string): string {
  const sp = new URLSearchParams();
  sp.set('p', h.p);
  if (h.event) sp.set('e', 'true');
  if (h.q) sp.set('q', h.q);
  if (h.ns) sp.set('ns', '1');
  sp.set('rnd', rnd);
  return `${endpoint}?${sp.toString()}`;
}

/** 엔드포인트가 쓸 수 있는 값인가(https, goatcounter.com, 자리표시 없음) */
export function validEndpoint(v: string | null | undefined): v is string {
  return !!v && /^https:\/\/[a-z0-9-]+\.goatcounter\.com\/count$/.test(v);
}

export function randomTag(): string {
  return Math.random().toString(36).slice(2, 7).padEnd(5, '0');
}

/** 곡 하나의 통계 표시: 기본곡·곡 받기 곡은 곡 ID, 그 밖(개인 가져오기)은 personal */
export function songTagOf(song: { id: string; origin: { kind: string; site?: string } }): string {
  const ours = song.origin.kind === 'builtin' || (song.origin.kind === 'import' && song.origin.site === 'catalog');
  return ours ? song.id.replace(/[^a-z0-9-]/gi, '').slice(0, 60) : 'personal';
}

/** 곡 ID: 앱에 든 곡(기본곡·곡 받기)만 그대로, 나머지(개인 가져오기)는 personal */
export function songTag(id: string, known: ReadonlySet<string>): string {
  return known.has(id) ? id.replace(/[^a-z0-9-]/gi, '').slice(0, 60) : 'personal';
}
