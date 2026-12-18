// 대표 요청(12. 18.): 첫 화면 인트로, 연습 시작 전 3초 준비, 다음 줄 위치
import { test, expect } from './fixtures.ts';
import { ready, skipOnboarding } from './onboarding-helpers.ts';
import { INTRO_TEST_KEY } from '../../src/ui/intro/intro-policy.ts';

test.use({ viewport: { width: 390, height: 844 } });

test('인트로: 새로 열면 보이고 저절로 사라짐, 같은 세션 새로 고침에는 안 보임, 누르면 바로 닫힘', async ({ page }) => {
  await page.addInitScript((k) => localStorage.setItem(k, '1'), INTRO_TEST_KEY);
  await page.goto('./');
  const intro = page.getByTestId('intro');
  await expect(intro).toBeVisible();
  await expect(intro).toContainText('Wassup Ukulele');
  await expect(intro).toHaveCount(0, { timeout: 4000 });
  await page.reload();
  await ready(page);
  await page.waitForTimeout(300);
  await expect(intro).toHaveCount(0);
  // 새 세션(새 탭): 누르면 바로 닫힘
  const p2 = await page.context().newPage();
  await p2.addInitScript((k) => localStorage.setItem(k, '1'), INTRO_TEST_KEY);
  await p2.goto('./');
  await expect(p2.getByTestId('intro')).toBeVisible();
  await p2.getByTestId('intro').click();
  await expect(p2.getByTestId('intro')).toHaveCount(0, { timeout: 1500 });
  // 곡 링크(#import=)로 열면 인트로 없이 바로
  const p3 = await page.context().newPage();
  await p3.addInitScript((k) => localStorage.setItem(k, '1'), INTRO_TEST_KEY);
  await p3.goto('./#import=x');
  await p3.waitForTimeout(300);
  await expect(p3.getByTestId('intro')).toHaveCount(0);
});

test('연습 시작 전 3초 준비: 숫자·첫 코드·안내, 취소하면 준비 화면으로, 바로 시작 가능', async ({ page }) => {
  await skipOnboarding(page);
  await ready(page);
  await page.getByTestId('tab-library').click();
  await page.getByText('Hello, Ukulele').first().click();
  await page.getByTestId('practice-start').click();
  await page.getByTestId('skip-calib').click();
  await page.getByTestId('tune-option').getByRole('radio', { name: '건너뛰기' }).click();
  await page.getByTestId('practice-go').click();
  const prep = page.getByTestId('practice-prep');
  await expect(prep).toBeVisible();
  await expect(page.getByTestId('prep-count')).toHaveText('3');
  await expect(page.getByTestId('prep-hint')).toContainText('C 코드를 미리 잡으세요');
  await expect(prep.getByTestId('karaoke-now')).toContainText('Four little strings');
  await expect(page.getByTestId('prep-count')).toHaveText('2', { timeout: 2000 });
  await page.getByTestId('prep-cancel').click();
  await expect(page.getByTestId('practice-setup')).toBeVisible();

  // 기다리면 저절로 시작(약 3초)
  await page.getByTestId('practice-go').click();
  await expect(page.getByTestId('practice-run')).toBeVisible({ timeout: 8000 });
  // 다음 줄은 박 표시 바로 아래(코드 그림보다 위)
  const k = await page.getByTestId('karaoke').boundingBox();
  const n = await page.getByTestId('p-next').boundingBox();
  expect(k!.y).toBeLessThan(n!.y);
  expect(k!.y + k!.height).toBeLessThan(844);
  await page.getByTestId('practice-stop').click();
  await expect(page.getByTestId('practice-result')).toBeVisible();

  // 다시 연습도 준비를 거치고, '바로 시작'이면 곧바로
  await page.getByTestId('again').click();
  await expect(page.getByTestId('practice-prep')).toBeVisible();
  await page.getByTestId('prep-skip').click();
  await expect(page.getByTestId('practice-run')).toBeVisible({ timeout: 5000 });
});

test('다음 줄이 한 마디 안으로 오면 곧 다음 줄 표시', async ({ page }) => {
  await skipOnboarding(page);
  await ready(page);
  await page.getByTestId('tab-library').click();
  await page.getByText('Hello, Ukulele').first().click();
  await page.getByTestId('practice-start').click();
  await page.getByTestId('skip-calib').click();
  await page.getByTestId('tune-option').getByRole('radio', { name: '건너뛰기' }).click();
  await page.getByTestId('practice-go').click();
  await page.getByTestId('prep-skip').click();
  await expect(page.getByTestId('karaoke')).toHaveAttribute('data-soon', '1', { timeout: 15000 });
  await expect(page.getByTestId('karaoke-next')).toContainText('곧 다음 줄');
});
