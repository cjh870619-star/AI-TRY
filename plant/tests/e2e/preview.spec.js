// 단일 미리보기 파일(preview/index.html): file:// 로 열어 외부 요청 0개, 시연 모드 흐름 ①, 기기 안 저장 확인
import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { FIX, readStore, trackErrors } from './helpers.js';

const FILE = new URL('../../preview/index.html', import.meta.url);
const URL_ = pathToFileURL(FILE.pathname).href;
const PHOTO = FIX + 'plant-1600x1200.jpg';

test('미리보기 파일: 외부 참조 없음(정적 검사)', () => {
  const html = readFileSync(FILE, 'utf8');
  expect(html).toContain("connect-src 'none'");
  expect(html).toContain('window.__PN_PREVIEW__ = true');
  expect(html).not.toMatch(/<link[^>]+href="(?!data:)/);
  expect(html).not.toMatch(/<script[^>]+src=/);
  expect(html).not.toContain('rel="manifest"');
});

test('미리보기 파일: 요청은 파일 자신과 data:/blob: 뿐, 시연 흐름 ① 동작, 기록 저장', async ({ page }) => {
  const reqs = [];
  page.on('request', (r) => reqs.push(r.url()));
  const errs = trackErrors(page);
  await page.goto(URL_);
  await page.waitForSelector('.tabbar');
  await expect(page.locator('#demoFlag')).toBeVisible();

  // 흐름 ①: 탭 → 사진 → [이름 찾기] → [이걸로 등록]
  const [ch] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: '이름 찾기' }).last().click()]);
  await ch.setFiles([PHOTO]);
  await page.locator('.id-btn').click();
  await expect(page.getByRole('heading', { name: '이 식물일까요?' })).toBeVisible({ timeout: 10000 });
  await expect(page.locator('.cand').nth(0)).toContainText('스킨답서스');
  await page.locator('.cand').nth(0).getByRole('button', { name: '이걸로 등록' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '스킨답서스' })).toBeVisible();

  // 흐름 ②: [물 줬어요]
  await page.getByRole('button', { name: '물 줬어요' }).first().click();
  await expect(page.locator('#toast')).toBeVisible();

  // IndexedDB 저장 확인 + 새로 열어도 남아 있음
  expect((await readStore(page, 'plants')).length).toBe(1);
  expect((await readStore(page, 'records')).filter((r) => r.type === 'water').length).toBe(1);
  await page.goto(URL_ + '#/plants');
  await expect(page.getByText('스킨답서스').first()).toBeVisible();

  // 도감 30종
  await page.goto(URL_ + '#/catalog');
  await expect(page.locator('#app')).toContainText('몬스테라');

  // 서비스워커 등록 없음
  // (file:// 에서는 getRegistrations 자체가 막히므로 그 경우도 '등록 없음'으로 본다. sw.js 요청이 없는 것은 아래 요청 기록으로 확인)
  const regs = await page.evaluate(async () => { try { return (await navigator.serviceWorker.getRegistrations()).length; } catch { return 0; } });
  expect(regs).toBe(0);
  expect(reqs.some((u) => u.includes('sw.js'))).toBe(false);

  const external = reqs.filter((u) => !u.startsWith('data:') && !u.startsWith('blob:') && u.split('#')[0] !== URL_);
  expect(external, '외부 요청 0개').toEqual([]);
  console.log(`요청 기록 ${reqs.length}건(파일 자신·data:·blob: 만)`);
  expect(errs).toEqual([]);
});
