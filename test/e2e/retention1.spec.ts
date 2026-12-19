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

test('⑦ 공연 일정: 넣기(이름·날짜·준비곡) → 라이브러리 카드 → 남은 날 보기 → 지난 공연은 잘 마치셨어요 한 번', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-19T10:00:00+09:00'));
  await skipOnboarding(page);
  await ready(page);
  await page.getByTestId('tab-library').click();
  await expect(page.getByTestId('stage-card')).toHaveCount(0);
  await page.getByTestId('open-stages').click();
  await expect(page.getByTestId('stage-empty')).toBeVisible();
  await page.getByTestId('stage-new').click();
  await expect(page.getByTestId('stage-save')).toBeDisabled();
  await page.getByTestId('stage-name').fill('복지관 발표회');
  await page.getByTestId('stage-date').fill('2026-12-31');
  await page.getByTestId('stage-pick').filter({ hasText: 'Hello, Ukulele' }).click();
  await page.getByTestId('stage-save').click();
  const item = page.getByTestId('stage-item');
  await expect(item).toHaveCount(1);
  await expect(item).toContainText('12. 31.(목)');
  await expect(item.getByTestId('stage-song')).toHaveAttribute('data-done', '0');
  await expect(item.getByTestId('stage-left')).toHaveCount(0); // 남은 날은 기본 끔
  await item.getByTestId('stage-showleft').check();
  await expect(item.getByTestId('stage-left')).toHaveText('공연까지 12일');
  await page.getByTestId('back').click();
  const card = page.getByTestId('stage-card');
  await expect(card).toHaveAttribute('data-kind', 'next');
  // 12. 19. 대표 의견: 날짜는 달력 칸(읽기용 글자 포함) + 제목
  await expect(card.getByTestId('cal-tile')).toContainText('12. 31.(목)');
  await expect(card).toContainText('복지관 발표회');
  await expect(card).toContainText(/준비곡 [0-9]+곡/);
  await expect(page.getByTestId('stage-card-left')).toHaveText('12일 남음');
  // 저장 확인(새로고침 뒤에도)
  await page.reload();
  await ready(page);
  await page.getByTestId('tab-library').click();
  await expect(page.getByTestId('stage-card')).toContainText('복지관 발표회');
  // 공연 다음 날: 잘 마치셨어요 → 닫으면 사라짐
  await page.clock.setFixedTime(new Date('2027-01-01T10:00:00+09:00'));
  await page.reload();
  await ready(page);
  await page.getByTestId('tab-library').click();
  await expect(page.getByTestId('stage-card')).toHaveAttribute('data-kind', 'done');
  await expect(page.getByTestId('stage-card')).toContainText('무대 잘 마치셨어요');
  await page.getByTestId('stage-card-close').click();
  await expect(page.getByTestId('stage-card')).toHaveCount(0);
  // 한 번만: 다시 열어도 안 보임(닫지 않았어도 본 것으로 저장됨)
  await page.reload();
  await ready(page);
  await page.getByTestId('tab-library').click();
  await expect(page.getByTestId('library-screen')).toBeVisible();
  await expect(page.getByTestId('stage-card')).toHaveCount(0);
});

test('⑦ 수업 묶음에 공연 날짜를 넣어 보내면, 받은 기기에 공연 일정이 생김', async ({ page, browser }) => {
  await page.clock.setFixedTime(new Date('2026-12-19T10:00:00+09:00'));
  await skipOnboarding(page);
  await ready(page);
  await page.getByTestId('tab-library').click();
  await page.getByTestId('open-lessons').click();
  await page.getByTestId('lesson-new').click();
  await page.getByTestId('lesson-name').fill('화요반');
  await page.getByTestId('lesson-event').locator('summary').click();
  await page.getByTestId('lesson-event-date').fill('2027-01-20');
  await page.getByTestId('lesson-event-name').fill('송년 공연');
  await page.getByTestId('lesson-pick').first().click();
  await page.getByTestId('lesson-save').click();
  await expect(page.getByTestId('lesson-event-line')).toContainText('1. 20.(수) 송년 공연');
  // 링크 만들기(공유 창 대신 기록)
  await page.evaluate(() => {
    const w = window as unknown as { __links: string[] };
    w.__links = [];
    Object.defineProperty(navigator, 'share', { configurable: true, value: async (d: { url: string }) => { w.__links.push(d.url); } });
  });
  await page.getByTestId('lesson-send').click();
  const link = await page.evaluate(() => (window as unknown as { __links: string[] }).__links[0]!);
  expect(link).toContain('#lesson=');
  // 보낸 기기에도 공연 일정이 생김
  await page.getByRole('button', { name: '수업 묶음' }).first().click();
  await page.getByRole('button', { name: '라이브러리' }).first().click();
  await expect(page.getByTestId('stage-card')).toContainText('송년 공연');
  // 다른 기기(새 브라우저 저장소)에서 링크 열기
  const ctx2 = await browser.newContext({ baseURL: link.split('#')[0], viewport: { width: 390, height: 844 } });
  const p2 = await ctx2.newPage();
  await p2.clock.setFixedTime(new Date('2026-12-19T10:00:00+09:00'));
  await skipOnboarding(p2);
  await p2.goto(link);
  await expect(p2.getByTestId('lesson-view')).toBeVisible();
  await expect(p2.getByTestId('lesson-event-line')).toContainText('송년 공연');
  await p2.getByRole('button', { name: '수업 묶음' }).first().click();
  await p2.getByRole('button', { name: '라이브러리' }).first().click();
  await expect(p2.getByTestId('stage-card').getByTestId('cal-tile')).toContainText('1. 20.(수)');
  await expect(p2.getByTestId('stage-card')).toContainText('송년 공연');
  await p2.getByTestId('open-stages').click();
  await expect(p2.getByTestId('stage-item')).toContainText('수업 묶음으로 받은 일정');
  await ctx2.close();
});
