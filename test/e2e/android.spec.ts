// 무료판 D1~D5: 갤럭시(크롬·삼성 인터넷) 지원 e2e. 가사는 모두 가짜 문구.
// D1 첫 화면 기기별 안내 / D2 가져오기 안내 / D3 공유 메뉴(share_target GET) → 미리보기 / D4 곡 링크 / D5 악보 글자 크기
import { type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { test, expect } from './fixtures.ts';
import { ready, settled, skipOnboarding, watchExternal } from './onboarding-helpers.ts';

const SAMSUNG_UA = 'Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36';
const CHROME_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const SHEET = '[C]가나다라 [Am]마바사\n[F]아자차 [G7]카타파\n[C]하가나 [G7]다라 [C]마';
const SHOTS = process.env.SHOTS_DIR;

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}
const shareUrl = (p: Record<string, string>) => './?' + new URLSearchParams(p).toString();

test.describe('갤럭시 크롬', () => {
  test.use({ userAgent: CHROME_UA, viewport: { width: 412, height: 915 }, permissions: ['clipboard-read', 'clipboard-write'] });

  test('D1 첫 화면: 아이폰 전용 문구 대신 갤럭시 안내(크롬 메뉴로 홈 화면 추가)', async ({ page }) => {
    const ext = watchExternal(page);
    await page.goto('./');
    const n = page.getByTestId('first-run-notice');
    await expect(n).toBeVisible();
    await expect(n).toContainText('갤럭시 등 안드로이드는 크롬이나 삼성 인터넷에서 쓰세요');
    await expect(n).toContainText('홈 화면에 추가');
    await expect(n).not.toContainText('아이폰');
    await shot(page, 'android-first-run-chrome');
    expect(ext).toEqual([]);
  });

  test('첫 화면: 안내 1·2단계에는 기기 안내가 튜너 아래, 안내를 끝내면 튜너 위로', async ({ page }) => {
    await page.goto('./');
    await ready(page);
    const notice = page.getByTestId('first-run-notice');
    const tuner = page.getByTestId('tuner-screen');
    await expect(page.getByTestId('ob-bar')).toHaveAttribute('data-step', '1');
    expect((await notice.boundingBox())!.y).toBeGreaterThan((await tuner.boundingBox())!.y);
    await page.getByTestId('ob-skip').click();
    await expect(page.getByTestId('ob-bar')).toHaveAttribute('data-step', 'off');
    expect((await notice.boundingBox())!.y).toBeLessThan((await tuner.boundingBox())!.y);
  });

  test('D2 가져오기 시트: 단축어 대신 공유 메뉴 안내, 단축어 설정 단추 없음', async ({ page }) => {
    await skipOnboarding(page);
    await ready(page);
    await page.getByTestId('tab-library').click();
    await expect(page.getByTestId('empty-imported')).toContainText("'공유' → 'Wassup Ukulele'");
    await page.getByTestId('empty-imported').getByRole('button', { name: '가져오기' }).click();
    await expect(page.getByTestId('import-sheet')).toBeVisible();
    await expect(page.getByTestId('import-fastest')).toContainText("'공유' → 'Wassup Ukulele'");
    await expect(page.getByTestId('opt-guide')).toHaveCount(0);
    await expect(page.getByTestId('import-sheet')).not.toContainText('단축어');
    await shot(page, 'android-import-sheet');
  });

  test('D3 공유 메뉴(GET): 선택한 악보 글 → 미리보기 → 저장, 공유 쿼리는 바로 지워짐', async ({ page }) => {
    const ext = watchExternal(page);
    await skipOnboarding(page, shareUrl({ share_title: '가짜 공유 노래', share_text: `"${SHEET}"\nhttps://chords.example.invalid/s/9#:~:text=abc` }));
    await expect(page.getByTestId('import-preview')).toBeVisible();
    expect(new URL(page.url()).search).toBe('');
    await expect(page.getByTestId('import-source')).toContainText('공유로 받은 내용입니다');
    await expect(page.getByTestId('import-host')).toContainText('chords.example.invalid');
    await shot(page, 'android-share-preview');
    await page.getByTestId('edit-title').fill('가짜 공유 노래');
    await page.getByTestId('import-save').click();
    await expect(page.getByTestId('song-screen')).toBeVisible();
    await expect(page.getByTestId('song-title')).toHaveText('가짜 공유 노래');
    await expect(page.getByTestId('sheet')).toContainText('마바사');
    // 개인 가져오기 원칙: 공유로 받은 곡은 링크 보내기 단추가 없다(D4)
    await expect(page.getByTestId('song-link')).toHaveCount(0);
    expect(ext).toEqual([]);
  });

  test('D3 주소만 공유하면 악보가 없다는 안내(공유 메뉴 방법)', async ({ page }) => {
    await skipOnboarding(page, shareUrl({ share_title: '곡 페이지', share_text: 'https://chords.example.invalid/s/9' }));
    await expect(page.getByTestId('import-fail')).toBeVisible();
    await expect(page.getByTestId('fail-code')).toHaveAttribute('data-code', 'no-sheet');
    await expect(page.getByTestId('fail-banner')).toContainText("'공유' → 'Wassup Ukulele'");
    await expect(page.getByTestId('fail-banner')).not.toContainText('사파리');
    await shot(page, 'android-share-url-only');
  });

  test('D4 곡 링크: 기본곡에서 링크 복사 → 그 링크를 열면 같은 곡 미리보기, D5 큰 글씨가 그 곡 화면에도 적용', async ({ page }) => {
    await skipOnboarding(page);
    await ready(page);
    // D5: 악보 글자 크기 '아주 크게'
    await page.getByTestId('tab-settings').click();
    await page.getByTestId('set-sheet-size').getByRole('radio', { name: '아주 크게' }).click();
    await settled(page);
    await shot(page, 'android-settings-sheet-size');
    await page.getByTestId('tab-tuner').click();
    await page.getByTestId('first-run-try').click();
    await expect(page.getByTestId('song-screen')).toBeVisible();
    const title = await page.getByTestId('song-title').textContent();
    await page.getByTestId('song-link').click();
    await expect(page.getByTestId('song-link-status')).toHaveAttribute('data-result', /copied|shared/);
    await shot(page, 'android-song-link');
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(link).toMatch(/^http:\/\/127\.0\.0\.1:4173\/#import=/);

    await page.goto(link);
    await expect(page.getByTestId('import-preview')).toBeVisible();
    await expect(page.getByTestId('edit-title')).toHaveValue(title!.trim());
    await expect(page.getByTestId('import-source')).toContainText('링크로 받은 내용입니다');
    await page.getByTestId('import-save').click();
    await expect(page.getByTestId('song-screen')).toBeVisible();
    const sheet = page.getByTestId('sheet');
    await expect(sheet).toHaveAttribute('data-size', 'xlarge');
    const px = await sheet.locator('.ln').first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    expect(px).toBe(32);
    // 링크로 받은 곡은 개인 가져오기 곡과 같이 다시 보내지 않는다
    await expect(page.getByTestId('song-link')).toHaveCount(0);
    // 큰 글씨에서도 가로로 넘치지 않음(줄바꿈)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await shot(page, 'android-linked-song-xlarge');
  });
});

test.describe('갤럭시 삼성 인터넷', () => {
  test.use({ userAgent: SAMSUNG_UA, viewport: { width: 384, height: 854 } });
  test('D1 첫 화면: 삼성 인터넷 메뉴로 홈 화면 추가 안내', async ({ page }) => {
    await page.goto('./');
    const n = page.getByTestId('first-run-notice');
    await expect(n).toContainText('갤럭시 등 안드로이드는');
    await expect(n).toContainText('현재 페이지 추가');
    await shot(page, 'android-first-run-samsung');
  });
});

test.describe('아이폰(기존 동작 유지)', () => {
  test.use({ userAgent: IPHONE_UA, viewport: { width: 390, height: 844 } });
  test('첫 화면은 사파리 안내, 가져오기 시트에 단축어 설정 단추 유지', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByTestId('first-run-notice')).toContainText('아이폰은 사파리에서 쓰세요');
    await shot(page, 'iphone-first-run');
    await skipOnboarding(page);
    await ready(page);
    await page.getByTestId('tab-library').click();
    await page.getByTestId('empty-imported').getByRole('button', { name: '가져오기' }).click();
    await expect(page.getByTestId('opt-guide')).toBeVisible();
    await expect(page.getByTestId('import-fastest')).toContainText('우쿨렐레로 보내기');
  });
});
