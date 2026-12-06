// 실제 앱 화면에서 반주 바를 눌러 실시간(AudioContext) 재생: 늦은 예약 0, 위치 표시가 박을 따라감, 외부 요청 없음.
// (아이폰 실기기 확인은 docs/accomp-iphone-checklist.md — 여기서는 데스크톱 Chromium)
import { test, expect } from '@playwright/test';

test('기본곡 반주 12초 실시간 재생: 늦은 예약 0, 마디가 진행, 일시정지·이어서', async ({ page, baseURL }) => {
  const external: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', (r) => { if (baseURL && !r.url().startsWith(baseURL) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) external.push(r.url()); });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  await page.getByTestId('tab-library').click();
  await page.locator('[data-testid=song-row][data-kind=builtin]').first().click();
  const bar = page.getByTestId('playback-bar');
  await expect(bar).toBeVisible();
  // 터치 영역 44pt 이상(접힘)
  const small = await bar.evaluate((el) => [...el.querySelectorAll('button')].map((b) => b.getBoundingClientRect()).filter((r) => r.width < 44 || r.height < 44).length);
  expect(small).toBe(0);
  await bar.getByRole('button', { name: '재생' }).click();
  await expect(bar).toHaveAttribute('data-status', 'playing');
  await expect(bar).toHaveAttribute('data-melody', 'on'); // 기본곡은 멜로디 켬(재작업 상1: 멜로디 경로를 실제로 탄다)
  const sub = page.getByTestId('pb-sub');
  const first = await sub.textContent();
  await page.waitForTimeout(12_000);
  const later = await sub.textContent();
  expect(later).not.toBe(first); // 마디·박 진행
  const late = Number(await bar.getAttribute('data-late'));
  const scheduled = Number(await bar.getAttribute('data-scheduled'));
  console.log(`[accomp-live] 12초: 예약 음 ${scheduled}, 늦은 예약 ${late}, 표시 '${first}' → '${later}'`);
  expect(scheduled).toBeGreaterThan(50);
  expect(late).toBe(0);
  await bar.getByRole('button', { name: '일시정지' }).click();
  await expect(bar).toHaveAttribute('data-status', 'paused');
  // 펼침 시트: 조작 요소 44pt 이상
  await bar.getByRole('button', { name: '펼치기' }).click();
  const sheet = page.getByTestId('pb-sheet');
  await expect(sheet).toBeVisible();
  const smallSheet = await sheet.evaluate((el) => [...el.querySelectorAll('button, input')].map((b) => ({ r: b.getBoundingClientRect(), t: b.getAttribute('aria-label') ?? b.textContent }))
    .filter((x) => x.r.width < 44 || x.r.height < 44).map((x) => `${x.t} ${Math.round(x.r.width)}x${Math.round(x.r.height)}`));
  expect(smallSheet).toEqual([]);
  await page.getByRole('button', { name: '5 빠르게' }).click();
  await sheet.getByRole('button', { name: '재생' }).click();
  await page.waitForTimeout(2_000);
  await expect(bar).toHaveAttribute('data-status', 'playing');
  expect(Number(await bar.getAttribute('data-late'))).toBe(0);
  expect(errors).toEqual([]); // 재작업 상1: InvalidStateError 등 페이지 오류 0
  expect(external).toEqual([]);
});
