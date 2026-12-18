// 무료판 D8: 곡 받기 → 내 라이브러리 → 오프라인에서 열기, 받은 곡도 링크 보내기 가능
import { mkdirSync } from 'node:fs';
import { test, expect } from './fixtures.ts';
import { ready, skipOnboarding, watchExternal } from './onboarding-helpers.ts';

const CHROME_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const SHOTS = process.env.SHOTS_DIR;

test.use({ userAgent: CHROME_UA, viewport: { width: 412, height: 915 } });

test('곡 받기: 목록 → 받기 → 라이브러리에 들어감 → 오프라인에서 열림', async ({ page, context }) => {
  const ext = watchExternal(page);
  await skipOnboarding(page);
  await ready(page);
  await page.getByTestId('tab-library').click();
  await page.getByTestId('open-catalog').click();
  await expect(page.getByTestId('catalog-screen')).toBeVisible();
  await expect(page.getByTestId('catalog-row')).toHaveCount(7);
  const row = page.locator('[data-testid="catalog-row"][data-id="maggie"]');
  await expect(row).toContainText('매기의 추억');
  await expect(row).toHaveAttribute('data-received', 'no');
  if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: `${SHOTS}/catalog-list.png` }); }

  await row.getByTestId('catalog-get').click();
  await expect(row).toHaveAttribute('data-received', 'yes');
  await expect(row.getByTestId('catalog-open')).toBeVisible();

  // 라이브러리 '가져온 곡'에 같은 곡
  await page.getByTestId('back').click();
  const lib = page.getByTestId('list-imported');
  await expect(lib).toContainText('When You and I Were Young, Maggie');
  await expect(lib).toContainText('곡 받기에서 받음');

  // 오프라인: 저장된 곡이 그대로 열린다
  await context.setOffline(true);
  await lib.getByText('When You and I Were Young, Maggie').click();
  await expect(page.getByTestId('song-screen')).toBeVisible();
  await expect(page.getByTestId('song-title')).toHaveText('When You and I Were Young, Maggie');
  await expect(page.getByTestId('song-screen')).toContainText('wandered');
  // 권리 확인곡이라 강사 링크 보내기 단추가 있다
  await expect(page.getByTestId('song-link')).toBeVisible();
  await context.setOffline(false);
  expect(ext).toEqual([]);
});

test.describe('서비스 워커 없이', () => {
test.use({ serviceWorkers: 'block' });
test('곡 받기: 검색, 받는 데 실패하면 안내', async ({ page }) => {
  await skipOnboarding(page);
  await ready(page);
  await page.getByTestId('tab-library').click();
  await page.getByTestId('open-catalog').click();
  await page.getByTestId('catalog-search').fill('로렐라이');
  await expect(page.getByTestId('catalog-row')).toHaveCount(1);
  await page.getByTestId('catalog-search').fill('없는노래');
  await expect(page.getByTestId('catalog-none')).toBeVisible();
  await page.getByTestId('catalog-search').fill('');
  // 곡 파일 요청을 막아 받기 실패를 만든다
  await page.route(/\/assets\/aura-lea-.*\.js$/, (r) => r.abort());
  const row = page.locator('[data-testid="catalog-row"][data-id="aura-lea"]');
  await row.getByTestId('catalog-get').click();
  await expect(page.getByTestId('catalog-fail')).toContainText('받지 못했습니다');
  await expect(row).toHaveAttribute('data-received', 'no');
});
});

test('곡 받기: 서비스 워커가 미리 받아 둔 곡 파일로 오프라인에서도 받기·열기', async ({ page, context }) => {
  await skipOnboarding(page);
  await ready(page);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await ready(page);

  await context.setOffline(true);
  await page.reload();
  await ready(page);
  await page.getByTestId('tab-library').click();
  await page.getByTestId('open-catalog').click();
  const row = page.locator('[data-testid="catalog-row"][data-id="die-lore-ley"]');
  await row.getByTestId('catalog-get').click();
  await expect(row).toHaveAttribute('data-received', 'yes');
  await row.getByTestId('catalog-open').click();
  await expect(page.getByTestId('song-title')).toHaveText('Die Lore-Ley');
  // 받기 화면에서 연 곡의 뒤로 = 곡 받기
  await page.getByTestId('back').click();
  await expect(page.getByTestId('catalog-screen')).toBeVisible();
  await context.setOffline(false);
});
