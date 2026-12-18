// D9 이용 통계(첫 실행 선택 화면·설정 줄)·D11 개인정보·이용 안내. 실제 전송 대신 window.__ukeE2E.beacons에 모은다
import { test, expect } from './fixtures.ts';
import { readSetting, ready } from './onboarding-helpers.ts';
import type { Page } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 } });

import { CONSENT_TEST_KEY } from '../../src/ui/AnalyticsConsent.tsx';
const hook = (page: Page) => page.addInitScript((k) => { localStorage.setItem(k, '1'); (window as unknown as { __ukeE2E: unknown }).__ukeE2E = { beacons: [] }; }, CONSENT_TEST_KEY);
const beacons = (page: Page) => page.evaluate(() => ((window as unknown as { __ukeE2E: { beacons: string[] } }).__ukeE2E.beacons).map((u) => new URL(u).searchParams.get('p')));

test('처음 안내를 건너뛰면 선택 화면(미리 고른 쪽 없음) → 보내지 않기면 0건, 다시 안 뜸, 설정에 상태', async ({ page }) => {
  await hook(page);
  await page.goto('./');
  await ready(page);
  await page.getByTestId('ob-skip').click();
  const dlg = page.getByTestId('consent-dialog');
  await expect(dlg).toBeVisible();
  await expect(dlg).toContainText('이용 통계를 보내 주시겠어요?');
  await expect(dlg).toContainText('만 14세 미만');
  await expect(page.getByTestId('consent-on')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('consent-off')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('consent-on')).not.toBeFocused();
  await page.getByTestId('consent-off').click();
  await expect(dlg).toHaveCount(0);
  await expect.poll(async () => ((await readSetting(page, 'analytics')) as { choice?: string } | undefined)?.choice).toBe('off');
  await page.reload();
  await ready(page);
  await page.waitForTimeout(300);
  await expect(dlg).toHaveCount(0);
  await page.getByTestId('tab-settings').click();
  await expect(page.getByTestId('analytics-state')).toHaveText('지금: 보내지 않음');
  expect(await beacons(page)).toEqual([]);
});

test('나중에 고르기로 닫으면 다음 실행에 다시 뜸, 고르기 전에는 0건', async ({ page }) => {
  await hook(page);
  await page.goto('./');
  await ready(page);
  await page.getByTestId('ob-skip').click();
  await page.getByTestId('consent-later').click();
  await expect(page.getByTestId('consent-dialog')).toHaveCount(0);
  await page.getByTestId('tab-tuner').click();
  await page.reload();
  await ready(page);
  await expect(page.getByTestId('consent-dialog')).toBeVisible();
  expect(await beacons(page)).toEqual([]);
});

test('보내기 → E1·E2 각 1건, 설정에서 보내지 않기로 바꾸면 그 뒤 0건', async ({ page }) => {
  await hook(page);
  await page.goto('./?utm_source=qr&utm_campaign=bokji-a01&name=x');
  await ready(page);
  await expect(page).toHaveURL(/\/$/); // 주소창 쿼리 지움
  await page.getByTestId('ob-skip').click();
  await page.getByTestId('consent-on').click();
  const ps = await beacons(page);
  expect(ps.filter((p) => p === 'first-run')).toHaveLength(1);
  expect(ps.filter((p) => p === '/open-day-web')).toHaveLength(1);
  const all = await page.evaluate(() => (window as unknown as { __ukeE2E: { beacons: string[] } }).__ukeE2E.beacons.join(' '));
  expect(all).toContain(encodeURIComponent('?utm_source=qr&utm_campaign=bokji-a01'));
  expect(all).not.toContain('name');
  // 곡 열기 → song-open-곡ID
  await page.getByTestId('tab-library').click();
  await page.getByText('Hello, Ukulele').first().click();
  await expect.poll(() => beacons(page)).toContain('song-open-original-hello-ukulele');
  await page.locator('.appbar .btn.ghost').first().click();
  await page.getByTestId('tab-settings').click();
  await expect(page.getByTestId('analytics-state')).toHaveText('지금: 보내는 중');
  await page.getByTestId('analytics-off').click();
  await expect(page.getByTestId('analytics-state')).toHaveText('지금: 보내지 않음');
  const n = (await beacons(page)).length;
  await page.getByTestId('tab-library').click();
  await page.getByText('Hello, Ukulele').first().click();
  await page.waitForTimeout(300);
  expect((await beacons(page)).length).toBe(n);
});

test('개인정보·이용 안내: 설정 단추·선택 화면 자세히 보기·웹 주소 privacy.html이 같은 제목', async ({ page }) => {
  await hook(page);
  await page.goto('./');
  await ready(page);
  await page.getByTestId('ob-skip').click();
  await page.getByTestId('consent-more').click();
  await expect(page.getByTestId('privacy-title')).toHaveText('Wassup Ukulele 개인정보·이용 안내');
  await page.getByTestId('privacy-screen').getByRole('button', { name: '돌아가기' }).click();
  await expect(page.getByTestId('consent-dialog')).toBeVisible();
  await page.getByTestId('consent-off').click();
  await page.getByTestId('tab-settings').click();
  await page.getByTestId('open-privacy').click();
  await expect(page.getByTestId('privacy-title')).toHaveText('Wassup Ukulele 개인정보·이용 안내');
  const appText = (await page.getByTestId('privacy-text').innerText()).replace(/\s+/g, ' ');
  await page.goto('./privacy.html');
  await expect(page.locator('h1')).toHaveText('Wassup Ukulele 개인정보·이용 안내');
  const webText = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
  // 앱 화면 끝의 '웹에서도 같은 글' 한 줄을 빼면 같은 글
  expect(appText.startsWith(webText.trim())).toBe(true);
});
