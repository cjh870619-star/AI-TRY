// 기기 보정 e2e(개발팀 C 2차): 가짜 마이크 WAV(test/gen/eval-fixtures.ts 보정 시퀀스: 잡음 3초 → 4줄 각 2회)로
// 조용히 2초 → 개방현 4줄 → (가짜 마이크는 스피커 클릭을 못 들으므로 루프백 실패) → 탭(3차: D evaluateTapCalibration) → 저장 → 설정에 '보정됨'.
import { test, expect } from './fixtures.ts';

type Pg = import('@playwright/test').Page;

/** 설정 → 보정 시작 → 조용히·4줄 → 루프백 실패 → 탭 단계 */
async function toTapPhase(page: Pg, pref: 'auto' | 'tap' = 'auto') {
  await page.goto('./');
  await page.getByTestId('tab-settings').click();
  await expect(page.getByTestId('calib-group')).toHaveAttribute('data-state', 'none');
  await page.getByTestId('calib-open').click();
  if (pref === 'tap') await page.getByTestId('latency-method').getByRole('radio', { name: '탭으로 재기' }).click();
  await page.getByTestId('calib-start').click();
  await expect(page.getByTestId('calib-screen')).toHaveAttribute('data-phase', 'strings', { timeout: 10_000 });
  // '탭으로 재기'면 4줄이 끝나자마자 탭 단계로 넘어가 줄 칸이 사라지므로 마지막 줄은 단계로 확인
  for (let i = 0; i < (pref === 'tap' ? 3 : 4); i++) await expect(page.getByTestId(`calib-string-${i}`)).toHaveAttribute('data-done', '1', { timeout: 25_000 });
  await expect(page.getByTestId('calib-screen')).toHaveAttribute('data-phase', 'tap', { timeout: 30_000 });
}

/** 화면 탭: 클릭 i 시각 + offsets[i % n]초에 누르기. 측정이 끝나면(running 아님) 멈춤. 누른 횟수 반환 */
async function screenTaps(page: Pg, offsets: number[]): Promise<number> {
  return page.evaluate(async (offs) => {
    const d = (window as unknown as { __ukeDebug: { ctx: AudioContext; clickTimes: number[] } }).__ukeDebug;
    const pad = () => document.querySelector('[data-testid=tap-pad]');
    const running = () => document.querySelector('[data-testid=tap-panel]')?.getAttribute('data-tap-state') === 'running';
    let n = 0;
    for (let i = 0; i < d.clickTimes.length && running(); i++) {
      const t = d.clickTimes[i]! + offs[i % offs.length]!;
      // 확정되면 보정이 AudioContext를 닫아 시각이 멈추므로 측정이 끝났는지도 함께 본다
      await new Promise<void>((res) => { const f = () => (d.ctx.currentTime >= t || !running() ? res() : requestAnimationFrame(f)); f(); });
      const p = pad();
      if (!p || !running()) break;
      p.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      n++;
    }
    return n;
  }, offsets);
}

test('보정 3차: 탭은 두드림 소리(마이크)가 기본 → 멈추고 화면 누르기로 일정하게 → 8탭 이상에서 확정·저장', async ({ page }) => {
  test.setTimeout(120_000);
  await toTapPhase(page);
  const panel = page.getByTestId('tap-panel');
  await expect(panel).toHaveAttribute('data-tap-mode', 'mic');
  // 마이크 탭 경로(워커 온셋 → 화면): 가짜 마이크 WAV가 반복 재생되며 내는 줄 튕김을 두드림으로 받는다
  await page.getByTestId('tap-begin').click();
  await expect(page.getByTestId('tap-listen')).toBeVisible();
  await expect.poll(async () => Number(await panel.getAttribute('data-taps')), { timeout: 30_000 }).toBeGreaterThan(0);
  await page.getByTestId('tap-stop').click();
  await expect(panel).toHaveAttribute('data-tap-state', 'idle');
  await expect(panel).toHaveAttribute('data-retries', '0'); // 멈춤은 다시 횟수에 넣지 않음
  // 화면 누르기: 클릭 + 80ms(±4ms)
  await page.getByTestId('tap-mode').getByRole('radio', { name: '화면 누르기' }).click();
  await expect(panel).toHaveAttribute('data-tap-mode', 'screen');
  await page.getByTestId('tap-begin').click();
  const n = await screenTaps(page, [0.08, 0.084, 0.077, 0.081, 0.079, 0.083, 0.076, 0.08]);
  console.log('[calib] screen taps until ok', n);
  expect(n).toBeGreaterThanOrEqual(8);
  expect(n).toBeLessThan(32);
  await expect(page.getByTestId('calib-done')).toBeVisible({ timeout: 10_000 });
  const lat = Number((await page.getByTestId('calib-latency').textContent())!.replace('ms', ''));
  console.log('[calib] tap latency ms', lat);
  expect(lat).toBeGreaterThanOrEqual(60);
  expect(lat).toBeLessThanOrEqual(130);
  await page.getByTestId('calib-finish').click();
  await expect(page.getByTestId('calib-group')).toHaveAttribute('data-state', 'ok');
  const saved = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((res) => { const r = indexedDB.open('uke'); r.onsuccess = () => res(r.result); });
    const all = await new Promise<{ strings: { f0: number }[]; latencyMethod: string; noiseRmsDb: number; latencyTapSource?: string; latencyErrorMs?: number }[]>((res) => { const r = db.transaction('calibrations').objectStore('calibrations').getAll(); r.onsuccess = () => res(r.result); });
    db.close();
    return all.map((c) => ({ f0: c.strings.map((s) => Math.round(s.f0 * 10) / 10), m: c.latencyMethod, n: c.noiseRmsDb, src: c.latencyTapSource, err: c.latencyErrorMs }));
  });
  console.log('[calib] saved', JSON.stringify(saved));
  expect(saved.length).toBe(1);
  expect(saved[0]!.m).toBe('tap');
  expect(saved[0]!.src).toBe('screen');
  expect(saved[0]!.err).toBeLessThanOrEqual(15);
  const want = [392, 261.63, 329.63, 440];
  saved[0]!.f0.forEach((f, i) => expect(Math.abs(1200 * Math.log2(f / want[i]!))).toBeLessThan(5));
  // 튜너도 보정 잡음 바닥을 쓰고 여전히 동작(화면 열림)
  await page.getByTestId('tab-tuner').click();
  await expect(page.getByTestId('tuner-screen')).toBeVisible();
});

test('보정 3차: 들쭉날쭉한 탭 → 다시, 3번 연속 다시 → 루프백 다시·보정 없이 진행 선택 → 보정 없이 저장', async ({ page }) => {
  test.setTimeout(150_000);
  await toTapPhase(page, 'tap'); // 첫 화면에서 '탭으로 재기' → 루프백 없이 바로 탭 단계
  const panel = page.getByTestId('tap-panel');
  await page.getByTestId('tap-mode').getByRole('radio', { name: '화면 누르기' }).click();
  // ① 들쭉날쭉(클릭 + 20~300ms): 32탭을 다 눌러도 예상 오차가 15ms 아래로 안 내려감 → retry
  await page.getByTestId('tap-begin').click();
  const n1 = await screenTaps(page, [0.02, 0.28, 0.12, 0.22, 0.05, 0.3, 0.15, 0.09]);
  await expect(panel).toHaveAttribute('data-tap-state', 'retry', { timeout: 5_000 });
  await expect(page.getByTestId('tap-retry')).toContainText('고르지 않습니다');
  await expect(panel).toHaveAttribute('data-retries', '1');
  console.log('[calib] jittery taps', n1, '→', await page.getByTestId('tap-retry').textContent());
  await expect(page.getByTestId('tap-choice')).toHaveCount(0);
  // ②·③ 클릭보다 450ms 늦게(정상 범위 0~400ms 밖) → 8탭에서 바로 retry
  for (const k of [2, 3]) {
    await page.getByTestId('tap-again').click();
    await screenTaps(page, [0.45]);
    await expect(panel).toHaveAttribute('data-retries', String(k), { timeout: 5_000 });
    await expect(page.getByTestId('tap-retry')).toContainText('0~400ms');
  }
  await expect(page.getByTestId('tap-choice')).toBeVisible();
  // 루프백 다시 시도: 가짜 마이크는 클릭을 못 들으므로 다시 실패 → 탭 단계로 돌아와 선택지가 남음
  await page.getByTestId('tap-loopback').click();
  await expect(page.getByTestId('calib-screen')).toHaveAttribute('data-phase', 'latency');
  await expect(page.getByTestId('calib-screen')).toHaveAttribute('data-phase', 'tap', { timeout: 15_000 });
  await expect(page.getByTestId('tap-choice')).toBeVisible();
  await page.getByTestId('tap-skip').click();
  await expect(page.getByTestId('calib-done')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('calib-done')).toContainText('재지 않음');
  const saved = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((res) => { const r = indexedDB.open('uke'); r.onsuccess = () => res(r.result); });
    const all = await new Promise<{ latencyMethod: string; latencyMs: number }[]>((res) => { const r = db.transaction('calibrations').objectStore('calibrations').getAll(); r.onsuccess = () => res(r.result); });
    db.close();
    return all.map((c) => ({ m: c.latencyMethod, l: c.latencyMs }));
  });
  expect(saved).toEqual([{ m: 'none', l: 0 }]);
});

const b64url = (b: Buffer) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
import { deflateRawSync } from 'node:zlib';
const hashOf = (p: object) => '#import=' + b64url(deflateRawSync(Buffer.from(JSON.stringify(p), 'utf8')));

for (const [a4, ok] of [[440, true], [445, false]] as const) {
  test(`연습 전 줄 점검(기준음 ${a4} Hz): ${ok ? '통과 → 연습 시작 버튼' : '±15센트 밖 → 튜너 열기·그냥 시작'}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto('./');
    if (a4 !== 440) {
      await page.getByTestId('tab-settings').click();
      for (let i = 0; i < a4 - 440; i++) await page.getByRole('button', { name: '기준음 올리기' }).click();
      await expect(page.getByTestId('set-a4-value')).toHaveText(String(a4));
    }
    await page.evaluate((h) => { location.hash = h; }, hashOf({ v: 1, url: '', title: '가짜 점검곡', text: '[C:4]가나 [G7:4]다라\n' }));
    await page.getByTestId('import-save').click();
    await page.getByTestId('practice-start').click();
    await page.getByTestId('skip-calib').click();
    await page.getByTestId('practice-go').click();
    const tc = page.getByTestId('tune-check');
    await expect(tc).toHaveAttribute('data-done', '1', { timeout: 30_000 });
    const cells = await page.locator('[data-testid^=tune-] .lb').allTextContents();
    console.log(`[tune ${a4}]`, cells.join(' '));
    if (ok) {
      await expect(tc).toHaveAttribute('data-ok', '1');
      await expect(page.getByTestId('tune-go')).toBeVisible();
    } else {
      await expect(page.getByTestId('tune-off')).toBeVisible();
      await page.getByTestId('tune-anyway').click();
      await expect(page.getByTestId('practice-go')).toHaveText(/^시작$/);
      await page.getByTestId('practice-go').click();
      await expect(page.getByTestId('practice-run')).toBeVisible();
      await page.getByTestId('practice-stop').click();
    }
  });
}
