import { test, expect } from './fixtures.ts';

test('fake mic A4+7 cents -> string A, +7 ±3 cents', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith('http://127.0.0.1:4173/')) external.push(r.url()); });
  await page.goto('./');
  await page.getByTestId('start').click();
  await expect(page.getByTestId('tuner-status')).not.toHaveAttribute('data-status', 'none', { timeout: 15_000 });

  // sample the display for ~3 s (covers a loop of the 3 s fixture)
  const samples: { note: string; cents: number; status: string }[] = [];
  for (let i = 0; i < 30; i++) {
    const s = await page.evaluate(() => ({
      note: document.querySelector('[data-testid=tuner-note]')?.firstChild?.textContent ?? '',
      cents: Number(document.querySelector('[data-testid=tuner-cents]')?.getAttribute('data-cents')),
      text: document.querySelector('[data-testid=tuner-cents]')?.textContent ?? '',
      status: document.querySelector('[data-testid=tuner-status]')?.getAttribute('data-status') ?? '',
    }));
    if (s.status !== 'none') samples.push(s);
    await page.waitForTimeout(100);
  }
  console.log('samples', samples.length, 'cents min/max', Math.min(...samples.map((s) => s.cents)).toFixed(2), Math.max(...samples.map((s) => s.cents)).toFixed(2));
  expect(samples.length).toBeGreaterThan(20);
  for (const s of samples) {
    expect(s.note).toBe('A');
    expect(Math.abs(s.cents - 7)).toBeLessThanOrEqual(3);
  }
  await expect(page.getByTestId('string-1')).toHaveClass(/on/);
  const text = await page.getByTestId('tuner-cents').textContent();
  expect(text).toMatch(/^\+(4|5|6|7|8|9|10)센트$/);
  expect(external).toEqual([]);
});

test('microphone denied -> guidance card with retry', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('denied', 'NotAllowedError'));
  });
  await page.goto('./');
  await page.getByTestId('start').click();
  await expect(page.getByTestId('card-denied')).toBeVisible();
  await expect(page.getByRole('button', { name: '다시 시도' })).toBeVisible();
});

test('suspended audio context -> tap to restart card, tap resumes', async ({ page }) => {
  await page.addInitScript(() => {
    const Orig = window.AudioContext;
    const list: AudioContext[] = [];
    (window as unknown as { __ctx: AudioContext[] }).__ctx = list;
    window.AudioContext = class extends Orig {
      constructor(o?: AudioContextOptions) { super(o); list.push(this); }
    };
  });
  await page.goto('./');
  await page.getByTestId('start').click();
  await expect(page.getByTestId('tuner-status')).not.toHaveAttribute('data-status', 'none', { timeout: 15_000 });
  // simulate an iOS-style suspension
  await page.evaluate(async () => {
    const ctxs = (window as unknown as { __ctx?: AudioContext[] }).__ctx ?? [];
    for (const c of ctxs) await c.suspend();
  });
  await expect(page.getByTestId('card-suspended')).toBeVisible();
  await page.getByTestId('card-suspended').click();
  await expect(page.getByTestId('card-suspended')).toBeHidden();
  await expect(page.getByTestId('tuner-status')).not.toHaveAttribute('data-status', 'none', { timeout: 15_000 });
});
