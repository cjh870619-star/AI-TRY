// E8 백업 내보내기·가져오기 (11_plan 3-5). 가져온 파일은 외부 입력 → 필드 단위로 엄격히 검사.
import { kstIsoString, kstParts, isYmd } from './dates.js';

export const FORMAT = 'plant-note-backup';
export const FORMAT_VERSION = 1;
const MAX_FILE_CHARS = 200 * 1024 * 1024;

export function bufToDataUrl(buf, mime) {
  const b = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(s)}`;
}
export function dataUrlToBuf(url) {
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]*={0,2})$/.exec(url);
  if (!m) throw new Error('bad data url');
  const bin = atob(m[2]);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

export function backupFileName(now = new Date()) {
  const p = kstParts(now);
  const z = (n) => String(n).padStart(2, '0');
  return `plant-note-backup-${p.y}${z(p.mo)}${z(p.d)}-${z(p.h)}${z(p.mi)}.json`;
}

export async function exportBackup(db, { includePhotos = true, now = () => new Date(), appVersion = '0.1.0', catalogVersion = '' } = {}) {
  const [plants, records, photosRaw, calendarTime] = await Promise.all([
    db.getAll('plants'), db.getAll('records'), includePhotos ? db.getAll('photos') : [], db.getSetting('calendarTime', '08:00'),
  ]);
  const photos = photosRaw.map((p) => ({ id: p.id, mime: p.mime, main: bufToDataUrl(p.main, p.mime), thumb: bufToDataUrl(p.thumb, 'image/jpeg') }));
  const t = now();
  await db.setSetting('lastBackupAt', t.toISOString());
  return {
    format: FORMAT, formatVersion: FORMAT_VERSION, exportedAt: kstIsoString(t), appVersion, catalogVersion,
    includesPhotos: includePhotos,
    counts: { plants: plants.length, records: records.length, photos: photos.length },
    plants, records, photos,
    settings: { calendarTime, lastBackupAt: t.toISOString() },
  };
}
export const serializeBackup = (b) => JSON.stringify(b);

// ---------- 검사 ----------
class Bad extends Error {}
const must = (c, msg) => { if (!c) throw new Bad(msg); };
const isStr = (v, min = 0, max = Infinity) => typeof v === 'string' && v.length >= min && v.length <= max;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const ID = { test: (v) => typeof v === 'string' && ID_RE.test(v) }; // undefined가 'undefined' 문자열로 통과하지 않게
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/;
const optStr = (v, max) => (v === undefined || v === null ? null : (must(isStr(v, 0, max), 'str'), v));
const intIn = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;

function cleanOverride(o) {
  if (o === null || o === undefined) return null;
  must(typeof o === 'object', 'override');
  if (o.mode === 'all') { must(intIn(o.days, 1, 60), 'days'); return { mode: 'all', days: o.days }; }
  must(o.mode === 'season', 'mode');
  const out = { mode: 'season' };
  for (const s of ['spring', 'summer', 'autumn', 'winter']) {
    must(o[s] === null || o[s] === undefined || intIn(o[s], 1, 60), 'season days');
    out[s] = o[s] ?? null;
  }
  return out;
}

// 도감 id 검사(보안 S2): 목록을 받으면 실제 도감 id만, 없으면 최소한 Object.prototype 이름은 막음
const PROTO_NAMES = new Set(Object.getOwnPropertyNames(Object.prototype));
function knownCatalogId(id, catalogIds) {
  if (id === null) return null;
  if (catalogIds) return catalogIds.has(id) ? id : null;
  return PROTO_NAMES.has(id) ? null : id;
}

function cleanPlant(p, catalogIds) {
  must(p && typeof p === 'object', 'plant');
  must(ID.test(p.id), 'plant id');
  must(isStr(p.nickname, 1, 30), 'nickname');
  must(['confirmed', 'unknown', 'not_in_catalog'].includes(p.nameStatus), 'nameStatus');
  must(p.catalogId === null || ID.test(p.catalogId), 'catalogId');
  must(p.scientificName === null || isStr(p.scientificName, 1, 120), 'sci');
  must(p.photoId === null || p.photoId === undefined || ID.test(p.photoId), 'photoId');
  must(isYmd(p.acquiredAt), 'acquiredAt');
  must(p.water && typeof p.water === 'object', 'water');
  must(p.water.snoozeUntil === null || p.water.snoozeUntil === undefined || isYmd(p.water.snoozeUntil), 'snooze');
  must(ISO.test(p.createdAt) && ISO.test(p.updatedAt), 'times');
  must(typeof p.archived === 'boolean', 'archived');
  const hist = p.idHistory === undefined ? [] : p.idHistory;
  must(Array.isArray(hist) && hist.length <= 5, 'idHistory');
  // 도감에 없는 id(또는 __proto__·constructor 등)는 버리고 '이름 모름'으로(기록·사진은 유지)
  const catalogId = knownCatalogId(p.catalogId, catalogIds);
  const nameStatus = p.catalogId !== null && catalogId === null && p.nameStatus === 'confirmed' ? 'unknown' : p.nameStatus;
  return {
    id: p.id, nickname: p.nickname, nameStatus, catalogId, scientificName: p.scientificName,
    commonNameRef: optStr(p.commonNameRef, 80), photoId: p.photoId ?? null, location: optStr(p.location, 30) ?? '',
    acquiredAt: p.acquiredAt,
    water: { override: cleanOverride(p.water.override), snoozeUntil: p.water.snoozeUntil ?? null },
    memo: optStr(p.memo, 500) ?? '',
    idHistory: hist.map((h) => {
      must(h && ISO.test(h.at) && isStr(h.topScientificName, 1, 120) && typeof h.score === 'number' && h.score >= 0 && h.score <= 1, 'hist');
      return { at: h.at, topScientificName: h.topScientificName, score: h.score, engineVersion: optStr(h.engineVersion, 40) ?? '' };
    }),
    createdAt: p.createdAt, updatedAt: p.updatedAt, archived: p.archived,
  };
}
function cleanRecord(r) {
  must(r && typeof r === 'object', 'record');
  must(ID.test(r.id) && ID.test(r.plantId), 'record ids');
  must(['water', 'fertilizer', 'repot', 'check_wet', 'note'].includes(r.type), 'type');
  must(isYmd(r.date), 'date');
  must(ISO.test(r.createdAt), 'createdAt');
  return { id: r.id, plantId: r.plantId, type: r.type, date: r.date, note: optStr(r.note, 300) ?? '', createdAt: r.createdAt };
}
/** 바이트 앞부분(매직 넘버)으로 본 이미지 형식. 모르면 null */
export function sniffImage(buf) {
  const b = new Uint8Array(buf);
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return 'image/png';
  if (b.length >= 12 && String.fromCharCode(...b.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...b.subarray(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}
function cleanPhoto(p) {
  must(p && typeof p === 'object' && ID.test(p.id), 'photo');
  must(['image/jpeg', 'image/png', 'image/webp'].includes(p.mime), 'mime');
  must(isStr(p.main, 1, 30 * 1024 * 1024) && isStr(p.thumb, 1, 2 * 1024 * 1024), 'photo size');
  let main, thumb;
  try {
    main = dataUrlToBuf(p.main);
    thumb = dataUrlToBuf(p.thumb);
  } catch { throw new Bad('photo data'); }
  must(sniffImage(main) === p.mime && sniffImage(thumb) !== null, 'photo magic');
  return { id: p.id, mime: p.mime, main, thumb };
}

/**
 * 가져온 사진을 모두 다시 인코딩(보안 S1: EXIF·위치 정보·주석 세그먼트 제거).
 * reencode(Blob) → {main: Blob, thumb: Blob}(앱에서는 photo.js processPhoto). 실패한 사진은 빼고, 그 사진을 쓰던 식물은 photoId를 비움.
 */
export async function reencodeBackupPhotos(data, reencode) {
  const photos = [];
  const dropped = new Set();
  for (const ph of data.photos) {
    try {
      const out = await reencode(new Blob([ph.main], { type: ph.mime }));
      photos.push({ id: ph.id, mime: 'image/jpeg', main: await out.main.arrayBuffer(), thumb: await out.thumb.arrayBuffer() });
    } catch {
      dropped.add(ph.id);
    }
  }
  const plants = data.plants.map((p) => (p.photoId && dropped.has(p.photoId) ? { ...p, photoId: null } : p));
  return { ...data, plants, photos };
}
const uniq = (arr) => new Set(arr.map((x) => x.id)).size === arr.length;

/**
 * @param {string} text
 * @param {{catalogIds?: Set<string>}} [opt] catalogIds: 실제 도감 id(없는 id는 null + 이름 모름)
 * @returns {{ok:true, data, counts} | {ok:false, error:'corrupt'|'newer'}}
 */
export function parseBackup(text, { catalogIds } = {}) {
  try {
    must(typeof text === 'string' && text.length > 0 && text.length < MAX_FILE_CHARS, 'size');
    let b;
    try { b = JSON.parse(text); } catch { throw new Bad('json'); }
    must(b && typeof b === 'object' && b.format === FORMAT, 'format');
    must(Number.isInteger(b.formatVersion) && b.formatVersion >= 1, 'version');
    if (b.formatVersion > FORMAT_VERSION) return { ok: false, error: 'newer' };
    must(Array.isArray(b.plants) && Array.isArray(b.records) && Array.isArray(b.photos ?? []), 'arrays');
    const plants = b.plants.map((p) => cleanPlant(p, catalogIds));
    const records = b.records.map(cleanRecord);
    const photos = (b.photos ?? []).map(cleanPhoto);
    must(uniq(plants) && uniq(records) && uniq(photos), 'dup id');
    const settings = {};
    if (b.settings && /^\d{2}:\d{2}$/.test(b.settings.calendarTime ?? '')) settings.calendarTime = b.settings.calendarTime;
    return { ok: true, data: { plants, records, photos, settings }, counts: { plants: plants.length, records: records.length, photos: photos.length } };
  } catch (e) {
    if (e instanceof Bad) return { ok: false, error: 'corrupt' };
    return { ok: false, error: 'corrupt' };
  }
}

/** 한 트랜잭션으로 반영. mode: 'merge'(같은 id는 updatedAt 최신, 기록 합집합) | 'replace'(전부 지우고 복원) */
export async function importBackup(db, data, mode = 'merge') {
  const existing = mode === 'merge' ? new Map((await db.getAll('plants')).map((p) => [p.id, p])) : new Map();
  const existingRecords = mode === 'merge' ? new Set((await db.getAll('records')).map((r) => r.id)) : new Set();
  const existingPhotos = mode === 'merge' ? new Set((await db.getAll('photos')).map((r) => r.id)) : new Set();
  const plants = data.plants.filter((p) => !existing.has(p.id) || p.updatedAt > existing.get(p.id).updatedAt);
  const records = data.records.filter((r) => !existingRecords.has(r.id));
  const photos = data.photos.filter((p) => mode === 'replace' || !existingPhotos.has(p.id) || plants.some((pl) => pl.photoId === p.id));
  await db.tx(['plants', 'records', 'photos', 'settings'], (s) => {
    if (mode === 'replace') { s.plants.clear(); s.records.clear(); s.photos.clear(); }
    for (const p of plants) s.plants.put(p);
    for (const r of records) s.records.put(r);
    for (const p of photos) s.photos.put(p);
    if (data.settings?.calendarTime) s.settings.put({ key: 'calendarTime', value: data.settings.calendarTime });
    s.settings.put({ key: 'lastChangeAt', value: new Date().toISOString() });
  });
  return { plants: data.plants.length, records: data.records.length, photos: data.photos.length };
}
