// D9 이용 통계(개발요청 16번 'D9 완료 확인' 1~5)
import { describe, it, expect, beforeEach } from 'vitest';
import { analyticsRecord, captureUtm, chooseAnalytics, setAnalytics, track, trackOpen } from '../../src/analytics/index.ts';
import { UNSET, songTagOf, normalizeAnalytics, readUtm, songTag, validEndpoint, weekBucket, weekKey, dayKey } from '../../src/analytics/track.ts';

const g = globalThis as unknown as { __ukeE2E?: { beacons?: string[] } };
let beacons: string[];
beforeEach(() => { beacons = []; g.__ukeE2E = { beacons }; setAnalytics({ ...UNSET }); });
const params = (u: string) => new URL(u).searchParams;
const D = (s: string) => new Date(`${s}T10:00:00`);

describe('동의 전·거부 때는 보내지 않음', () => {
  it('unset·off이면 track·trackOpen 모두 0건', () => {
    track('tuner-start');
    trackOpen(D('2026-12-18'), false);
    setAnalytics({ v: 1, choice: 'off' });
    track('tuner-start');
    trackOpen(D('2026-12-19'), false);
    expect(beacons).toHaveLength(0);
  });
});

describe('보내는 값', () => {
  it('쿼리 키는 p·e·q·ns·rnd 밖에 없음(r·t·s·b 없음)', () => {
    captureUtm({ search: '?utm_source=qr', pathname: '/', hash: '' } as Location, { state: null, replaceState() {} } as unknown as History);
    chooseAnalytics('on', D('2026-12-18'), false);
    track('tuner-start');
    expect(beacons.length).toBeGreaterThanOrEqual(3);
    for (const u of beacons) {
      for (const k of params(u).keys()) expect(['p', 'e', 'q', 'ns', 'rnd']).toContain(k);
      expect(params(u).get('rnd')).toMatch(/^[a-z0-9]{5}$/);
    }
  });
  it('utm: 두 값만 남기고 주소창 쿼리를 지움, 해시는 그대로', () => {
    let replaced = '';
    const loc = { search: '?utm_source=qr&utm_campaign=bokji-a01&fbclid=x&name=홍', pathname: '/WassupUkulele/', hash: '#import=abc' } as Location;
    captureUtm(loc, { state: null, replaceState: (_s: unknown, _t: string, u: string) => { replaced = u; } } as unknown as History);
    expect(replaced).toBe('/WassupUkulele/#import=abc');
    chooseAnalytics('on', D('2026-12-18'), true);
    const e2 = beacons.find((u) => params(u).get('p')!.startsWith('/open-day'))!;
    expect(params(e2).get('p')).toBe('/open-day-app');
    expect(params(e2).get('q')).toBe('?utm_source=qr&utm_campaign=bokji-a01');
    expect(params(e2).has('e')).toBe(false);
    expect(readUtm('?utm_source=QR Code!!&utm_campaign=' + 'a'.repeat(50)).q).toBe('?utm_source=qrcode&utm_campaign=' + 'a'.repeat(32));
  });
  it('같은 날 두 번 → E2 1회, 같은 주 → E3 1회, E2 말고는 e=true', () => {
    captureUtm({ search: '', pathname: '/', hash: '' } as Location, { state: null, replaceState() {} } as unknown as History);
    chooseAnalytics('on', D('2026-12-14'), false); // 월
    trackOpen(D('2026-12-14'), false);
    trackOpen(D('2026-12-16'), false); // 같은 주 다른 날
    const ps = beacons.map((u) => params(u).get('p'));
    expect(ps.filter((p) => p === '/open-day-web')).toHaveLength(2);
    expect(ps.filter((p) => p!.startsWith('open-week'))).toEqual(['open-week-w1']);
    expect(ps.filter((p) => p === 'first-run')).toHaveLength(1);
    for (const u of beacons) expect(params(u).get('e')).toBe(params(u).get('p')!.startsWith('/') ? null : 'true');
    // 다음 주는 다시, 구간은 w2-4
    trackOpen(D('2026-12-21'), false);
    expect(beacons.map((u) => params(u).get('p'))).toContain('open-week-w2-4');
    expect(analyticsRecord().firstSeenWeek).toBe('2026-W51');
  });
  it('개인 가져오기 곡은 personal, 제목 없음', () => {
    const known = new Set(['original-hello-ukulele', 'catalog-santa-lucia']);
    expect(songTag('original-hello-ukulele', known)).toBe('original-hello-ukulele');
    expect(songTag('imp-123', known)).toBe('personal');
    chooseAnalytics('on', D('2026-12-18'), false);
    track(`song-open-${songTag('imp-123', known)}`);
    expect(params(beacons.at(-1)!).get('p')).toBe('song-open-personal');
    expect(beacons.join(' ')).not.toContain('imp-123');
    expect(songTagOf({ id: 'catalog-maggie', origin: { kind: 'import', site: 'catalog' } })).toBe('catalog-maggie');
    expect(songTagOf({ id: 'imp-9', origin: { kind: 'import', site: 'ultimate-guitar' } })).toBe('personal');
  });
  it('E1은 처음 한 번만, 끈 뒤 다시 켜도 다시 안 보냄', () => {
    chooseAnalytics('on', D('2026-12-18'), false);
    chooseAnalytics('off', D('2026-12-18'), false);
    track('tuner-start');
    chooseAnalytics('on', D('2026-12-18'), false);
    expect(beacons.filter((u) => params(u).get('p') === 'first-run')).toHaveLength(1);
    expect(beacons.filter((u) => params(u).get('p') === 'tuner-start')).toHaveLength(0);
  });
});

describe('도우미', () => {
  it('주·날짜·구간', () => {
    expect(weekKey(D('2026-12-18'))).toBe('2026-W51');
    expect(weekKey(D('2027-01-01'))).toBe('2026-W53');
    expect(weekKey(D('2027-01-04'))).toBe('2027-W01');
    expect(dayKey(D('2026-01-05'))).toBe('2026-01-05');
    expect(weekBucket('2026-W51', '2026-W51')).toBe('w1');
    expect(weekBucket('2026-W51', '2027-W01')).toBe('w2-4'); // 2026년은 53주까지
    expect(weekBucket('2026-W51', '2027-W02')).toBe('w5p');
  });
  it('엔드포인트: 자리표시·다른 주소는 거부', () => {
    expect(validEndpoint('https://[계정명].goatcounter.com/count')).toBe(false);
    expect(validEndpoint('https://REPLACE-ACCOUNT.goatcounter.com/count')).toBe(false);
    expect(validEndpoint('https://evil.example.com/count')).toBe(false);
    expect(validEndpoint('https://wassup.goatcounter.com/count')).toBe(true);
  });
  it('저장값 손상은 unset', () => {
    expect(normalizeAnalytics(null).choice).toBe('unset');
    expect(normalizeAnalytics({ choice: 'yes' }).choice).toBe('unset');
    expect(normalizeAnalytics({ choice: 'on', lastDay: 'x' })).toEqual({ v: 1, choice: 'on' });
  });
});
