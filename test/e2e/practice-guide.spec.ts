// 대표 지적(12. 18.): 곡 화면 연습 순서 안내, 연습 중 카운트인 할 일·노래방식 지금 줄/다음 줄
import { test, expect } from './fixtures.ts';
import { ready, skipOnboarding } from './onboarding-helpers.ts';

test.use({ viewport: { width: 390, height: 844 } });

test('곡 화면 안내 → 닫으면 다시 안 뜸, 연습 화면에 할 일·지금 줄·다음 줄', async ({ page }) => {
  await skipOnboarding(page);
  await ready(page);
  await page.getByTestId('tab-library').click();
  await page.getByText('Hello, Ukulele').first().click();
  const howto = page.getByTestId('song-howto');
  await expect(howto).toContainText('이 곡으로 연습하는 순서');
  await expect(howto).toContainText('연습 시작');

  await page.getByTestId('practice-start').click();
  await expect(page.getByTestId('need-calib')).toContainText("'보정 없이 시작'");
  await page.getByTestId('skip-calib').click();
  await page.getByTestId('tune-option').getByRole('radio', { name: '건너뛰기' }).click();
  await page.getByTestId('practice-go').click();
  await expect(page.getByTestId('countin-hint')).toContainText('C 코드를 아래로 한 번');
  await expect(page.getByTestId('karaoke-now')).toContainText('Four little strings');
  await expect(page.getByTestId('karaoke-next')).toContainText('strum it down');
  // 카운트인이 끝나면 지금 칠 칸이 강조된다
  await expect(page.getByTestId('karaoke-now')).not.toHaveAttribute('data-on', '-1', { timeout: 8000 });
  await expect(page.getByTestId('run-hint')).toBeVisible();
  await page.getByTestId('practice-stop').click();

  await page.goto('./');
  await ready(page);
  await page.getByTestId('tab-library').click();
  await page.getByText('Hello, Ukulele').first().click();
  await page.getByTestId('song-howto-close').click();
  await expect(page.getByTestId('song-howto')).toHaveCount(0);
  await page.reload();
  await ready(page);
  await page.getByTestId('tab-library').click();
  await page.getByText('Hello, Ukulele').first().click();
  await expect(page.getByTestId('song-screen')).toBeVisible();
  await expect(page.getByTestId('song-howto')).toHaveCount(0);
});
