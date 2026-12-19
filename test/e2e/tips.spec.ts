// 12. 19. 알아두기: 라이브러리 바로가기 → 목록 → 패턴 글(따라 치기 재생·칸 강조) → 다음 글, 곡 화면 '치는 법' → 그 곡 패턴 글 → 뒤로 = 곡
import { test, expect } from './fixtures.ts';
import { ready, skipOnboarding } from './onboarding-helpers.ts';

test.use({ viewport: { width: 390, height: 844 } });

test('알아두기: 목록 → 기본 리듬 글 → 들어 보기(지금 칸 강조) → 멈춤 → 다음 글', async ({ page }) => {
  await skipOnboarding(page);
  await ready(page);
  await page.getByTestId('tab-library').click();
  await page.getByTestId('open-tips').click();
  // 처음에는 두 묶음 모두 접힘 → 머리 카드를 누르면 펼침, 다시 누르면 접힘
  await expect(page.getByTestId('tip-row')).toHaveCount(0);
  await page.getByTestId('tips-head-uke').click();
  await expect(page.getByTestId('tips-uke').getByTestId('tip-row')).toHaveCount(6);
  await page.getByTestId('tips-head-uke').click();
  await expect(page.getByTestId('tips-uke')).toHaveCount(0);
  await page.getByTestId('tips-head-strum').click();
  await expect(page.getByTestId('tips-head-strum')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('tips-strum').getByTestId('tip-row')).toHaveCount(8);
  await page.locator('[data-testid=tip-row][data-id=pattern-basic44]').click();
  await expect(page.getByTestId('tip-screen')).toHaveAttribute('data-id', 'pattern-basic44');
  const demo = page.getByTestId('pattern-demo');
  await expect(demo.locator('li')).toHaveCount(8);
  await page.getByTestId('pattern-play').click();
  await expect(demo).toHaveAttribute('data-status', 'playing');
  await expect(demo.locator('li[data-now="1"]')).toHaveCount(1, { timeout: 8000 });
  await page.getByTestId('pattern-slower').click();
  await expect(page.getByTestId('pattern-bpm')).toHaveText('55');
  await page.getByTestId('pattern-play').click();
  await expect(demo).not.toHaveAttribute('data-status', 'playing');
  await page.getByTestId('tip-next').click();
  await expect(page.getByTestId('tip-screen')).toHaveAttribute('data-id', 'pattern-waltz34');
  await page.getByTestId('tip-back').click();
  await expect(page.getByTestId('tips-screen')).toBeVisible();
  await expect(page.getByTestId('tips-strum').getByTestId('tip-row')).toHaveCount(8);
});

test('곡 화면 치는 법 → 그 곡 패턴 글, 뒤로 = 곡 화면', async ({ page }) => {
  await skipOnboarding(page);
  await ready(page);
  await page.getByTestId('tab-library').click();
  await page.getByTestId('search').fill('아리랑');
  await page.getByText('아리랑').first().click();
  await page.getByTestId('strum-help').click();
  await expect(page.getByTestId('tip-screen')).toHaveAttribute('data-id', 'pattern-waltz34');
  await page.getByTestId('tip-back').click();
  await expect(page.getByTestId('strum-help')).toBeVisible();
});
