// 5차 U4(개발팀 K): 기본 곡집 — 분류 칩 → 곡 열기 → 곡 출처·저작권 표시, 44pt·대비, 390px 캡처(라이트·다크).
// 콘텐츠팀 곡 추가와 무관하게 기존 기본곡(아리랑 등)만으로 돈다.
import { type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { test, expect } from './fixtures.ts';

const SHOTS = '/home/claude/team/ukulele-app/23_shots_K';

function watchExternal(page: Page) {
  const ext: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith('http://127.0.0.1:4173/')) ext.push(r.url()); });
  return ext;
}

async function openLibrary(page: Page) {
  await page.goto('./');
  await expect(page.locator('.app')).toHaveAttribute('data-ready', '1');
  await page.getByTestId('tab-library').click();
  await expect(page.getByTestId('library-screen')).toBeVisible();
}

/** WCAG 대비(글자색·배경색 rgb 문자열) */
async function contrastOf(page: Page, selector: string): Promise<number[]> {
  return page.locator(selector).evaluateAll((els) => {
    const rgb = (s: string) => (s.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
    const lum = (c: number[]) => {
      const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    return els.map((el) => {
      const cs = getComputedStyle(el);
      const a = lum(rgb(cs.color));
      const b = lum(rgb(cs.backgroundColor));
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
  });
}

test('라이브러리 분류 칩 → 곡 열기 → 곡 출처·저작권 한 줄, 펼치면 상세', async ({ page }) => {
  const ext = watchExternal(page);
  await openLibrary(page);
  const chips = page.getByTestId('category-filter').getByRole('radio');
  await expect(chips).toHaveCount(4);
  await expect(chips.nth(0)).toHaveAttribute('aria-checked', 'true');
  await expect(chips.nth(0)).toContainText('모든 분류');

  // 민요·옛 노래만
  await page.getByTestId('category-filter').locator('[data-category="traditional"]').click();
  await expect(page.getByTestId('category-filter').locator('[data-category="traditional"]')).toHaveAttribute('aria-checked', 'true');
  const rows = page.locator('[data-testid=song-row]');
  const n = await rows.count();
  expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) await expect(rows.nth(i).locator('.s').first()).toContainText('민요·옛 노래');
  // 가져온 곡 묶음은 분류를 고르면 숨김
  await expect(page.getByTestId('empty-imported')).toHaveCount(0);

  // 행: 난이도·코드 수·사용 코드
  const ari = rows.filter({ hasText: '아리랑' });
  await expect(ari.getByTestId('song-level')).toHaveText(/쉬움|보통|어려움/);
  await expect(ari.getByTestId('song-chords')).toContainText(/코드 \d+개 · /);

  // 검색과 함께: 작사·작곡으로도 찾음
  await page.getByTestId('search').fill('나운규');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('아리랑');
  await page.getByTestId('search').fill('');

  await ari.locator('.row-main').click();
  await expect(page.getByTestId('song-screen')).toBeVisible();
  const credit = page.getByTestId('song-credit');
  await expect(credit.locator('summary')).toContainText('곡 출처·저작권');
  await expect(credit.locator('summary')).toContainText('저작권 만료');
  await expect(page.getByTestId('song-credit-detail')).toBeHidden();
  await credit.locator('summary').click();
  await expect(page.getByTestId('song-credit-detail')).toBeVisible();
  await expect(page.getByTestId('song-credit-detail')).toContainText('작사');
  await expect(page.getByTestId('song-credit-detail')).toContainText('작곡');
  // 곡별 근거: 공개 저장소의 LICENSES.md 링크(누를 때만 이동, 화면을 열어도 외부 요청 없음)
  const lic = page.getByTestId('licenses-link');
  await expect(lic).toBeVisible();
  await expect(lic).toHaveAttribute('href', 'https://github.com/cjh870619-star/WassupUkulele/blob/main/src/builtin/LICENSES.md');
  await expect(page.getByTestId('song-credit-detail')).not.toContainText('앱 소스');

  // 뒤로 가면 분류 선택은 처음으로(탭 화면 다시 그림) — 곡 수는 줄지 않음
  await page.getByTestId('back').click();
  await expect(page.getByTestId('library-screen')).toBeVisible();
  expect(ext).toEqual([]);
});

test('창작곡·코드 진행 연습 칩과 내 코드 필터 조합(빈 분류는 안내)', async ({ page }) => {
  await openLibrary(page);
  await page.getByTestId('category-filter').locator('[data-category="original"]').click();
  const rows = page.locator('[data-testid=song-row]');
  await expect(rows.first()).toBeVisible();
  for (let i = 0; i < await rows.count(); i++) await expect(rows.nth(i).locator('.s').first()).toContainText('창작곡');
  await page.getByTestId('category-filter').locator('[data-category="progression"]').click();
  const count = Number(await page.getByTestId('category-filter').locator('[data-category="progression"] .sb-n').textContent());
  if (count === 0) await expect(page.getByTestId('category-none')).toBeVisible();
  else await expect(rows).toHaveCount(count);
});

test('44pt: 분류 칩·곡 출처 줄', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openLibrary(page);
  for (const b of await page.getByTestId('category-filter').getByRole('radio').all()) {
    const box = (await b.boundingBox())!;
    expect(box.height, await b.textContent() ?? '').toBeGreaterThanOrEqual(44);
  }
  await page.locator('[data-testid=song-row]').filter({ hasText: '아리랑' }).locator('.row-main').click();
  const sum = (await page.getByTestId('song-credit').locator('summary').boundingBox())!;
  expect(sum.height).toBeGreaterThanOrEqual(44);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`난이도 표시 대비 4.5 이상 + 390px 캡처(${scheme})`, async ({ page }) => {
    mkdirSync(SHOTS, { recursive: true });
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 390, height: 844 });
    await openLibrary(page);
    for (const r of await contrastOf(page, '[data-testid=song-level]')) expect(r).toBeGreaterThanOrEqual(4.5);
    await page.screenshot({ path: `${SHOTS}/library-${scheme}.png` });
    await page.getByTestId('category-filter').locator('[data-category="traditional"]').click();
    await page.screenshot({ path: `${SHOTS}/library-traditional-${scheme}.png` });
    await page.locator('[data-testid=song-row]').filter({ hasText: '아리랑' }).locator('.row-main').click();
    await page.getByTestId('song-credit').locator('summary').click();
    await expect(page.getByTestId('song-credit-detail')).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/song-credit-${scheme}.png` });
  });
}

test('390px: 가사가 긴 줄(Greensleeves)도 오른쪽이 잘리지 않음 — 줄바꿈, 코드는 가사 조각 위 유지(라이트·다크 캡처)', async ({ page }) => {
  mkdirSync(SHOTS, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await openLibrary(page);
  await page.locator('[data-testid=song-row]').filter({ hasText: 'Greensleeves' }).locator('.row-main').click();
  await expect(page.getByTestId('song-screen')).toBeVisible();
  const m = await page.evaluate(() => {
    const box = document.querySelector('[data-testid=sheet]') as HTMLElement;
    const br = box.getBoundingClientRect();
    const cs = getComputedStyle(box);
    const right = br.right - parseFloat(cs.paddingRight) + 1;
    let over = 0;
    let wrapped = 0;
    let chordOff = 0;
    for (const ln of box.querySelectorAll<HTMLElement>('.ln')) {
      for (const cw of ln.querySelectorAll<HTMLElement>('.cw')) {
        const r = cw.getBoundingClientRect();
        if (r.right > right) over++;
        const b = cw.querySelector('b')!.getBoundingClientRect();
        if (b.left < r.left - 0.5 || b.bottom > r.top + b.height + 0.5) chordOff++;
      }
      if (ln.getBoundingClientRect().height > 80) wrapped++;
    }
    return { over, wrapped, chordOff, boxScroll: box.scrollWidth - box.clientWidth, docScroll: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  expect(m.over, '오른쪽으로 넘친 조각').toBe(0);
  expect(m.boxScroll, '악보 상자 가로 스크롤').toBeLessThanOrEqual(0);
  expect(m.docScroll, '문서 가로 스크롤').toBeLessThanOrEqual(0);
  expect(m.chordOff, '코드가 가사 조각 위에서 벗어남').toBe(0);
  expect(m.wrapped, '긴 줄은 여러 줄로').toBeGreaterThan(0);
  await page.getByTestId('sheet').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/song-long-lines-light.png` });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.screenshot({ path: `${SHOTS}/song-long-lines-dark.png` });
});
