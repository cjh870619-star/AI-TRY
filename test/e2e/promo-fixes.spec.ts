// 12. 19. 홍보 전 수정: 앱 안 브라우저 안내(R1), 이 앱에 대해(R7)
import { test, expect } from './fixtures.ts';
import { ready, skipOnboarding } from './onboarding-helpers.ts';

test.use({ viewport: { width: 375, height: 812 } });

test.describe('카카오톡 안에서 열면', () => {
  test.use({ userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S921N Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 KAKAOTALK/10.4.5' });
  test('바깥 브라우저 안내가 뜨고, "그래도 여기서 보기"로 닫힌다', async ({ page }) => {
    await page.goto('./');
    const n = page.getByTestId('inapp-notice');
    await expect(n).toBeVisible();
    await expect(n).toContainText('카카오톡');
    await expect(page.getByTestId('inapp-open')).toHaveAttribute('href', /^kakaotalk:\/\/web\/openExternal\?url=/);
    await page.getByTestId('inapp-close').click();
    await expect(n).toHaveCount(0);
  });
});

test('일반 브라우저에서는 안내가 없다', async ({ page }) => {
  await page.goto('./');
  await skipOnboarding(page);
  await ready(page);
  await expect(page.getByTestId('inapp-notice')).toHaveCount(0);
});

test('설정 > 이 앱에 대해 화면을 열고 돌아온다', async ({ page }) => {
  await page.goto('./');
  await skipOnboarding(page);
  await ready(page);
  await page.getByTestId('tab-settings').click();
  await page.getByTestId('open-about').click();
  await expect(page.getByTestId('about-screen')).toBeVisible();
  await expect(page.getByTestId('about-source')).toHaveAttribute('href', 'https://github.com/cjh870619-star/WassupUkulele');
  await page.evaluate(() => history.back());
  await expect(page.getByTestId('open-about')).toBeVisible();
});

test('공연 일정에서 소식 보내기: 시간·장소를 넣으면 글에 들어가고 저장은 안 된다', async ({ page }) => {
  await page.goto('./');
  await skipOnboarding(page);
  await ready(page);
  await page.getByTestId('tab-library').click();
  await page.getByTestId('open-stages').click();
  await page.getByTestId('stage-new').click();
  await page.getByTestId('stage-name').fill('송년 발표회');
  const d = new Date(Date.now() + 10 * 86400000);
  const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  await page.getByTestId('stage-date').fill(ds);
  await page.getByTestId('stage-save').click();
  await page.getByTestId('stage-share').click();
  await page.getByTestId('stage-share-time').fill('오후 2시');
  await page.getByTestId('stage-share-place').fill('복지관 강당');
  await expect(page.getByTestId('stage-share-text')).toContainText('송년 발표회');
  await expect(page.getByTestId('stage-share-text')).toContainText('오후 2시 · 복지관 강당');
  const saved = await page.evaluate(() => JSON.stringify(localStorage) + document.cookie);
  expect(saved).not.toContain('복지관 강당');
});

test('알아두기 "악기점에 갈 때": 지도 검색 링크가 새 창으로 열린다', async ({ page }) => {
  await page.goto('./');
  await skipOnboarding(page);
  await ready(page);
  await page.getByTestId('tab-library').click();
  await page.getByTestId('open-tips').click();
  await page.getByTestId('tips-head-uke').click();
  await page.locator('[data-testid=tip-row][data-id=uke-shop]').click();
  const k = page.getByTestId('tip-link-kakao');
  await expect(k).toHaveAttribute('href', 'https://map.kakao.com/link/search/%EC%9A%B0%EC%BF%A8%EB%A0%90%EB%A0%88');
  await expect(k).toHaveAttribute('target', '_blank');
  await expect(page.getByTestId('tip-link-naver')).toHaveAttribute('href', /map\.naver\.com\/p\/search\//);
});
