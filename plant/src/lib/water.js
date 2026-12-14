// E4 물 주기 계산 (11_plan 4-1~4-3)
import { todayKst, kstDateOf, addDays, diffDays } from './dates.js';
export { todayKst, kstDateOf, addDays, diffDays };

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
export const SEASON_KO = { spring: '봄', summer: '여름', autumn: '가을', winter: '겨울' };
export const TEMP_INTERVAL = 7; // 도감 없음 임시 주기 [가정]
export const SNOOZE_DAYS = 2; // 아직 젖어 있어요 [가정]

export function seasonOf(ymd) {
  const m = +ymd.slice(5, 7);
  if (m >= 3 && m <= 5) return 'spring';
  if (m >= 6 && m <= 8) return 'summer';
  if (m >= 9 && m <= 11) return 'autumn';
  return 'winter';
}

/** 계절 s의 주기와 출처. */
export function intervalFor(plant, entry, season) {
  const o = plant?.water?.override;
  if (o?.mode === 'all' && Number.isInteger(o.days)) return { days: o.days, source: 'user' };
  if (o?.mode === 'season' && Number.isInteger(o[season])) return { days: o[season], source: 'user' };
  if (entry) return { days: entry.water[season].intervalDays[0], source: 'catalog' };
  return { days: TEMP_INTERVAL, source: 'temp' };
}

export function lastWaterDate(records) {
  let best = null;
  for (const r of records || []) if (r.type === 'water' && (!best || r.date > best)) best = r.date;
  return best;
}

export function computeWater({ plant, records, entry, today }) {
  const L = lastWaterDate(records);
  const registered = plant.createdAt ? kstDateOf(plant.createdAt) : today;
  const season = seasonOf(L || today);
  const { days, source } = intervalFor(plant, entry, season);
  let due = L ? addDays(L, days) : registered;
  const snooze = plant.water?.snoozeUntil;
  if (snooze && snooze > due) due = snooze;
  const d = diffDays(today, due);
  return {
    base: L, interval: days, source, season, due,
    isDue: d >= 0, overdueDays: Math.max(0, d), daysLeft: Math.max(0, -d),
    code: entry ? entry.water[season].code : null,
  };
}

const collator = new Intl.Collator('ko');
/** 도감 조회(Map 또는 일반 객체). 자기 속성만 봄 → __proto__·constructor 같은 id는 null(보안 S2) */
export function lookupEntry(catalogById, id) {
  if (id === null || id === undefined) return null;
  if (catalogById instanceof Map) return catalogById.get(id) || null;
  return Object.hasOwn(catalogById, id) ? catalogById[id] : null;
}
export function todayList({ plants, recordsByPlant, catalogById, today }) {
  return plants
    .filter((p) => !p.archived)
    .map((p) => ({ plant: p, water: computeWater({ plant: p, records: (Object.hasOwn(recordsByPlant, p.id) && recordsByPlant[p.id]) || [], entry: lookupEntry(catalogById, p.catalogId), today }) }))
    .filter((x) => x.water.isDue)
    .sort((a, b) => b.water.overdueDays - a.water.overdueDays || collator.compare(a.plant.nickname, b.plant.nickname));
}

const withWater = (plant, patch) => ({ ...plant, water: { override: null, snoozeUntil: null, ...plant.water, ...patch } });

export function applyWatered(plant, today, newId) {
  return { record: { id: newId(), plantId: plant.id, type: 'water', date: today, note: '' }, plant: withWater(plant, { snoozeUntil: null }) };
}
export function applyStillWet(plant, today, newId) {
  return { record: { id: newId(), plantId: plant.id, type: 'check_wet', date: today, note: '' }, plant: withWater(plant, { snoozeUntil: addDays(today, SNOOZE_DAYS) }) };
}
/** 되돌리기: 추가했던 기록 id와 이전 식물 상태 */
export function undoAction(action, before) {
  return { deleteRecordId: action.record.id, plant: before };
}
