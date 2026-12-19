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

test('공연 일정: 시간·장소를 넣으면 달력 칸 카드에 보이고, 초대장 그림·글·달력 파일을 만든다', async ({ page }) => {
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
  await page.getByTestId('stage-time').fill('14:00');
  await page.getByTestId('stage-place').fill('복지관 강당');
  await page.getByTestId('stage-pick').nth(0).click();
  await page.getByTestId('stage-save').click();
  await expect(page.getByTestId('stage-item').getByTestId('cal-tile')).toContainText(`${d.getMonth() + 1}월`);
  await expect(page.getByTestId('stage-meta')).toHaveText('오후 2시 · 복지관 강당');
  await page.getByTestId('stage-share').click();
  await expect(page.getByTestId('invite-img')).toBeVisible();
  const w = await page.getByTestId('invite-img').evaluate((el) => (el as HTMLImageElement).naturalWidth);
  expect(w).toBe(1080);
  expect(await page.getByTestId('stage-share-text').textContent()).toContain('📍 복지관 강당');
  const dl = page.waitForEvent('download');
  await page.getByTestId('stage-calendar').click();
  const f = await dl;
  expect(f.suggestedFilename()).toBe('ukulele-concert.ics');
  // 라이브러리 맨 위 카드에도 달력 칸
  await page.keyboard.press('Escape');
  await page.getByTestId('back').click();
  await expect(page.getByTestId('stage-card').getByTestId('cal-tile')).toBeVisible();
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

test('R11 받은 링크 붙여 넣기: 수업 묶음 링크를 붙여 넣으면 같은 묶음이 열리고, 엉뚱한 글이면 안내', async ({ page, browser }) => {
  await page.goto('./');
  await skipOnboarding(page);
  await ready(page);
  await page.getByTestId('tab-library').click();
  await page.getByTestId('open-lessons').click();
  await page.getByTestId('lesson-new').click();
  await page.getByTestId('lesson-name').fill('목요반');
  await page.getByTestId('lesson-pick').first().click();
  await page.getByTestId('lesson-save').click();
  await page.evaluate(() => {
    const w = window as unknown as { __links: string[] };
    w.__links = [];
    Object.defineProperty(navigator, 'share', { configurable: true, value: async (d: { url: string }) => { w.__links.push(d.url); } });
  });
  await page.getByTestId('lesson-send').click();
  const link = await page.evaluate(() => (window as unknown as { __links: string[] }).__links[0]!);
  // 다른 저장소(홈 화면 앱 가정)에서 붙여 넣기
  const ctx2 = await browser.newContext({ baseURL: link.split('#')[0], viewport: { width: 375, height: 812 } });
  const p2 = await ctx2.newPage();
  await p2.goto('./');
  await skipOnboarding(p2);
  await ready(p2);
  await p2.getByTestId('tab-library').click();
  await p2.getByTestId('open-lessons').click();
  await p2.getByTestId('link-paste-input').fill('안녕하세요');
  await p2.getByTestId('link-paste-open').click();
  await expect(p2.getByTestId('link-paste-bad')).toBeVisible();
  await p2.getByTestId('link-paste-input').fill(`선생님이 보낸 링크입니다 ${link}`);
  await p2.getByTestId('link-paste-open').click();
  await expect(p2.getByText('목요반').first()).toBeVisible();
  await ctx2.close();
});

test('R12 카카오톡 안에서 수업 묶음 링크를 열면 묶음이 보이고, "사파리/크롬에서 열기"가 같은 묶음 주소를 넘긴다', async ({ page, browser }) => {
  await page.goto('./');
  await skipOnboarding(page);
  await ready(page);
  await page.getByTestId('tab-library').click();
  await page.getByTestId('open-lessons').click();
  await page.getByTestId('lesson-new').click();
  await page.getByTestId('lesson-name').fill('금요반');
  await page.getByTestId('lesson-pick').first().click();
  await page.getByTestId('lesson-save').click();
  await page.evaluate(() => {
    const w = window as unknown as { __links: string[] };
    w.__links = [];
    Object.defineProperty(navigator, 'share', { configurable: true, value: async (d: { url: string }) => { w.__links.push(d.url); } });
  });
  await page.getByTestId('lesson-send').click();
  const link = await page.evaluate(() => (window as unknown as { __links: string[] }).__links[0]!);
  const ctx2 = await browser.newContext({ viewport: { width: 375, height: 812 },
    userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S921N Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 KAKAOTALK/10.4.5' });
  const p2 = await ctx2.newPage();
  await p2.goto(link);
  await expect(p2.getByText('금요반').first()).toBeVisible();
  const hash = '#' + link.split('#')[1];
  expect(await p2.evaluate(() => location.hash)).toBe(hash);
  const href = await p2.getByTestId('inapp-open').getAttribute('href');
  expect(decodeURIComponent(href!.replace('kakaotalk://web/openExternal?url=', ''))).toBe(link);
  await ctx2.close();
});
