// E0/G4 오프라인: 한 번 연 뒤 서비스워커 저장본만으로 오늘·내 식물·도감·관리법 화면이 열림
import { test, expect } from '@playwright/test';
import { APP, seed, plant, rec } from './helpers.js';

test('서비스워커 저장 후 오프라인에서 열림(하위 경로 /plant-note/)', async ({ page, context }) => {
  await seed(page, { plants: [plant({ id: 'p1', nickname: '몬디' })], records: [rec('p1', 10)] });
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 10000 }).catch(async () => { await page.reload(); });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const cached = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).length))).reduce((a, b) => a + b, 0));
  expect(cached).toBeGreaterThan(8);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: '오늘 돌볼 식물' })).toBeVisible();
  await expect(page.locator('.tcard', { hasText: '몬디' })).toBeVisible();
  // 글꼴도 저장본에서(오프라인에서도 같은 모양)
  expect(await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('700 20px Hahmlet', '식물'); })).toBe(true);
  await page.getByRole('button', { name: '내 식물' }).click();
  await expect(page.locator('.tile', { hasText: '몬디' })).toBeVisible();
  await page.locator('.tile', { hasText: '몬디' }).click();
  await expect(page.getByTestId('care-summary')).toBeVisible();
  await page.getByRole('button', { name: '도감' }).click();
  await expect(page.locator('.cat')).toHaveCount(30);
  await page.locator('.cat', { hasText: '호야' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '호야' })).toBeVisible();
  // 오프라인 상태에서 다른 주소로 바로 열기(새 탭)
  const p2 = await context.newPage();
  await p2.goto(APP + '#/catalog/monstera-deliciosa');
  await expect(p2.getByRole('heading', { level: 1, name: '몬스테라' })).toBeVisible();
  await context.setOffline(false);
});
