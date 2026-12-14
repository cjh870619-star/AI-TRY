// 한국 날짜(Asia/Seoul) 기준 YYYY-MM-DD 계산. 기기 시간대와 무관.
const KST_OFFSET_MS = 9 * 3600 * 1000; // 한국은 일광절약시간 없음

export function todayKst(now = new Date()) {
  return new Date(now.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);
}
export function kstDateOf(iso) {
  return todayKst(new Date(iso));
}
/** 한국 시각 문자열 YYYY-MM-DDTHH:mm:ss+09:00 */
export function kstIsoString(now = new Date()) {
  return new Date(now.getTime() + KST_OFFSET_MS).toISOString().slice(0, 19) + '+09:00';
}
export function kstParts(now = new Date()) {
  const d = new Date(now.getTime() + KST_OFFSET_MS);
  return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), dow: d.getUTCDay() };
}
const ymdToUtc = (ymd) => Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10));
export function addDays(ymd, n) {
  return new Date(ymdToUtc(ymd) + n * 86400000).toISOString().slice(0, 10);
}
/** a - b (일) */
export function diffDays(a, b) {
  return Math.round((ymdToUtc(a) - ymdToUtc(b)) / 86400000);
}
export function dowOf(ymd) {
  return new Date(ymdToUtc(ymd)).getUTCDay();
}
export const isYmd = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(ymdToUtc(s)) && new Date(ymdToUtc(s)).toISOString().slice(0, 10) === s;

const DOW = ['일', '월', '화', '수', '목', '금', '토'];
/** "12월 26일" */
export const fmtMonthDay = (ymd) => `${+ymd.slice(5, 7)}월 ${+ymd.slice(8, 10)}일`;
/** "12월 12일 토요일" */
export const fmtMonthDayDow = (ymd) => `${fmtMonthDay(ymd)} ${DOW[dowOf(ymd)]}요일`;
/** "2026년 12월 12일" */
export const fmtFull = (ymd) => `${+ymd.slice(0, 4)}년 ${fmtMonthDay(ymd)}`;
/** "오전 9시" / "오후 7시 30분" */
export function fmtTime(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  const ap = h < 12 ? '오전' : '오후';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${ap} ${h12}시${m ? ` ${m}분` : ''}`;
}
