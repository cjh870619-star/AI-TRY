// 연습 기록 화면 e2e(개발팀 I, 4차 U2). 시간대 Asia/Seoul, 시계 2026. 12. 9.(수) 20:00 고정.
// 시험 데이터는 기존 e2e처럼 IndexedDB 'uke'의 sessions 저장소에 직접 넣고 새로 고친다.
// SHOTS_DIR 환경 변수가 있으면 390px 캡처(라이트·다크)를 남긴다.
import { type Page } from '@playwright/test';
import { test, expect } from './fixtures.ts';

test.use({ timezoneId: 'Asia/Seoul', viewport: { width: 390, height: 844 } });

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

/** 조작 요소 44pt 이상(세그먼트 칸은 기존 규칙 예외) */
async function expectHit44(page: Page) {
  const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('button, input')]
    .filter((e) => e.offsetParent !== null && !e.closest('.seg'))
    .map((e) => ({ t: (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 20), h: e.getBoundingClientRect().height, w: e.getBoundingClientRect().width }))
    .filter((r) => r.h < 44 || r.w < 44));
  expect(small, '44pt 미만 조작 요소').toEqual([]);
}

const NOW = new Date('2026-12-09T20:00:00+09:00');
const at = (iso: string) => new Date(`${iso}+09:00`).getTime();

async function seed(page: Page, sessions: unknown[]) {
  await page.evaluate(async (list) => {
    const db = await new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open('uke'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    await new Promise<void>((res, rej) => {
      const tx = db.transaction('sessions', 'readwrite');
      for (const s of list) tx.objectStore('sessions').put(s);
      tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error);
    });
    db.close();
  }, sessions);
}

const ev = (expected: string, chord: string, extra: Record<string, unknown> = {}) => ({
  bar: 0, beat: 0, expected, chord, chordScore: 0.9, strings: ['ok', 'ok', 'ok', 'ok'], stringConf: [1, 1, 1, 1], onsetOffsetMs: 0, timing: 'ok', ...extra,
});
const base = { bpm: 80, calibrationId: 'c', tuning: 'standard' };
const SESSIONS = [
  // 오늘(수) 아리랑 5분, F를 6번 중 4번 틀림
  { ...base, id: 'h1', songId: 'builtin-arirang', kind: 'song', durationSec: 300, startedAt: at('2026-12-09T09:00:00'),
    events: [...Array.from({ length: 2 }, () => ev('F', 'match')), ...Array.from({ length: 4 }, () => ev('F', 'mismatch')), ev('C', 'match', { timing: 'late' })],
    summary: { chordMatchRate: 3 / 7, timingOkRate: 6 / 7, mutedByString: [0, 3, 0, 0] } },
  // 어제(화) 23:59 이전 기록(durationSec 없음): 32박 ÷ 80 BPM × 60 = 24초
  { ...base, id: 'h2', songId: 'builtin-twinkle', startedAt: at('2026-12-08T23:59:00'),
    events: Array.from({ length: 32 }, () => ev('C', 'match')), summary: { chordMatchRate: 1, timingOkRate: 1, mutedByString: [0, 0, 1, 0] } },
  // 지난주 일요일 전환 연습(이번 주 합계에서 빠짐, 주 연속은 지난주부터 2주째)
  { ...base, id: 'h3', songId: 'drill:C|Am', kind: 'drill', durationSec: 60, bpm: 60, startedAt: at('2026-12-06T10:00:00'),
    events: [ev('C', 'match'), ev('Am', 'match')], summary: { chordMatchRate: 1, timingOkRate: 0.5, mutedByString: [0, 0, 0, 0] } },
];

async function openApp(page: Page) {
  await page.clock.setFixedTime(NOW);
  await page.goto('./');
  await expect(page.locator('.app')).toHaveAttribute('data-ready', '1');
}

test('기록 없음 → 라이브러리 [연습 기록] → 빈 상태 → 뒤로', async ({ page }) => {
  await openApp(page);
  await page.getByTestId('tab-library').click();
  await page.getByTestId('open-history').click();
  await expect(page.getByTestId('history-empty')).toContainText('아직 연습 기록이 없습니다');
  await expectHit44(page);
  await shot(page, 'history_empty');
  await page.getByTestId('back').click();
  await expect(page.getByTestId('library-screen')).toBeVisible();
});

test('기록 화면: 주 연속·함께한 날·이번 주·7일 막대·자주 틀린 코드·안 울린 줄 → 곡 열기 → 항목 삭제(확인 1회)', async ({ page }) => {
  await openApp(page);
  await seed(page, SESSIONS);
  await page.reload();
  await expect(page.locator('.app')).toHaveAttribute('data-ready', '1');
  await page.getByTestId('tab-library').click();
  await page.getByTestId('open-history').click();

  // 리텐션 1차 ①②: 일 단위 연속 대신 'N주째', 함께한 날 총 N일
  await expect(page.getByTestId('history-streak')).toContainText('2주째');
  await expect(page.getByTestId('history-streak')).not.toContainText('연속');
  await expect(page.getByTestId('history-total')).toHaveText('우쿨렐레와 함께한 날 총 3일 · 2026. 12. 6.부터');
  await expect(page.getByTestId('history-week')).toContainText('2일');
  await expect(page.getByTestId('history-week')).toContainText('총 5분');
  const bars = page.getByTestId('history-bars').locator('li');
  await expect(bars).toHaveCount(7);
  expect(await bars.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))).toEqual([
    '3일 목요일 0분', '4일 금요일 0분', '5일 토요일 0분', '6일 일요일 1분', '7일 월요일 0분', '8일 화요일 1분 미만', '9일 수요일 5분',
  ]);
  // 재작업 중1: 1분 미만 연습한 날(24초 추정)도 막대가 보이고 '<1'
  await expect(bars.nth(5).locator('.v')).toHaveText('<1');
  await expect(bars.nth(5)).toHaveClass(/played/);
  await expect(page.getByTestId('history-week')).toContainText('총 5분 24초');
  await expect(page.getByTestId('history-weak-chords').locator('li')).toHaveCount(1);
  await expect(page.getByTestId('history-weak-chords')).toContainText('6번 중 4번 틀림');
  await expect(page.getByTestId('history-weak-strings').locator('li').first()).toContainText('C줄(3번)');
  const items = page.getByTestId('history-item');
  await expect(items.locator('.t')).toHaveText(['아리랑', 'Twinkle, Twinkle, Little Star', '전환 연습 C↔Am']);
  await expect(items.nth(0).locator('.s')).toHaveText('12. 9.(수) 09:00');
  await expect(items.nth(1).locator('.s')).toHaveText('12. 8.(화) 23:59');
  await expect(items.nth(0).locator('.hist-pct')).toContainText('43%');
  await expect(items.nth(0).locator('.hist-pct')).toContainText('86%');
  await expect(page.getByTestId('history-estimate-note')).toHaveText('이전 기록은 추정치 포함');
  await expectHit44(page);
  await shot(page, 'history');

  // 곡 기록을 누르면 그 곡 악보
  await items.nth(0).locator('.row-main').click();
  await expect(page.getByTestId('song-title')).toHaveText('아리랑');
  // 재작업 하8: 기록에서 연 곡의 뒤로 단추는 '연습 기록'(J의 backLabel), 누르면 기록 화면
  await expect(page.getByTestId('back')).toHaveText('연습 기록');
  await page.getByTestId('back').click();
  await expect(page.getByTestId('history-screen')).toBeVisible();

  // 삭제: 확인 1회
  await page.getByTestId('history-item').nth(1).getByTestId('history-delete').click();
  await expect(page.getByTestId('history-delete-dialog')).toContainText('Twinkle');
  await page.getByTestId('history-confirm-delete').click();
  await expect(page.getByTestId('history-item').locator('.t')).toHaveText(['아리랑', '전환 연습 C↔Am']);
  // 추정 기록이 사라지면 안내도 사라지고, 어제가 비어도 주 연속은 그대로(하루 빠져도 안 끊김), 함께한 날은 2일
  await expect(page.getByTestId('history-estimate-note')).toHaveCount(0);
  await expect(page.getByTestId('history-streak')).toContainText('2주째');
  await expect(page.getByTestId('history-total')).toContainText('총 2일');
  await page.reload();
  await expect(page.locator('.app')).toHaveAttribute('data-ready', '1');
  const left = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((res) => { const r = indexedDB.open('uke'); r.onsuccess = () => res(r.result); });
    const all = await new Promise<{ id: string }[]>((res) => { const r = db.transaction('sessions').objectStore('sessions').getAll(); r.onsuccess = () => res(r.result); });
    db.close();
    return all.map((s) => s.id).sort();
  });
  expect(left).toEqual(['h1', 'h3']);
});

test('전환 연습 기록을 누르면 그 짝으로 전환 연습 화면(화면이 있을 때), 없으면 누를 수 없음', async ({ page }) => {
  await openApp(page);
  await seed(page, [SESSIONS[2]]);
  await page.reload();
  await expect(page.locator('.app')).toHaveAttribute('data-ready', '1');
  await page.getByTestId('tab-chords').click();
  const hasDrill = (await page.getByTestId('drill-card').count()) > 0;
  await page.getByTestId('tab-library').click();
  await page.getByTestId('open-history').click();
  const item = page.getByTestId('history-item').first();
  await expect(item).toHaveAttribute('data-kind', 'drill');
  if (!hasDrill) {
    await expect(item.locator('button.row-main')).toHaveCount(0);
    return;
  }
  await item.locator('button.row-main').click();
  await expect(page.getByTestId('history-screen')).toHaveCount(0);
  // H의 설정 화면이 initial 짝(C, Am)으로 열린다(H의 drill-pair data-pair)
  await expect(page.getByTestId('drill-pair')).toHaveAttribute('data-pair', 'C|Am');
  // 뒤로 → 기록 화면(다시 읽음)
  await page.getByRole('button', { name: '뒤로' }).first().click();
  await expect(page.getByTestId('history-screen')).toBeVisible();
  await expect(page.getByTestId('history-item')).toHaveCount(1);
});

test('재작업 중1: 실제 앱에서 30초 전환 연습을 28박(60 BPM)에서 그만 → 기록 화면 \'1분 미만\'·오늘 막대 <1', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => ({ released: false, release: async () => {}, addEventListener() {} }) } });
  });
  await page.goto('./');
  await expect(page.locator('.app')).toHaveAttribute('data-ready', '1');
  await page.getByTestId('tab-chords').click();
  test.skip((await page.getByTestId('drill-card').count()) === 0, '전환 연습 화면 없음');
  await page.getByTestId('drill-card').click();
  await page.getByTestId('drill-time').getByRole('radio', { name: '30초' }).click();
  if (await page.getByTestId('drill-skip-calib').count()) await page.getByTestId('drill-skip-calib').click();
  await page.getByTestId('drill-go').click();
  await expect(page.getByTestId('drill-run')).toBeVisible();
  await expect.poll(async () => Number(await page.getByTestId('drill-run').getAttribute('data-beat')), { timeout: 45_000, intervals: [200] }).toBeGreaterThanOrEqual(28);
  await page.getByTestId('drill-stop').click();
  await expect(page.getByTestId('drill-result')).toHaveAttribute('data-saved', '1');
  const sec = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((res) => { const r = indexedDB.open('uke'); r.onsuccess = () => res(r.result); });
    const all = await new Promise<{ durationSec?: number; kind?: string }[]>((res) => { const r = db.transaction('sessions').objectStore('sessions').getAll(); r.onsuccess = () => res(r.result); });
    db.close();
    return all.map((x) => [x.kind, x.durationSec]);
  });
  expect(sec).toHaveLength(1);
  expect(sec[0]![0]).toBe('drill');
  expect(sec[0]![1] as number).toBeGreaterThan(20);
  expect(sec[0]![1] as number).toBeLessThan(60);
  await page.getByRole('button', { name: '뒤로' }).first().click();
  await page.getByTestId('tab-library').click();
  await page.getByTestId('open-history').click();
  await expect(page.getByTestId('history-week')).toContainText('총 1분 미만');
  const today = page.getByTestId('history-bars').locator('li').nth(6);
  await expect(today.locator('.v')).toHaveText('<1');
  await expect(today).toHaveAttribute('aria-label', /1분 미만$/);
  await expect(page.getByTestId('history-item').locator('.t')).toHaveText(['전환 연습 C↔Am']);
  await shot(page, 'history_28s');
});
