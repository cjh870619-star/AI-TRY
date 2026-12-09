// 7차 D2-0(개발팀 N): 화면 스타일·밝기 — 설정에서 바꾸면 즉시 반영, 새로 열어도 유지(첫 그리기 전 적용), 고른 스타일 글꼴만, 외부 요청 0
import { test, expect } from './fixtures.ts';
import type { Page } from '@playwright/test';

const ready = (page: Page) => page.waitForSelector('.app[data-ready="1"]');
const rootAttr = (page: Page) => page.evaluate(() => [document.documentElement.dataset.style, document.documentElement.dataset.scheme]);
const bodyBg = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

async function skipGuide(page: Page) {
  await page.goto('./'); await ready(page);
  await page.evaluate(() => new Promise<void>((res) => {
    const r = indexedDB.open('uke');
    r.onsuccess = () => { const db = r.result; const tx = db.transaction('settings', 'readwrite'); tx.objectStore('settings').put({ key: 'onboarding', value: { v: 1, state: 'done', at: Date.now() } }); tx.oncomplete = () => { db.close(); res(); }; };
  }));
  await page.goto('./'); await ready(page);
}

test.use({ colorScheme: 'light', viewport: { width: 390, height: 844 } });

test('기본 C·시스템 → 설정에서 A·다크로 바꾸면 즉시 반영, 새로 열어도 첫 그리기 전부터 유지, 외부 요청 0, 고른 스타일 글꼴만', async ({ page, baseURL }) => {
  const external: string[] = [];
  const fonts: string[] = [];
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(baseURL!) && !u.startsWith('data:') && !u.startsWith('blob:')) external.push(u);
    if (/\.woff2$/.test(u)) fonts.push(u.split('/').pop()!);
  });
  // 첫 그리기 전 속성 기록(앱 번들 실행 전 theme-boot.js가 적용한 값)
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      (window as unknown as { __boot: string }).__boot = `${document.documentElement.dataset.style}/${document.documentElement.dataset.scheme}`;
    }, { once: true });
  });
  await skipGuide(page);
  await expect.poll(() => rootAttr(page)).toEqual(['C', 'system']);
  await expect.poll(() => bodyBg(page)).toBe('rgb(242, 242, 248)'); // C 라이트 바탕 #F2F2F8

  // 코드 탭(코드 이름 글꼴 사용) → C 글꼴만 받음
  await page.getByTestId('tab-chords').click();
  await page.evaluate(() => document.fonts.ready);
  expect(fonts.some((f) => f.startsWith('C-'))).toBe(true);
  expect(fonts.filter((f) => /^[AB]-/.test(f))).toEqual([]);

  // 설정 → 화면 스타일 A: 새로 고침 없이 즉시
  await page.getByTestId('tab-settings').click();
  await expect(page.getByTestId('set-style-C')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('set-style-A').click();
  await expect(page.getByTestId('set-style-A')).toHaveAttribute('aria-checked', 'true');
  await expect.poll(() => rootAttr(page)).toEqual(['A', 'system']);
  await expect.poll(() => bodyBg(page)).toBe('rgb(255, 255, 255)'); // A 라이트 #FFFFFF

  // 밝기 다크
  await page.getByTestId('set-scheme').getByRole('radio', { name: '다크' }).click();
  await expect.poll(() => rootAttr(page)).toEqual(['A', 'dark']);
  await expect.poll(() => bodyBg(page)).toBe('rgb(19, 19, 22)'); // A 다크 #131316 (시스템은 라이트)

  // 저장이 끝난 뒤 새로 열기 → 유지, 첫 그리기 전부터 A/dark
  await expect.poll(() => page.evaluate(() => document.querySelector('.app')?.getAttribute('data-pending'))).toBe('0');
  await page.reload(); await ready(page);
  expect(await page.evaluate(() => (window as unknown as { __boot: string }).__boot)).toBe('A/dark');
  await expect.poll(() => rootAttr(page)).toEqual(['A', 'dark']);
  await expect.poll(() => bodyBg(page)).toBe('rgb(19, 19, 22)');
  await page.getByTestId('tab-settings').click();
  await expect(page.getByTestId('set-style-A')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('set-scheme').getByRole('radio', { name: '다크' })).toHaveAttribute('aria-checked', 'true');
  await page.evaluate(() => document.fonts.ready);
  expect(fonts.some((f) => f.startsWith('A-'))).toBe(true); // A를 고른 뒤에야 A 글꼴
  expect(fonts.filter((f) => f.startsWith('B-'))).toEqual([]);

  expect(external).toEqual([]);
});

test('스타일 카드 화살표 키: 선택이 옮겨지고 즉시 적용, 밝기 세그먼트도 화살표 키', async ({ page }) => {
  await skipGuide(page);
  await page.getByTestId('tab-settings').click();
  const c = page.getByTestId('set-style-C');
  await c.focus();
  await page.keyboard.press('ArrowRight'); // C → A(끝에서 돌아감)
  await expect(page.getByTestId('set-style-A')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('set-style-A')).toBeFocused();
  await expect.poll(() => rootAttr(page)).toEqual(['A', 'system']);
  await page.keyboard.press('ArrowDown'); // A → B
  await expect(page.getByTestId('set-style-B')).toHaveAttribute('aria-checked', 'true');
  await expect.poll(async () => (await rootAttr(page))[0]).toBe('B');
  await page.keyboard.press('ArrowLeft'); // B → A
  await expect.poll(async () => (await rootAttr(page))[0]).toBe('A');

  await page.getByTestId('set-scheme').getByRole('radio', { name: '시스템 따름' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('set-scheme').getByRole('radio', { name: '라이트' })).toHaveAttribute('aria-checked', 'true');
  await expect.poll(() => rootAttr(page)).toEqual(['A', 'light']);
});

test('저장 데이터 모두 지우기 → 기본 C·시스템으로 돌아감', async ({ page }) => {
  await skipGuide(page);
  await page.getByTestId('tab-settings').click();
  await page.getByTestId('set-style-B').click();
  await expect.poll(async () => (await rootAttr(page))[0]).toBe('B');
  await page.getByTestId('clear-all').click();
  await page.getByTestId('confirm-clear').click();
  await expect(page.getByTestId('cleared')).toBeVisible();
  await expect.poll(() => rootAttr(page)).toEqual(['C', 'system']);
  await expect(page.getByTestId('set-style-C')).toHaveAttribute('aria-checked', 'true');
});

test('오프라인에서 아직 받지 않은 스타일로 바꿔도 화면은 그대로 동작(글꼴은 시스템 글꼴로 대체), C 글꼴은 미리 캐시됨', async ({ page, context }) => {
  await skipGuide(page);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload(); await ready(page);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const cached = await page.evaluate(async () => {
    const out: string[] = [];
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) if (r.url.endsWith('.woff2')) out.push(r.url.split('/').pop()!);
    return out;
  });
  expect(cached.some((f) => f.startsWith('C-'))).toBe(true);
  expect(cached.filter((f) => /^[AB]-/.test(f))).toEqual([]);

  await context.setOffline(true);
  await page.reload(); await ready(page);
  await page.getByTestId('tab-settings').click();
  await page.getByTestId('set-style-B').click();
  await expect.poll(async () => (await rootAttr(page))[0]).toBe('B');
  await page.getByTestId('tab-chords').click();
  await expect(page.getByTestId('chords-screen')).toBeVisible();
  const fam = await page.evaluate(() => getComputedStyle(document.querySelector('.cn')!).fontFamily);
  expect(fam).toContain('UkeFrauncesB'); // 지정은 B 글꼴, 받지 못하면 뒤의 시스템 글꼴로 그림(font-display: swap)
  await context.setOffline(false);
});

// 7차 재작업(46, 검토 지적 8): 저장소(IndexedDB)를 못 열어 메모리 저장소로 시작해도, 사용자가 고른 스타일 사본(localStorage)을 C로 덮지 않음
test('IndexedDB를 못 열 때: 고른 스타일·밝기 사본을 유지(C로 덮어쓰지 않음), 다음 실행에도 그대로', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('uke.theme.v1')) localStorage.setItem('uke.theme.v1', JSON.stringify({ style: 'A', scheme: 'dark' }));
    Object.defineProperty(window, 'indexedDB', { configurable: true, get() { return undefined; } });
  });
  await page.goto('./'); await ready(page);
  await expect.poll(() => page.evaluate(() => document.querySelector('.app')?.getAttribute('data-ready'))).toBe('1');
  await page.waitForTimeout(300);
  expect(await rootAttr(page)).toEqual(['A', 'dark']);
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem('uke.theme.v1')))!)).toEqual({ style: 'A', scheme: 'dark' });
  await page.reload(); await ready(page); await page.waitForTimeout(300);
  expect(await rootAttr(page)).toEqual(['A', 'dark']);
});
