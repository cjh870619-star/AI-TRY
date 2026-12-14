// 종단 테스트 공용 도우미
import { expect } from '@playwright/test';

export const APP = 'http://127.0.0.1:4173/plant-note/'; // 운영 빌드(dist)
// 개발 서버: ?mock=<종류>(오류 화면 시연)는 개발 서버에서만 켜짐(보안 S7). 가짜 키 E2E-FAKE-KEY가 들어 있음(playwright.config.js)
export const DEV = 'http://127.0.0.1:5173/';
export const DEMO = { demoMode: true }; // 운영 빌드에서 시연 모드: 설정 스위치와 같은 저장값
export const FIX = new URL('../fixtures/', import.meta.url).pathname;

export const kstToday = (offsetDays = 0) => new Date(Date.now() + 9 * 3600e3 + offsetDays * 86400e3).toISOString().slice(0, 10);

export function plant(over = {}) {
  const now = new Date().toISOString();
  return {
    id: 'p-' + Math.random().toString(36).slice(2, 8), nickname: '몬디', nameStatus: 'confirmed', catalogId: 'monstera-deliciosa',
    scientificName: 'Monstera deliciosa', commonNameRef: null, photoId: null, location: '거실 창가', acquiredAt: kstToday(-30),
    water: { override: null, snoozeUntil: null }, memo: '', idHistory: [], createdAt: now, updatedAt: now, archived: false, ...over,
  };
}
export const rec = (plantId, daysAgo, type = 'water', note = '') => ({ id: 'r-' + Math.random().toString(36).slice(2, 10), plantId, type, date: kstToday(-daysAgo), note, createdAt: new Date().toISOString() });

/** 앱을 한 번 연 뒤 IndexedDB에 직접 넣고 다시 연다(앱 코드에 테스트용 구멍을 만들지 않기 위함) */
export async function seed(page, { plants = [], records = [], settings = {} } = {}, url = APP) {
  // 안전장치: 테스트 중 실제 Pl@ntNet으로 나가는 요청은 모두 끊음(필요한 테스트는 자체 route로 가로챔)
  await page.route('https://my-api.plantnet.org/**', (r) => r.abort());
  await page.goto(url);
  await page.waitForSelector('.tabbar');
  await page.evaluate(async ({ plants, records, settings }) => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('plant-note'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    await new Promise((res, rej) => {
      const t = db.transaction(['plants', 'records', 'settings', 'photos'], 'readwrite');
      for (const s of ['plants', 'records', 'photos', 'settings']) t.objectStore(s).clear();
      for (const p of plants) t.objectStore('plants').put(p);
      for (const r of records) t.objectStore('records').put(r);
      for (const [key, value] of Object.entries(settings)) t.objectStore('settings').put({ key, value });
      t.oncomplete = res; t.onerror = () => rej(t.error);
    });
    db.close();
  }, { plants, records, settings });
  await page.goto(url);
  await page.waitForSelector('.tabbar');
}

export async function readStore(page, store) {
  return page.evaluate(async (store) => {
    const db = await new Promise((res) => { const r = indexedDB.open('plant-note'); r.onsuccess = () => res(r.result); });
    const all = await new Promise((res) => { const q = db.transaction([store]).objectStore(store).getAll(); q.onsuccess = () => res(q.result); });
    db.close();
    return all.map((x) => (x.main ? { ...x, main: [...new Uint8Array(x.main)].slice(0, 64), mainLen: x.main.byteLength, thumb: undefined } : x));
  }, store);
}

/** 사용자 조작(탭) 수를 세는 도우미 */
export function tapCounter(page) {
  const c = { n: 0, log: [] };
  c.tap = async (locator, label) => { await locator.click(); c.n += 1; c.log.push(label); };
  c.pick = async (locator, files, label) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), locator.click()]);
    await chooser.setFiles(files);
    c.n += 1; // 1-2 규칙: 버튼 탭 + 사진 고르기 = 1단계
    c.log.push(label);
  };
  return c;
}

/** 요소 전체가 스크롤 없이 첫 화면(하단 탭 위)에 들어와 있는지 — 위쪽 끝과 아래쪽 끝 모두(QA 중1) */
export async function expectInFirstScreen(page, locator) {
  expect(await page.evaluate(() => scrollY), '스크롤하지 않은 첫 화면').toBe(0);
  const box = await locator.boundingBox();
  const tab = await page.locator('.tabbar').boundingBox();
  expect(box, '요소가 보여야 함').not.toBeNull();
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height, '아래 끝이 하단 탭 위').toBeLessThanOrEqual(tab.y);
}

export function trackExternal(page, allowedPrefixes = ['http://127.0.0.1:4173/', 'http://127.0.0.1:5173/', 'data:', 'blob:']) {
  const ext = [];
  page.on('request', (r) => { if (!allowedPrefixes.some((p) => r.url().startsWith(p))) ext.push(r.url()); });
  return ext;
}

export function trackErrors(page) {
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  return errs;
}
