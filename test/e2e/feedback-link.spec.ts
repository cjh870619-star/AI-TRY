// 6차 U3 의견 보내기 e2e(개발팀 L): 설정 > 도움말 묶음의 링크는 누를 때만 이동(자동 외부 요청 0, 새 창, noopener, 쿼리 없음)
import { test, expect } from './fixtures.ts';
import { expectContrast, expectHit44, expectNoEmoji, shot, skipOnboarding, watchExternal } from './onboarding-helpers.ts';

test.use({ viewport: { width: 390, height: 844 } });

test('의견 보내기: 설정 화면을 열어도 외부 요청 0, 누르면 새 창으로 이슈 페이지', async ({ page, context }) => {
  const ext = watchExternal(page);
  await skipOnboarding(page);
  await page.getByTestId('tab-settings').click();
  const link = page.getByTestId('feedback-link');
  await link.scrollIntoViewIfNeeded();
  await expect(link).toBeVisible();
  await expect(link).toContainText('의견 보내기');
  await expect(link).toHaveAttribute('href', 'https://github.com/cjh870619-star/AI-TRY/issues/new');
  await expect(link).toHaveAttribute('target', '_blank');
  expect((await link.getAttribute('rel'))!.split(' ')).toContain('noopener');
  await expect(page.locator('#feedback-note')).toContainText('개인 정보는 적지 마세요');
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

  // 누를 때만 이동(새 창). 실제 외부 접속은 시험에서 가로채 응답
  await context.route('https://github.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>ok</p>' }));
  const [popup] = await Promise.all([context.waitForEvent('page'), link.click()]);
  await popup.waitForLoadState();
  expect(popup.url()).toBe('https://github.com/cjh870619-star/AI-TRY/issues/new');
  // 원래 창은 그대로 설정 화면
  await expect(page.getByTestId('settings-screen')).toBeVisible();
});
