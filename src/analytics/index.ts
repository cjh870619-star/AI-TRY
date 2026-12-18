/**
 * D9 이용 통계 실행부: 앱 전체가 쓰는 track() 하나. 동의 상태는 App이 저장소에서 읽어 setAnalytics()로 넣는다.
 * 고르기 전·보내지 않기면 track()은 아무것도 하지 않는다.
 */
import { type AnalyticsRecord, type Hit, UNSET, dayKey, hitUrl, randomTag, readUtm, validEndpoint, weekBucket, weekKey } from './track.ts';

interface E2EHook { beacons?: string[]; goatcounter?: string }
const e2e = (): E2EHook | undefined => (globalThis as unknown as { __ukeE2E?: E2EHook }).__ukeE2E;

let rec: AnalyticsRecord = { ...UNSET };
let utmQ: string | null = null;

export function analyticsRecord(): AnalyticsRecord { return rec; }
export function setAnalytics(r: AnalyticsRecord): void { rec = r; }

function endpoint(): string | null {
  const hook = e2e();
  if (hook?.beacons) return hook.goatcounter ?? 'https://e2e.goatcounter.com/count';
  if (typeof document === 'undefined') return null;
  const v = document.querySelector('meta[name="goatcounter"]')?.getAttribute('content');
  return validEndpoint(v) ? v : null;
}

function send(h: Hit): void {
  if (rec.choice !== 'on') return;
  const ep = endpoint();
  if (!ep) return;
  const url = hitUrl(ep, h, randomTag());
  const hook = e2e();
  if (hook?.beacons) { hook.beacons.push(url); return; }
  try { navigator.sendBeacon?.(url); } catch { /* 실패하면 버림 */ }
}

/** E4~E12: 기능을 쓴 표시(매번 셈) */
export function track(name: string): void {
  send({ p: name, event: true, ns: true });
}

/**
 * 앱 시작 때 한 번: utm 두 값만 메모리에 두고 주소창 쿼리를 지운다(해시는 그대로).
 * 공유 쿼리(?share=…)가 있으면 그 처리가 먼저라 건드리지 않는다.
 */
export function captureUtm(loc: Location = location, hist: History = history, skip = false): void {
  if (skip) return;
  const u = readUtm(loc.search);
  utmQ = u.q;
  if (u.hadQuery) {
    try { hist.replaceState(hist.state, '', loc.pathname + loc.hash); } catch { /* 무시 */ }
  }
}

/**
 * E2(그날 첫 실행, 페이지뷰 + utm)·E3(그 주 첫 실행). 바뀐 기록을 돌려준다(App이 저장). 보내지 않으면 기록도 그대로.
 * firstSeenWeek는 보내기와 관계없이 처음 연 주를 남긴다(밖으로 보내지 않음).
 */
export function trackOpen(now: Date, standalone: boolean): AnalyticsRecord {
  let r = rec;
  const wk = weekKey(now);
  if (!r.firstSeenWeek) r = { ...r, firstSeenWeek: wk };
  if (r.choice === 'on') {
    const day = dayKey(now);
    if (r.lastDay !== day) {
      rec = r;
      send({ p: standalone ? '/open-day-app' : '/open-day-web', event: false, q: utmQ });
      utmQ = null;
      r = { ...r, lastDay: day };
    }
    if (r.lastWeek !== wk) {
      rec = r;
      send({ p: `open-week-${weekBucket(r.firstSeenWeek!, wk)}`, event: true });
      r = { ...r, lastWeek: wk };
    }
  }
  rec = r;
  return r;
}

/** 선택 화면·설정에서 고름. '보내기'를 처음 고르면 E1 + 그날 열기(E2·E3) */
export function chooseAnalytics(choice: 'on' | 'off', now: Date, standalone: boolean): AnalyticsRecord {
  rec = { ...rec, choice };
  if (choice === 'on') {
    if (!rec.firstSent) { send({ p: 'first-run', event: true }); rec = { ...rec, firstSent: true }; }
    return trackOpen(now, standalone);
  }
  return rec;
}
