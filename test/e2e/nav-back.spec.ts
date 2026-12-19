// 12. 19. 대표 지적 반영: 어디서든 돌아가기(고정 머리말·휴대폰 뒤로 동작·라이브러리 스크롤 위치 기억)
import { test, expect } from './fixtures.ts';
import { ready, skipOnboarding } from './onboarding-helpers.ts';

test.use({ viewport: { width: 375, height: 812 } });

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await skipOnboarding(page);
  await ready(page);
  await page.getByTestId('tab-library').click();
});

test('하위 화면에서 내려도 돌아가기 단추가 화면 안에 보이고, 누르면 라이브러리', async ({ page }) => {
  await page.getByTestId('open-catalog').click();
  await expect(page.getByTestId('catalog-screen')).toBeVisible();
  await page.mouse.wheel(0, 2000);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
  const back = page.getByTestId('back');
  await expect(back).toBeInViewport();
  await back.click();
  await expect(page.getByTestId('library-screen')).toBeVisible();
});

test('휴대폰 뒤로 동작(브라우저 뒤로)으로 앞 화면에 돌아가고 앱을 떠나지 않는다', async ({ page }) => {
  await page.getByTestId('open-history').click();
  await expect(page.getByTestId('history-screen')).toBeVisible();
  await page.evaluate(() => history.back());
  await expect(page.getByTestId('library-screen')).toBeVisible();
  // 두 번째 하위 화면도 같은 방식
  await page.getByTestId('open-tips').click();
  await expect(page.getByTestId('tips-screen')).toBeVisible();
  await page.evaluate(() => history.back());
  await expect(page.getByTestId('library-screen')).toBeVisible();
});

test('라이브러리에서 곡을 열었다 돌아오면 보던 자리에서 이어서 본다', async ({ page }) => {
  const row = page.getByTestId('song-row').nth(8);
  await row.scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(200);
  const y = await page.evaluate(() => window.scrollY);
  expect(y).toBeGreaterThan(300);
  await row.locator('.row-main').click();
  await expect(page.getByTestId('song-screen')).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.evaluate(() => history.back());
  await expect(page.getByTestId('library-screen')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(y - 40);
});
