// 리텐션 1차(대표 승인 12. 19.): ⑤ 반주 따라 치기 기록하기, ⑦ 공연 일정
import { test, expect } from './fixtures.ts';
import { ready, skipOnboarding } from './onboarding-helpers.ts';

test.use({ viewport: { width: 390, height: 844 } });

async function sessions(page: import('@playwright/test').Page) {
  return page.evaluate(() => new Promise<{ id: string; kind?: string; durationSec?: number; songId: string }[]>((res) => {
    const r = indexedDB.open('uke');
    r.onsuccess = () => { const q = r.result.transaction('sessions').objectStore('sessions').getAll(); q.onsuccess = () => { r.result.close(); res(q.result); }; };
  }));
}

test('⑤ 반주를 들은 뒤 멈추면 [기록하기] → 누를 때만 따라 치기 기록, 다시 누르면 같은 기록의 시간만 늘림', async ({ page }) => {
  await page.addInitScript(() => { (window as unknown as { __ukeE2E: unknown }).__ukeE2E = { playAlongMinSec: 1 }; });
  await skipOnboarding(page);
  await ready(page);
  await page.getByTestId('tab-library').click();
  await page.getByText('Hello, Ukulele').first().click();
  await expect(page.getByTestId('song-screen')).toBeVisible();
  const bar = page.getByTestId('playback-bar');
  await page.getByTestId('pb-toggle').click();
  await expect(bar).toHaveAttribute('data-status', 'playing', { timeout: 10_000 });
  await expect(page.getByTestId('play-along')).toHaveCount(0); // 재생 중엔 안 보임
  await page.waitForTimeout(1500);
  await page.getByTestId('pb-toggle').click();
  await expect(page.getByTestId('play-along')).toContainText('반주에 맞춰 같이 치셨나요?');
  expect(await sessions(page)).toEqual([]); // 누르기 전엔 저장 없음
  await page.getByTestId('play-along-record').click();
  await expect(page.getByTestId('play-along-done')).toContainText('기록했습니다 · 따라 치기 1분 미만');
  let list = await sessions(page);
  expect(list).toHaveLength(1);
  expect(list[0]).toMatchObject({ kind: 'play', songId: 'original-hello-ukulele' });
  const first = list[0]!;
  // 더 치고 다시 누르면 같은 기록
  await page.getByTestId('pb-toggle').click();
  await expect(bar).toHaveAttribute('data-status', 'playing');
  await page.waitForTimeout(1200);
  await page.getByTestId('pb-toggle').click();
  await expect(page.getByTestId('play-along')).toContainText('그 뒤로도 같이 치셨나요?');
  await page.getByTestId('play-along-record').click();
  await expect(page.getByTestId('play-along-done')).toBeVisible();
  list = await sessions(page);
  expect(list).toHaveLength(1);
  expect(list[0]!.id).toBe(first.id);
  expect(list[0]!.durationSec!).toBeGreaterThan(first.durationSec!);
  // 기록 화면: 따라 치기로 보이고, 주 연속·함께한 날에 들어감
  await page.getByTestId('back').click();
  await page.getByTestId('open-history').click();
  await expect(page.getByTestId('history-item').first()).toHaveAttribute('data-kind', 'play');
  await expect(page.getByTestId('history-item').first()).toContainText('따라 치기');
  await expect(page.getByTestId('history-streak')).toContainText('1주째');
  await expect(page.getByTestId('history-total')).toContainText('총 1일');
});
