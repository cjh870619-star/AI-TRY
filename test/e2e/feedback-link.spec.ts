// 의견 보내기 e2e: D10부터 전용 메일(mailto, 제목만). 설정 화면을 열어도 외부 요청 0
import { test, expect } from './fixtures.ts';
import { expectContrast, expectHit44, expectNoEmoji, shot, skipOnboarding, watchExternal } from './onboarding-helpers.ts';

test.use({ viewport: { width: 390, height: 844 } });

test('의견 보내기: 설정 화면을 열어도 외부 요청 0, 메일 링크(제목만)·메일 주소 글자', async ({ page }) => {
  const ext = watchExternal(page);
  await skipOnboarding(page);
  await page.getByTestId('tab-settings').click();
  const link = page.getByTestId('feedback-link');
  await link.scrollIntoViewIfNeeded();
  await expect(link).toBeVisible();
  await expect(link).toContainText('의견 보내기');
  const href = (await link.getAttribute('href'))!;
  expect(href.startsWith('mailto:')).toBe(true);
  expect(href).toContain('subject=');
  expect(href).not.toContain('body=');
  expect(await link.getAttribute('target')).toBeNull();
  await expect(page.locator('#feedback-note')).toContainText('메일 앱이 열립니다');
  await expect(page.getByTestId('help-group')).not.toContainText('GitHub');
  await expect(page.getByTestId('feedback-mail')).toBeVisible();
  await expect(page.getByTestId('ob-replay')).toBeVisible();
  // 미리 불러오기 없음
  await expect(page.locator('link[rel=prefetch], link[rel=preconnect], link[rel=dns-prefetch]')).toHaveCount(0);
  await expectHit44(page, '[data-testid=help-group]');
  await expectContrast(page, '[data-testid=help-group]');
  await expectNoEmoji(page, '[data-testid=help-group]');
  await page.getByTestId('help-group').scrollIntoViewIfNeeded();
  await shot(page, 'fb1_settings_help');
  await page.waitForTimeout(500);
  expect(ext, '누르기 전 외부 요청').toEqual([]);

});
