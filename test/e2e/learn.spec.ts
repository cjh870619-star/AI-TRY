// 6차 U2 배우기 길 e2e(개발팀 M): 라이브러리 카드 → 배우기 길 → 코드 상세·곡 열기 → 뒤로 '배우기 길',
// 연습 결과 화면의 '다음 곡' 1줄, 44pt, 390px 라이트·다크 캡처(SHOTS_DIR).
// 새 사용자 첫 실행 안내(개발팀 L)가 뜨지 않도록 설정 저장소에 onboarding 'skipped'를 넣고, 연습 결과를 보려고 보정값을 넣는다(기존 사용자 상태).
import { type Page } from '@playwright/test';
import { test, expect } from './fixtures.ts';
import { calibSequence } from '../gen/eval-fixtures.ts';
import { CalibRecorder } from '../../src/practice/calib-recorder.ts';

test.use({ viewport: { width: 390, height: 844 } });

const SHOTS = process.env.SHOTS_DIR;
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.evaluate(() => document.querySelectorAll<HTMLElement>('.bottom-cta, .tabbar, .actions').forEach((e) => { e.style.position = 'static'; }));
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${SHOTS}/${name}_${scheme}.png`, fullPage: true });
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

/** 배우기 길 요소(.lp-*)의 누름 영역 44pt 이상 */
async function expectHit44(page: Page) {
  const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[class*="lp-"] button, button[class*="lp-"], .lp-stage > summary')]
    .filter((e) => e.offsetParent !== null)
    .map((e) => ({ t: (e.textContent ?? '').trim().slice(0, 20), h: e.getBoundingClientRect().height, w: e.getBoundingClientRect().width }))
    .filter((r) => r.h < 44 || r.w < 44));
  expect(small, '44pt 미만 조작 요소').toEqual([]);
}
async function expectNoOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
}

function nodeCalibration(SR: number) {
  const r = new CalibRecorder(SR, 'standard');
  const x = calibSequence(SR);
  for (let i = 0; i < x.length; i += 1024) {
    r.push(x.subarray(i, Math.min(x.length, i + 1024)), i / SR);
    if ((i / 1024) % 12 === 0) { r.stepQuiet(); r.stepStrings(); }
  }
  r.stepQuiet(); r.stepStrings();
  const c = r.build({ latencyMs: 20, method: 'tap' })!;
  return { ...c, noiseFloorDb: Array.from(c.noiseFloorDb), id: 'e2e-cal', createdAt: Date.now() };
}

/** 기존 사용자 상태: 보정값 1개 + 처음 안내 건너뜀(onboarding skipped) */
async function seed(page: Page) {
  const sr = await page.evaluate(async () => { const c = new AudioContext(); const r = c.sampleRate; await c.close(); return r; });
  const cal = nodeCalibration(sr);
  await page.evaluate(async (c) => {
    const db = await new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open('uke'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    await new Promise<void>((res, rej) => {
      const tx = db.transaction(['calibrations', 'settings'], 'readwrite');
      tx.objectStore('calibrations').put({ ...c, noiseFloorDb: new Float32Array(c.noiseFloorDb) });
      // 6차 재작업: 안내를 마친(done) 사용자는 Hello, Ukulele의 C·G7을 익힌 것으로 보아 2단계가 되므로(PM 결정 2),
      // 이 시험(1단계 새 사용자 흐름)은 안내를 건너뛴(skipped) 상태로 시작한다. done 경우는 onboarding-flow.spec.ts '지적 1·2'에서 확인
      tx.objectStore('settings').put({ key: 'onboarding', value: { v: 1, state: 'skipped', at: Date.now() } });
      tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error);
    });
    db.close();
  }, cal);
}

test('배우기 길: 라이브러리 카드 → 배우기 길 → 코드·곡 → 뒤로 배우기 길 → 연습 결과 다음 곡', async ({ page }) => {
  test.setTimeout(90_000);
  const external: string[] = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (!['127.0.0.1', 'localhost'].includes(u.hostname) && u.protocol.startsWith('http')) external.push(r.url()); });
  await page.goto('./');
  await expect(page.locator('.app')).toHaveAttribute('data-ready', '1');
  await seed(page);
  await page.reload();
  await expect(page.locator('.app')).toHaveAttribute('data-ready', '1');

  // 1) 라이브러리 맨 위 카드
  await page.getByTestId('tab-library').click();
  const card = page.getByTestId('learn-card');
  await expect(card).toBeVisible();
  await expect(card).toContainText('배우기 길 · 1단계 첫 두 코드');
  await expect(card).toContainText('익힌 코드 0/2');
  await expect(card.getByTestId('learn-next')).toHaveAttribute('data-song-id', 'pd-frere-jacques');
  await expect(card.getByTestId('learn-next')).toHaveAttribute('data-reason', 'learn1');
  await expect(card.getByTestId('learn-next')).toContainText('새 코드 C 하나만 배우면 칠 수 있습니다');
  // 카드가 곡 목록보다 위
  const cardBox = (await card.boundingBox())!; const rowBox = (await page.getByTestId('song-row').first().boundingBox())!;
  expect(cardBox.y).toBeLessThan(rowBox.y);
  await expectHit44(page); await expectNoOverflow(page);
  await shot(page, 'm01_library_card');

  // 2) 배우기 길 화면
  await card.getByTestId('learn-open').click();
  await expect(page.getByTestId('learn-screen')).toBeVisible();
  await expect(page.locator('[data-testid^="learn-stage-"]')).toHaveCount(5);
  await expect(page.getByTestId('learn-stage-1')).toHaveAttribute('data-state', 'now');
  await expect(page.getByTestId('learn-stage-1')).toHaveAttribute('open', '');
  await expect(page.getByTestId('learn-stage-2')).not.toHaveAttribute('open', '');
  await expect(page.getByTestId('learn-song')).toHaveCount(42);
  await expectHit44(page); await expectNoOverflow(page);
  await shot(page, 'm02_learn_path');
  // 단계 펴기(2단계) → 보조 연습 보임
  await page.getByTestId('learn-stage-2').locator('summary').click();
  await expect(page.getByTestId('learn-stage-2').locator('.lp-support [data-testid="learn-song"]').first()).toBeVisible();
  await page.getByTestId('learn-stage-5').locator('summary').click();
  await expect(page.getByTestId('learn-barre')).toBeVisible();
  await expectHit44(page); await expectNoOverflow(page);
  await shot(page, 'm03_learn_path_open');

  // 3) 코드 칩 → 코드 상세 → 뒤로 '배우기 길'
  await page.getByTestId('learn-stage-1').getByTestId('learn-chord-G7').click();
  await expect(page.getByTestId('chord-detail')).toHaveAttribute('data-chord', 'G7');
  await expect(page.getByTestId('back')).toHaveText('배우기 길');
  await page.getByTestId('back').click();
  await expect(page.getByTestId('learn-screen')).toBeVisible();

  // 4) 곡 → 곡 화면 → 뒤로 '배우기 길'
  await page.getByTestId('learn-stage-1').locator('[data-song-id="pd-frere-jacques"]').click();
  await expect(page.getByTestId('song-screen')).toBeVisible();
  await expect(page.getByTestId('back')).toHaveText('배우기 길');
  await page.getByTestId('back').click();
  await expect(page.getByTestId('learn-screen')).toBeVisible();

  // 5) 다음 곡으로 연습 → 그만 → 결과의 '다음 곡' 1줄(방금 친 곡 제외)
  await page.getByTestId('learn-next').click();
  await expect(page.getByTestId('song-screen')).toBeVisible();
  await page.getByTestId('practice-start').click();
  await expect(page.getByTestId('practice-setup')).toBeVisible();
  await expect(page.getByTestId('need-calib')).toHaveCount(0);
  const skip = page.getByTestId('tune-option').getByRole('radio', { name: '건너뛰기' });
  if (await skip.count()) await skip.click();
  await page.getByTestId('practice-go').click();
  await expect(page.getByTestId('practice-run')).toBeVisible();
  await page.waitForTimeout(1500);
  await page.getByTestId('practice-stop').click();
  await expect(page.getByTestId('practice-result')).toHaveAttribute('data-saved', '1', { timeout: 15_000 });
  const line = page.getByTestId('next-song-line');
  await expect(line).toBeVisible();
  // 방금 친 Frère Jacques는 빠지고 1단계 다음 곡(새 코드 C·G7 둘 다 배우는 곡)
  await expect(line).toHaveAttribute('data-song-id', 'original-umbrella-three');
  await expect(line).toHaveAttribute('data-reason', 'learnN');
  await expect(line).toContainText('우산 셋');
  // '저장했습니다' 줄 바로 다음
  expect(await page.evaluate(() => document.querySelector('[data-testid="res-saved"]')?.nextElementSibling?.getAttribute('data-testid'))).toBe('next-song-line');
  await expectHit44(page); await expectNoOverflow(page);
  await line.scrollIntoViewIfNeeded();
  await shot(page, 'm04_practice_next_line');
  await line.click();
  await expect(page.getByTestId('song-screen')).toBeVisible();
  await expect(page.locator('.song-title').first()).toContainText('우산 셋');

  // 6) 라이브러리로 돌아오면 카드도 기록 반영(Frère Jacques 연습함 → 우산 셋)
  await page.getByTestId('back').click();
  await page.getByTestId('tab-library').click();
  await expect(page.getByTestId('learn-card').getByTestId('learn-next')).toHaveAttribute('data-song-id', 'original-umbrella-three');

  expect(external, '외부 요청').toEqual([]);
});
