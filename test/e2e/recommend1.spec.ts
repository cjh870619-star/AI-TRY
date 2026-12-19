// 추천안 1차(대표 지시 12. 18.): 기록 파일 내보내기·불러오기, 오늘의 연습 목표, 수업 묶음 링크
import { test, expect } from './fixtures.ts';
import { readSetting, ready, skipOnboarding, writeSetting } from './onboarding-helpers.ts';
import { readFileSync } from 'node:fs';

test.use({ viewport: { width: 390, height: 844 } });

// 시작 시각은 시험 때마다 '방금'(파일을 읽은 시각으로 두면 자정 직후 실행에서 어제 기록이 됨)
const SESSION = { id: 'e2e-s1', songId: 'original-hello-ukulele', get startedAt() { return Date.now() - 1_000; }, durationSec: 420, bpm: 80, calibrationId: 'default', tuning: 'standard', events: [], summary: { chordMatchRate: 0.9, timingOkRate: 0.8, mutedByString: [0, 0, 0, 0] }, kind: 'song' };

async function putSession(page: import('@playwright/test').Page, s: unknown) {
  await page.evaluate((x) => new Promise<void>((res, rej) => {
    const r = indexedDB.open('uke');
    r.onsuccess = () => { const tx = r.result.transaction('sessions', 'readwrite'); tx.objectStore('sessions').put(x); tx.oncomplete = () => { r.result.close(); res(); }; tx.onerror = () => rej(tx.error); };
  }), s);
}

test('오늘의 연습 목표: 기록 화면에서 10분 → 라이브러리·기록에 7/10분, 5분이면 달성', async ({ page }) => {
  await skipOnboarding(page);
  await putSession(page, SESSION);
  await page.reload();
  await ready(page);
  await page.getByTestId('tab-library').click();
  await expect(page.getByTestId('lib-today')).toContainText('오늘 7분');
  await page.getByTestId('open-history').click();
  await page.getByTestId('goal-seg').getByRole('radio', { name: '10분', exact: true }).click();
  await expect(page.getByTestId('goal-text')).toHaveText(/오늘 7\/10분/);
  await page.getByTestId('goal-seg').getByRole('radio', { name: '5분', exact: true }).click();
  await expect(page.getByTestId('goal-card')).toHaveAttribute('data-reached', '1');
  // 저장이 끝난 뒤 새로고침(저장 전에 새로고침하면 앞 값이 남는다)
  await expect.poll(async () => ((await readSetting(page, 'practiceGoal')) as { minutes?: number } | undefined)?.minutes).toBe(5);
  await page.reload();
  await ready(page);
  await page.getByTestId('tab-library').click();
  await expect(page.getByTestId('lib-today')).toContainText('오늘 목표 달성(7분)');
});

test('기록 파일: 저장한 파일을 지운 뒤 불러오면 기록이 돌아옴(합치기)', async ({ page }) => {
  await skipOnboarding(page);
  await putSession(page, SESSION);
  await writeSetting(page, 'practiceGoal', { v: 1, minutes: 15 });
  await page.reload();
  await ready(page);
  await page.getByTestId('tab-settings').click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('backup-export').click()]);
  // 파일 이름은 단위 시험(backupFileName). 시험 브라우저는 blob 내려받기 이름을 'download'로 줌
  const path = await dl.path();
  const text = readFileSync(path!, 'utf8');
  expect(JSON.parse(text).sessions).toHaveLength(1);
  expect(text).not.toContain('analytics');
  await expect(page.getByTestId('backup-msg')).toContainText('연습 기록 1개');
  // 모두 지우기 → 불러오기
  await page.getByTestId('clear-all').click();
  await page.getByTestId('confirm-clear').click();
  await page.getByTestId('backup-file').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await expect(page.getByTestId('backup-dialog')).toContainText('연습 기록 1개');
  await page.getByTestId('backup-confirm').click();
  await expect(page.getByTestId('backup-msg')).toContainText('새 연습 기록 1개');
  await page.getByTestId('tab-library').click();
  await expect(page.getByTestId('lib-today')).toContainText('오늘 7/15분');
  // 잘못된 파일
  await page.getByTestId('tab-settings').click();
  await page.getByTestId('backup-file').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
  await expect(page.getByTestId('backup-msg')).toContainText('이 앱의 기록 파일이 아닙니다');
});

test('수업 묶음: 만들기 → 링크 복사 → 새 기기(새 저장소)에서 열면 곡 받기 곡까지 들어오고 차례로 열림', async ({ page, context, browser }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await skipOnboarding(page);
  await page.getByTestId('tab-library').click();
  await page.getByTestId('open-lessons').click();
  await expect(page.getByTestId('lesson-empty')).toBeVisible();
  await page.getByTestId('lesson-new').click();
  await page.getByTestId('lesson-name').fill('3월 1주 수업');
  await page.getByTestId('lesson-search').fill('Hello');
  await page.getByTestId('lesson-pick').first().click();
  await page.getByTestId('lesson-search').fill('산타');
  await page.getByTestId('lesson-pick').first().click();
  await expect(page.getByTestId('lesson-save')).toHaveText('2곡으로 묶음 만들기');
  await page.getByTestId('lesson-save').click();
  await expect(page.getByTestId('lesson-view')).toBeVisible();
  await expect(page.getByTestId('lesson-song')).toHaveCount(2);
  await page.evaluate(() => { (navigator as unknown as { share?: unknown }).share = undefined; });
  await page.getByTestId('lesson-send').click();
  await expect(page.getByTestId('lesson-sent')).toContainText('복사');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toContain('#lesson=');
  // 내가 만든 묶음에서 곡 받기 곡을 열면 받아서 열림, 뒤로 = 묶음
  await page.getByTestId('lesson-song').nth(1).click();
  await expect(page.getByTestId('song-screen')).toBeVisible();
  await page.locator('.appbar .btn.ghost').first().click();
  await expect(page.getByTestId('lesson-view')).toBeVisible();

  // 수강생: 새 브라우저 문맥(빈 저장소)
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p2 = await ctx2.newPage();
  await skipOnboarding(p2);
  const hash = link.slice(link.indexOf('#'));
  await p2.goto('./' + hash);
  await ready(p2);
  await expect(p2.getByTestId('lesson-view')).toBeVisible();
  await expect(p2.getByTestId('lesson-view')).toContainText('3월 1주 수업');
  await expect(p2.getByTestId('lesson-song')).toHaveCount(2);
  expect(await p2.evaluate(() => location.hash)).toBe('');
  await p2.getByTestId('lesson-song').nth(1).click();
  await expect(p2.getByTestId('song-screen')).toBeVisible();
  // 라이브러리 가져온 곡에 곡 받기 곡이 들어옴
  await p2.locator('.appbar .btn.ghost').first().click();
  await p2.locator('.appbar .btn.ghost').first().click();
  await expect(p2.getByTestId('lesson-list')).toContainText('받은 묶음');
  await ctx2.close();
});

test('수업 묶음: 앱에 없는 곡만 든 링크는 라이브러리에 안내를 띄우고 닫을 수 있음', async ({ page }) => {
  await skipOnboarding(page);
  const bad = Buffer.from(JSON.stringify({ v: 1, t: '없는 곡', s: ['no-such-song'] })).toString('base64url');
  await page.goto(`./#lesson=${bad}`);
  await ready(page);
  await expect(page.getByTestId('lesson-fail')).toBeVisible();
  await page.getByTestId('lesson-fail-close').click();
  await expect(page.getByTestId('lesson-fail')).toHaveCount(0);
});
