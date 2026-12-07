// 4차 U4 구간 반복 e2e: 악보에서 구간 선택(저장·새로고침 후 유지) → 반주가 구간만 반복(실시간 AudioContext, 늦은 예약 0)
// → 구간 연습 결과·기록에 구간 표시. 가짜 마이크(a4 사인파)라 판정 값은 보지 않고 흐름·표시·저장 형식만 본다.
// SHOTS_J=1 이면 390px 라이트·다크 스크린샷을 /home/claude/team/ukulele-app/16_shots_J/ 에 남긴다.
import { type Page } from '@playwright/test';
import { test, expect } from './fixtures.ts';
import { deflateRawSync } from 'node:zlib';

const b64url = (b: Buffer) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hashOf = (p: object) => '#import=' + b64url(deflateRawSync(Buffer.from(JSON.stringify(p), 'utf8')));
const SHOTS = process.env.SHOTS_J ? '/home/claude/team/ukulele-app/16_shots_J/' : '';

const TEXT = ['{title: 가짜 구간곡}', '{tempo: 160}', '{comment: 1절}', '[C:4]가나다 [Am:4]라마바', '[F:4]사아자 [G7:4]차카타', '[C:4]파하 [Dm:2]가나 [G7:2]다라'].join('\n') + '\n';

async function openSong(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./' + hashOf({ v: 1, url: '', title: '가짜 구간곡', text: TEXT }));
  await page.getByTestId('import-save').click();
  await expect(page.getByTestId('song-screen')).toBeVisible();
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${SHOTS}${name}-${scheme}.png` });
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

async function pickRange(page: Page, a: number, b: number) {
  await page.getByTestId('range-btn').click();
  await expect(page.getByTestId('range-panel')).toBeVisible();
  await page.getByTestId(`range-bar-${a}`).click();
  await page.getByTestId(`range-bar-${b}`).click();
  await expect(page.getByTestId('range-panel')).toHaveCount(0);
}

test('구간 선택: 마디 번호 표시 → 시작·끝 탭 → 강조, 새로고침 뒤에도 유지, 해제', async ({ page }) => {
  await openSong(page);
  await page.getByTestId('range-btn').click();
  const bars = page.locator('[data-testid^="range-bar-"]');
  await expect(bars).toHaveCount(6);
  await expect(page.locator('[data-testid=sheet] .rg-no').first()).toBeVisible();
  // 터치 영역 44pt 이상
  const small = await page.getByTestId('range-panel').evaluate((el) => [...el.querySelectorAll('button')].map((b) => b.getBoundingClientRect()).filter((r) => r.width < 44 || r.height < 44).length);
  expect(small).toBe(0);
  await page.getByTestId('range-bar-2').click();
  await expect(page.getByTestId('range-say')).toContainText('끝 마디');
  await shot(page, '1-range-select');
  await page.getByTestId('range-bar-3').click();
  await expect(page.getByTestId('range-btn')).toContainText('구간 2~3마디');
  await expect(page.locator('[data-testid=sheet] .cw.rg-in b')).toHaveText(['Am', 'F']);
  await expect(page.getByTestId('pb-loop')).toHaveText('구간 2~3마디 반복');
  await page.reload();
  await page.getByTestId('tab-library').click();
  await page.locator('[data-testid=song-row]', { hasText: '가짜 구간곡' }).first().click();
  await expect(page.getByTestId('range-btn')).toContainText('구간 2~3마디');
  await page.getByTestId('range-clear').click();
  await expect(page.getByTestId('range-btn')).toHaveText('구간');
  await expect(page.locator('[data-testid=sheet] .cw.rg-in')).toHaveCount(0);
  await expect(page.getByTestId('pb-loop')).toHaveCount(0);
});

test('반주 구간 반복: 실시간 재생에서 2~3마디만 되풀이(3바퀴 이상), 늦은 예약 0', async ({ page }) => {
  await openSong(page);
  await pickRange(page, 2, 3);
  const bar = page.getByTestId('playback-bar');
  await expect(page.getByTestId('pb-sub')).toContainText('마디 2/6');
  await page.evaluate(() => {
    const w = window as unknown as { __bars: number[] };
    w.__bars = [];
    const el = document.querySelector('[data-testid=pb-sub]')!;
    new MutationObserver(() => {
      const m = /마디 (\d+)\//.exec(el.textContent ?? '');
      if (m && w.__bars[w.__bars.length - 1] !== Number(m[1])) w.__bars.push(Number(m[1]));
    }).observe(el, { subtree: true, characterData: true, childList: true });
  });
  await bar.getByRole('button', { name: '재생' }).click();
  await expect(bar).toHaveAttribute('data-status', 'playing');
  // 품질검수 하12: 시간이 아니라 상태로 기다린다 — 구간 끝(3마디)→처음(2마디) 되돌아감이 2번 나올 때까지(160 BPM 한 바퀴 3초)
  const wrapsNow = () => page.evaluate(() => { const s = (window as unknown as { __bars: number[] }).__bars; return s.filter((b, i) => i > 0 && b === 2 && s[i - 1] === 3).length; });
  await expect.poll(wrapsNow, { timeout: 60_000 }).toBeGreaterThanOrEqual(2);
  await expect(page.locator('[data-testid=sheet] .ln.now')).toHaveCount(1);
  await shot(page, '2-range-playing');
  const seen = await page.evaluate(() => (window as unknown as { __bars: number[] }).__bars);
  const late = Number(await bar.getAttribute('data-late'));
  console.log(`[range] 마디 표시 순서 ${seen.join(',')}, 늦은 예약 ${late}, 예약 ${await bar.getAttribute('data-scheduled')}`);
  expect(new Set(seen)).toEqual(new Set([2, 3]));
  const wraps = seen.filter((b, i) => i > 0 && b === 2 && seen[i - 1] === 3).length;
  expect(wraps).toBeGreaterThanOrEqual(2);
  expect(await bar.getAttribute('data-status')).toBe('playing'); // 끝나지 않음
  expect(late).toBe(0);
  await bar.getByRole('button', { name: '펼치기' }).click();
  await expect(page.getByTestId('pb-sheet')).toContainText('구간 2~3마디 반복');
  await shot(page, '3-range-playing-sheet');
  await page.getByTestId('pb-sheet').getByRole('button', { name: '일시정지' }).click();
  await expect(bar).toHaveAttribute('data-status', 'paused');
  // 다시 재생해도 구간 안
  const sub = await page.getByTestId('pb-sub').textContent();
  expect(sub).toMatch(/마디 [23]\/6/);
});

test('구간 연습: 준비 화면에 구간·반복 횟수(기본 2) → 결과에 구간 표시, 기록에 kind·durationSec·range', async ({ page }) => {
  test.setTimeout(150_000);
  await openSong(page);
  await pickRange(page, 3, 3);
  await page.getByTestId('practice-start').click();
  await page.getByTestId('skip-calib').click();
  await expect(page.getByTestId('practice-range')).toContainText('구간 3마디 반복');
  await expect(page.getByTestId('practice-repeats-value')).toHaveText('2');
  await page.getByRole('button', { name: '반복 줄이기' }).click();
  await expect(page.getByTestId('practice-repeats-value')).toHaveText('1');
  await page.getByTestId('tune-option').getByRole('radio', { name: '건너뛰기' }).click();
  await shot(page, '4-range-practice-setup');
  await page.getByTestId('practice-go').click();
  await expect(page.getByTestId('practice-run')).toBeVisible();
  await expect(page.getByTestId('run-lap')).toHaveText('구간 3마디 · 1/1회');
  // 품질검수 하12: 다른 작업과 CPU를 나눠 쓰면 워커 판정이 늦다 → 마지막 박(3)까지 진행한 상태를 먼저 보고, 결과는 넉넉히 기다린다
  await expect.poll(async () => Number(await page.getByTestId('practice-run').getAttribute('data-beat', { timeout: 1_000 }).catch(() => '99')), { timeout: 60_000 }).toBeGreaterThanOrEqual(3);
  await expect(page.getByTestId('practice-result')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('res-range')).toContainText('구간 3마디');
  await expect(page.getByTestId('res-range')).toContainText('1회 반복');
  await expect(page.getByTestId('res-bars').locator('button')).toHaveCount(1);
  await expect(page.getByTestId('res-bars').locator('button .bn')).toHaveText('3마디');
  // 박별 판정: 3마디(F) 4박만
  const det = await page.getByTestId('res-detail').locator('li').allTextContents();
  expect(det).toHaveLength(4);
  for (const d of det) expect(d).toMatch(/^3마디 [1-4]박 F/);
  await expect(page.getByTestId('practice-result')).toHaveAttribute('data-saved', '1');
  await shot(page, '5-range-result');
  const rec = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((res) => { const r = indexedDB.open('uke'); r.onsuccess = () => res(r.result); });
    const all = await new Promise<{ kind?: string; durationSec?: number; range?: number[]; events: unknown[] }[]>((res) => { const r = db.transaction('sessions').objectStore('sessions').getAll(); r.onsuccess = () => res(r.result); });
    db.close();
    return all.map((s) => ({ kind: s.kind, durationSec: s.durationSec, range: s.range, n: s.events.length }));
  });
  console.log('[range] 저장 기록', JSON.stringify(rec));
  expect(rec).toHaveLength(1);
  expect(rec[0]).toMatchObject({ kind: 'song', range: [3, 3], n: 4 });
  expect(rec[0]!.durationSec).toBe(2); // 품질검수 하10: 4박 × 0.5초(120 BPM), 카운트인 4박은 빠짐(전환 연습과 같은 기준)
});
