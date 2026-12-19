// 내 코드로 곡 찾기 e2e(개발팀 I, 4차 U3): 코드 상세 [할 줄 앎] 토글 → 목록 표시 → 단계 일괄 → 라이브러리 필터 칩
// → 조옮김하면 화면 코드 기준으로 필터가 바뀜 → '1개만 더'의 배울 코드 → 코드 상세. 다시 열어도 유지(설정 저장).
// (파일 이름에 'chords.spec'을 쓰지 않음: playwright 설정의 chromium 프로젝트 제외 규칙과 겹치지 않게)
import { type Page } from '@playwright/test';
import { test, expect } from './fixtures.ts';

test.use({ viewport: { width: 390, height: 844 } });

const SHOTS = process.env.SHOTS_DIR;
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.evaluate(() => document.querySelectorAll<HTMLElement>('.bottom-cta, .tabbar').forEach((e) => { e.style.position = 'static'; }));
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${SHOTS}/${name}_${scheme}.png`, fullPage: true });
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

async function expectHit44(page: Page) {
  const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('button, input')]
    .filter((e) => e.offsetParent !== null && !e.closest('.seg'))
    .map((e) => ({ t: (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 20), h: e.getBoundingClientRect().height, w: e.getBoundingClientRect().width }))
    .filter((r) => r.h < 44 || r.w < 44));
  expect(small, '44pt 미만 조작 요소').toEqual([]);
}

const titles = (page: Page) => page.getByTestId('song-row').locator('[data-testid="song-title-cell"]');
const settled = (page: Page) => expect(page.locator('.app')).toHaveAttribute('data-pending', '0');

test('할 줄 앎 토글 → 코드 목록 표시 → 단계 일괄 → 라이브러리 필터(조옮김 반영) → 배울 코드 → 유지', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('.app')).toHaveAttribute('data-ready', '1');

  // 0개면 칩 대신 안내
  await page.getByTestId('tab-library').click();
  // 12. 19.: 배우기 길 카드가 있으면 같은 안내를 되풀이하지 않는다(첫 화면에 곡이 보이게)
  await expect(page.getByTestId('learn-card')).toBeVisible();
  await expect(page.getByTestId('known-hint')).toHaveCount(0);
  await expect(page.getByTestId('known-filter')).toHaveCount(0);

  // ① 코드 탭 → C 상세 → [할 줄 앎] (2단계)
  await page.getByTestId('tab-chords').click();
  await page.getByTestId('chord-card-C').click();
  const tg = page.getByTestId('known-toggle');
  await expect(tg).toHaveAttribute('aria-pressed', 'false');
  await expect(tg).toContainText('☆');
  await tg.click();
  await expect(tg).toHaveAttribute('aria-pressed', 'true');
  await expect(tg).toContainText('★');
  await settled(page);
  await expectHit44(page);
  await shot(page, 'known_detail_on');
  await page.getByTestId('back').click();
  await expect(page.getByTestId('chord-card-C').locator('.known-mark')).toBeVisible();
  await expect(page.getByTestId('chord-card-Am').locator('.known-mark')).toHaveCount(0);

  // 재작업 하6: 근음별 전체 목록에도 표시
  await page.getByTestId('root-chip-C').click();
  await expect(page.getByTestId('chord-row-C').locator('.known-mark')).toBeVisible();
  await expect(page.getByTestId('chord-row-Cm').locator('.known-mark')).toHaveCount(0);
  await page.getByTestId('back').click();

  // ② 1단계 일괄 표시
  await page.getByTestId('stage-known-0').click();
  await expect(page.getByTestId('stage-known-0')).toHaveText('★모두 할 줄 앎');
  for (const n of ['C', 'Am', 'F', 'G7']) await expect(page.getByTestId(`chord-card-${n}`).locator('.known-mark')).toBeVisible();
  await settled(page);
  await expectHit44(page);
  await shot(page, 'known_list');

  // ③ 라이브러리 필터
  await page.getByTestId('tab-library').click();
  const chips = page.getByTestId('known-filter').getByRole('radio');
  await expect(chips).toHaveText(['모든 곡', '지금 칠 수 있는 곡', '1개만 더 배우면']);
  await expect(page.getByTestId('known-filter-label')).toHaveText('내 코드로 곡 찾기');
  await chips.nth(1).click();
  // 기본곡 수가 늘어도 깨지지 않도록 포함 여부로 확인(5차 곡집 42곡)
  await expect(titles(page).filter({ hasText: '아리랑' })).toHaveCount(1);
  for (const t of ['아리랑', 'Twinkle, Twinkle, Little Star', 'Mary Had a Little Lamb']) await expect(titles(page).filter({ hasText: t }).first()).toBeVisible();
  await expectHit44(page);
  await shot(page, 'known_library_ready');
  await chips.nth(2).click();
  await expect(titles(page).filter({ hasText: '아침 산책' })).toHaveCount(1);
  const morning = page.getByTestId('song-row').filter({ hasText: '아침 산책' });
  await expect(morning.getByTestId('learn-chord')).toContainText('G');
  await expectHit44(page);
  await shot(page, 'known_library_one');

  // ④ 아리랑을 +2 조옮김(D A7 Bm G) → '지금 칠 수 있는 곡'에서 빠짐(화면 코드 기준)
  await chips.nth(0).click();
  await page.getByTestId('song-row').filter({ hasText: '아리랑' }).locator('.row-main').click();
  await page.getByTestId('transpose').getByRole('button', { name: '반음 올리기' }).click();
  await page.getByTestId('transpose').getByRole('button', { name: '반음 올리기' }).click();
  await expect(page.getByTestId('transpose-value')).toHaveText('+2');
  await settled(page);
  // 라이브러리에서 연 곡은 뒤로 단추가 그대로 '라이브러리'
  await expect(page.getByTestId('back')).toHaveText('라이브러리');
  await page.getByTestId('back').click();
  await page.getByTestId('known-filter').getByRole('radio').nth(1).click();
  await expect(titles(page).filter({ hasText: 'Twinkle, Twinkle, Little Star' })).toHaveCount(1);
  await expect(titles(page).filter({ hasText: 'Mary Had a Little Lamb' })).toHaveCount(1);
  await expect(titles(page).filter({ hasText: '아리랑' })).toHaveCount(0);

  // ⑤ 1개만 더 → 배울 코드 → 그 코드 상세
  await page.getByTestId('known-filter').getByRole('radio').nth(2).click();
  await page.getByTestId('song-row').filter({ hasText: '아침 산책' }).getByTestId('learn-chord').click();
  await expect(page.getByTestId('chord-detail')).toHaveAttribute('data-chord', 'G');
  await expect(page.getByTestId('known-toggle')).toHaveAttribute('aria-pressed', 'false');
  await page.getByTestId('back').click();
  await expect(page.getByTestId('library-screen')).toBeVisible();

  // ⑥ 다시 열어도 유지(설정 저장), C 토글 끄기 → 목록 표시 사라짐
  await page.reload();
  await expect(page.locator('.app')).toHaveAttribute('data-ready', '1');
  await page.getByTestId('tab-chords').click();
  await expect(page.getByTestId('stage-known-0')).toHaveText('★모두 할 줄 앎');
  await page.getByTestId('chord-card-C').click();
  await page.getByTestId('known-toggle').click();
  await expect(page.getByTestId('known-toggle')).toHaveAttribute('aria-pressed', 'false');
  await settled(page);
  await page.getByTestId('back').click();
  await expect(page.getByTestId('chord-card-C').locator('.known-mark')).toHaveCount(0);
  const saved = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((res) => { const r = indexedDB.open('uke'); r.onsuccess = () => res(r.result); });
    const v = await new Promise<{ value: unknown } | undefined>((res) => { const r = db.transaction('settings').objectStore('settings').get('knownChords'); r.onsuccess = () => res(r.result); });
    db.close();
    return v?.value;
  });
  expect(saved).toEqual(['Am', 'F', 'G7']);
});

test('라이브러리 상단: 연습 기록 단추와 칩 안내(0개) 캡처', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('.app')).toHaveAttribute('data-ready', '1');
  await page.getByTestId('tab-library').click();
  await expect(page.getByTestId('open-history')).toBeVisible();
  await expectHit44(page);
  await shot(page, 'known_library_hint');
});
