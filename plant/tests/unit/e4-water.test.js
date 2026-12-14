// E4 물 주기 계산(11_plan 4-2 필수 사례)
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { todayKst, kstDateOf, addDays, diffDays, seasonOf, computeWater, todayList, applyWatered, applyStillWet, undoAction } from '../../src/lib/water.js';

const catalog = JSON.parse(readFileSync(new URL('../../src/data/plants.json', import.meta.url), 'utf8')).plants;
const byId = Object.fromEntries(catalog.map((p) => [p.id, p]));
const monstera = byId['monstera-deliciosa']; // 봄·여름·가을 keep_moist [3,5], 겨울 surface_dry [7,10]

const P = (over = {}) => ({
  id: 'p1', nickname: '몬디', catalogId: 'monstera-deliciosa', nameStatus: 'confirmed',
  createdAt: '2026-12-01T03:00:00.000Z', water: { override: null, snoozeUntil: null }, ...over,
});
const W = (date, id = date) => ({ id, plantId: 'p1', type: 'water', date });

describe('E4 날짜 기본', () => {
  it('기기 시간대와 상관없이 한국 날짜(TZ 환경변수=' + process.env.TZ + ')', () => {
    expect(todayKst(new Date('2026-12-11T15:00:00Z'))).toBe('2026-12-12');
    expect(todayKst(new Date('2026-12-11T14:59:59Z'))).toBe('2026-12-11');
    expect(kstDateOf('2026-12-31T16:00:00.000Z')).toBe('2027-01-01');
  });
  it('addDays·diffDays (윤년)', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(diffDays('2026-12-12', '2026-12-01')).toBe(11);
  });
  it.each([
    ['2026-02-28', 'winter'], ['2028-02-29', 'winter'], ['2026-03-01', 'spring'],
    ['2026-05-31', 'spring'], ['2026-06-01', 'summer'], ['2026-08-31', 'summer'],
    ['2026-09-01', 'autumn'], ['2026-11-30', 'autumn'], ['2026-12-01', 'winter'],
  ])('seasonOf(%s) = %s', (d, s) => expect(seasonOf(d)).toBe(s));
});

describe('E4 다음 확인일', () => {
  it('기록 없음(=마지막 물 준 날 모름) → 등록일에 바로 확인', () => {
    const r = computeWater({ plant: P(), records: [], entry: monstera, today: '2026-12-12' });
    expect(r.due).toBe('2026-12-01');
    expect(r.isDue).toBe(true);
    expect(r.overdueDays).toBe(11);
  });
  it('과거 날짜로 입력한 물 기록 → 그 날 + 계절 주기 최솟값', () => {
    const r = computeWater({ plant: P(), records: [W('2026-12-05')], entry: monstera, today: '2026-12-12' });
    expect(r).toMatchObject({ base: '2026-12-05', interval: 7, due: '2026-12-12', isDue: true, overdueDays: 0, source: 'catalog', season: 'winter' });
  });
  it('가장 최근 물 기록 기준(입력 순서 무관), check_wet·note는 무시', () => {
    const recs = [W('2026-12-08', 'a'), W('2026-12-02', 'b'), { id: 'c', plantId: 'p1', type: 'check_wet', date: '2026-12-11' }];
    expect(computeWater({ plant: P(), records: recs, entry: monstera, today: '2026-12-12' }).base).toBe('2026-12-08');
  });
  it.each([
    ['2026-02-28', 7, '2026-03-07'], // 겨울 주기(L의 계절)
    ['2026-03-01', 3, '2026-03-04'],
    ['2028-02-29', 7, '2028-03-07'], // 윤일
    ['2026-05-31', 3, '2026-06-03'],
    ['2026-06-01', 3, '2026-06-04'],
    ['2026-11-30', 3, '2026-12-03'],
    ['2026-12-01', 7, '2026-12-08'],
  ])('계절 경계: 물 준 날 %s → 주기 %i일, 다음 %s', (L, I, N) => {
    const r = computeWater({ plant: P(), records: [W(L)], entry: monstera, today: '2026-01-01' });
    expect(r.interval).toBe(I);
    expect(r.due).toBe(N);
  });
  it('윤년 2월: 2028-02-27 + 7 = 03-05, 평년 2027-02-27 + 7 = 03-06', () => {
    expect(computeWater({ plant: P(), records: [W('2028-02-27')], entry: monstera, today: '2028-01-01' }).due).toBe('2028-03-05');
    expect(computeWater({ plant: P(), records: [W('2027-02-27')], entry: monstera, today: '2027-01-01' }).due).toBe('2027-03-06');
  });
  it('사용자 조정 all 모드', () => {
    const p = P({ water: { override: { mode: 'all', days: 10 }, snoozeUntil: null } });
    const r = computeWater({ plant: p, records: [W('2026-07-01')], entry: monstera, today: '2026-07-01' });
    expect(r).toMatchObject({ interval: 10, source: 'user', due: '2026-07-11' });
  });
  it('사용자 조정 season 모드: 지정한 계절만, 나머지는 도감', () => {
    const p = P({ water: { override: { mode: 'season', spring: null, summer: null, autumn: null, winter: 12 }, snoozeUntil: null } });
    expect(computeWater({ plant: p, records: [W('2026-12-01')], entry: monstera, today: '2026-12-01' })).toMatchObject({ interval: 12, source: 'user' });
    expect(computeWater({ plant: p, records: [W('2026-07-01')], entry: monstera, today: '2026-07-01' })).toMatchObject({ interval: 3, source: 'catalog' });
  });
  it('미루기(snoozeUntil)가 N보다 뒤면 N = snoozeUntil', () => {
    const p = P({ water: { override: null, snoozeUntil: '2026-12-14' } });
    const r = computeWater({ plant: p, records: [W('2026-12-05')], entry: monstera, today: '2026-12-12' });
    expect(r.due).toBe('2026-12-14');
    expect(r.isDue).toBe(false);
  });
  it('미루기가 N보다 앞이면 N 그대로', () => {
    const p = P({ water: { override: null, snoozeUntil: '2026-12-10' } });
    expect(computeWater({ plant: p, records: [W('2026-12-05')], entry: monstera, today: '2026-12-12' }).due).toBe('2026-12-12');
  });
  it('도감 없음(이름 모름) → 임시 7일', () => {
    const p = P({ catalogId: null, nameStatus: 'unknown' });
    expect(computeWater({ plant: p, records: [W('2026-12-01')], entry: null, today: '2026-12-12' })).toMatchObject({ interval: 7, source: 'temp', due: '2026-12-08', overdueDays: 4 });
  });
  it('도감 없음 + season 조정: 지정 계절만 사용자 값, 나머지 7', () => {
    const p = P({ catalogId: null, water: { override: { mode: 'season', spring: null, summer: null, autumn: null, winter: 4 }, snoozeUntil: null } });
    expect(computeWater({ plant: p, records: [W('2026-12-01')], entry: null, today: '2026-12-12' }).interval).toBe(4);
    expect(computeWater({ plant: p, records: [W('2026-06-01')], entry: null, today: '2026-12-12' }).interval).toBe(7);
  });
});

describe('E4 물 줬어요·아직 젖어 있어요·되돌리기', () => {
  it('물 줬어요: 오늘 water 기록 추가, snooze 해제, 재계산', () => {
    const p = P({ water: { override: null, snoozeUntil: '2026-12-13' } });
    const { record, plant } = applyWatered(p, '2026-12-12', () => 'r-new');
    expect(record).toMatchObject({ id: 'r-new', plantId: 'p1', type: 'water', date: '2026-12-12' });
    expect(plant.water.snoozeUntil).toBe(null);
    const r = computeWater({ plant, records: [record], entry: monstera, today: '2026-12-12' });
    expect(r.due).toBe('2026-12-19');
    expect(r.isDue).toBe(false);
  });
  it('아직 젖어 있어요: check_wet 기록 + snoozeUntil = 오늘+2', () => {
    const { record, plant } = applyStillWet(P(), '2026-12-12', () => 'w1');
    expect(record.type).toBe('check_wet');
    expect(plant.water.snoozeUntil).toBe('2026-12-14');
    const r = computeWater({ plant, records: [record], entry: monstera, today: '2026-12-12' });
    expect(r.due).toBe('2026-12-14');
  });
  it('되돌리기: 기록을 지우고 식물 상태를 이전으로', () => {
    const before = P({ water: { override: null, snoozeUntil: '2026-12-13' } });
    const act = applyWatered(before, '2026-12-12', () => 'r1');
    const undone = undoAction(act, before);
    expect(undone).toEqual({ deleteRecordId: 'r1', plant: before });
    expect(computeWater({ plant: undone.plant, records: [], entry: monstera, today: '2026-12-12' }).due).toBe('2026-12-13');
  });
});

describe('E4 오늘 목록', () => {
  it('N ≤ 오늘만 포함, 지난 일수 많은 순 → 애칭 가나다 순, 보관 식물 제외', () => {
    const plants = [
      P({ id: 'a', nickname: '하늘' }), P({ id: 'b', nickname: '가람' }), P({ id: 'c', nickname: '나무' }),
      P({ id: 'd', nickname: '다음' }), P({ id: 'e', nickname: '보관', archived: true }),
    ];
    const recs = { a: [W('2026-12-01')], b: [W('2026-12-01')], c: [W('2026-12-04')], d: [W('2026-12-10')] };
    const list = todayList({ plants, recordsByPlant: recs, catalogById: byId, today: '2026-12-12' });
    expect(list.map((x) => x.plant.id)).toEqual(['b', 'a', 'c']);
    expect(list[0].water.overdueDays).toBe(4);
    expect(list[2].water.overdueDays).toBe(1);
  });
});
