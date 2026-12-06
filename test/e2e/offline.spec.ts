import { test, expect } from './fixtures.ts';

test('app shell loads, service worker caches it, offline reload still shows the app', async ({ page, context }) => {
  await page.goto('./');
  await expect(page.getByTestId('tuner-screen')).toBeVisible();
  // wait until the service worker is active and controls the page
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('tuner-screen')).toBeVisible();
  await expect(page.getByRole('heading', { name: '튜너' })).toBeVisible();
  const manifest = await page.evaluate(() => document.querySelector('link[rel=manifest]')?.getAttribute('href'));
  expect(manifest).toBeTruthy();
});
