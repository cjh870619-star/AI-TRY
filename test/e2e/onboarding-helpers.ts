// 6차 첫 실행 안내(개발팀 L) e2e 공용 도우미: 저장소(IndexedDB 'uke' > settings)에 값 넣기·읽기, 캡처, 44pt·대비 점검
import { type Page } from '@playwright/test';
import { expect } from './fixtures.ts';

export const ready = (page: Page) => expect(page.locator('.app')).toHaveAttribute('data-ready', '1');
export const settled = (page: Page) => expect(page.locator('.app')).toHaveAttribute('data-pending', '0');

/** 앱이 쓰는 저장소의 settings 키 하나 읽기(앱을 한 번 연 뒤에만) */
export async function readSetting(page: Page, key: string): Promise<unknown> {
  return page.evaluate((k) => new Promise((resolve, reject) => {
    const req = indexedDB.open('uke');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const g = db.transaction('settings', 'readonly').objectStore('settings').get(k);
      g.onsuccess = () => { db.close(); resolve((g.result as { value?: unknown } | undefined)?.value); };
      g.onerror = () => { db.close(); reject(g.error); };
    };
  }), key);
}

/** settings 키 하나 쓰기(앱을 한 번 연 뒤에만, 다시 열어야 앱이 읽음) */
export async function writeSetting(page: Page, key: string, value: unknown): Promise<void> {
  await page.evaluate(([k, v]) => new Promise<void>((resolve, reject) => {
    const req = indexedDB.open('uke');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('settings', 'readwrite');
      tx.objectStore('settings').put({ key: k, value: v });
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  }), [key, value] as const);
}

/**
 * 기존 e2e용: 첫 실행 안내를 이미 마친 상태로 시작한다(시험 의도 유지).
 * 앱을 한 번 열어 저장소를 만든 뒤 onboarding = done 을 넣고 다시 연다. url은 다시 열 주소(기본 './').
 */
export async function skipOnboarding(page: Page, url = './'): Promise<void> {
  await page.goto('./');
  await ready(page);
  await writeSetting(page, 'onboarding', { v: 1, state: 'done', at: Date.now() });
  // D9: 이용 통계 선택 화면은 analytics.spec.ts에서 따로 시험. 기존 시험은 이미 고른 상태(보내지 않기)로 시작
  await writeSetting(page, 'analytics', { v: 1, choice: 'off' });
  await page.goto(url);
}

export function watchExternal(page: Page) {
  const ext: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith('http://127.0.0.1:4173/')) ext.push(r.url()); });
  return ext;
}

const SHOTS = process.env.SHOTS_DIR;
/** SHOTS_DIR이 있으면 라이트·다크 2장(390px, 첫 화면 크기 그대로 = 첫 화면에 보이는 것 증명) */
export async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${SHOTS}/${name}_${scheme}.png` });
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

/** scope 안 보이는 단추·링크가 모두 44pt 이상 */
export async function expectHit44(page: Page, scope: string) {
  const small = await page.evaluate((sel) => [...document.querySelectorAll<HTMLElement>(`${sel} button, ${sel} a`)]
    .filter((e) => e.offsetParent !== null)
    .map((e) => ({ t: (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 20), h: e.getBoundingClientRect().height, w: e.getBoundingClientRect().width }))
    .filter((r) => r.h < 44 || r.w < 44), scope);
  expect(small, `${scope} 44pt 미만 조작 요소`).toEqual([]);
}

/** scope 안 글자 요소의 글자/바탕 대비가 모두 4.5 이상(바탕은 투명이 아닌 가장 가까운 조상) */
export async function expectContrast(page: Page, scope: string) {
  const low = await page.evaluate((sel) => {
    const parse = (c: string) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1]!.split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0]!, g: p[1]!, b: p[2]!, a: p[3] ?? 1 }; };
    const lum = (c: { r: number; g: number; b: number }) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
    const bgOf = (el: Element | null): { r: number; g: number; b: number } => {
      while (el) { const c = parse(getComputedStyle(el).backgroundColor); if (c && c.a > 0.5) return c; el = el.parentElement; }
      return parse(getComputedStyle(document.body).backgroundColor) ?? { r: 255, g: 255, b: 255 };
    };
    const out: { t: string; ratio: number }[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(`${sel} *`)) {
      if (el.offsetParent === null) continue;
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
      if (!own) continue;
      const fg = parse(getComputedStyle(el).color)!;
      const bg = bgOf(el);
      const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
      const ratio = (a! + 0.05) / (b! + 0.05);
      if (ratio < 4.5) out.push({ t: el.textContent!.trim().slice(0, 20), ratio: Math.round(ratio * 100) / 100 });
    }
    return out;
  }, scope);
  expect(low, `${scope} 대비 4.5 미만`).toEqual([]);
}

/** 화면 글자에 이모지가 없다 */
export async function expectNoEmoji(page: Page, scope: string) {
  const t = await page.locator(scope).first().innerText();
  expect(t).not.toMatch(/\p{Extended_Pictographic}/u);
}
