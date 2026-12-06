// 코드 확인 튜닝 의심(개발팀 F, 품질검수 재작업 중4). 가짜 마이크 WAV: 표준 튜닝 악기 C 정상 스트럼 2번(make-fixtures chordCheckStdSequence).
// 앱 설정이 로우G이면 G줄 고칠 점 대신 '악기가 표준 G로 들립니다' 안내, [설정 바꾸기]는 기존 설정 저장 경로로 바꾸고 확인을 다시 시작.
import { type Page } from '@playwright/test';
import { test, expect } from './fixtures.ts';

const SHOTS = process.env.SHOTS_DIR;
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await page.evaluate(() => document.querySelectorAll<HTMLElement>('.bottom-cta, .tabbar').forEach((e) => { e.style.position = 'static'; }));
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

test('설정 로우G · 악기 표준: G줄 안 울림 대신 튜닝 확인 안내 → 설정 바꾸기', async ({ page }) => {
  if (SHOTS) await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  await expect(page.locator('.app')).toHaveAttribute('data-ready', '1');
  await page.getByTestId('tab-settings').click();
  await page.getByTestId('set-tuning').getByRole('radio', { name: '로우 G' }).click();
  await expect(page.locator('.app')).toHaveAttribute('data-pending', '0');
  await page.getByTestId('tab-chords').click();
  await page.getByTestId('chord-card-C').click();
  await page.getByTestId('check-start').click();

  await expect(page.getByTestId('check-verdict')).toHaveAttribute('data-verdict', /./, { timeout: 15_000 });
  await expect(page.getByTestId('check-tuning')).toContainText('악기가 표준 G로 들립니다');
  await expect(page.getByTestId('check-str-0')).toHaveAttribute('data-state', 'tuning');
  await expect(page.getByTestId('check-fix-0')).toHaveCount(0);
  await expect(page.locator('.banner.bad')).toHaveCount(0);
  await shot(page, '18_tuning_suspect');

  await page.getByTestId('check-tuning-fix').click();
  await expect(page.locator('.app')).toHaveAttribute('data-pending', '0');
  await expect(page.getByTestId('check-screen')).toHaveAttribute('data-mic', 'ready', { timeout: 10_000 });
  // 설정 탭에서도 표준으로 바뀌었는지는 뒤로 나가 확인
  await page.getByTestId('back').click();
  await expect(page.locator('.ch-head .tag').last()).toHaveText('표준');
});
