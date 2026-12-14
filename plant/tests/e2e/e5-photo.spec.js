// E5 사진 처리 — 실제 브라우저 canvas로: EXIF·GPS 제거, 세로 사진 방향, 크기 기준, 읽을 수 없는 파일
import { test, expect } from '@playwright/test';

const PAGE = 'http://127.0.0.1:5173/tests/browser/photo.html';
const FX = '/tests/fixtures/';

test('EXIF(GPS·방향 6) 사진 → 출력 3종 모두 EXIF·GPS 없음, 세로로 바로 섬', async ({ page }) => {
  await page.goto(PAGE);
  await page.waitForFunction(() => window.ready);
  const r = await page.evaluate((u) => window.runPhoto(u), FX + 'exif-gps-orient6.jpg');
  expect(r.src.exif).toBe(true); // 원본에는 EXIF 있음
  for (const k of ['identify', 'main', 'thumb']) {
    expect(r[k].exif, `${k} EXIF`).toBe(false);
    expect(r[k].gps, `${k} GPS`).toBe(false);
    expect(r[k].type).toBe('image/jpeg');
    expect(r[k].h, `${k} 세로`).toBeGreaterThan(r[k].w);
  }
  // 원본 400×200(왼쪽 빨강·오른쪽 파랑) + 방향 6(시계 90°) → 200×400, 위쪽 빨강·아래쪽 파랑
  expect(r.main).toMatchObject({ w: 200, h: 400 });
  expect(r.main.top[0]).toBeGreaterThan(150);
  expect(r.main.top[2]).toBeLessThan(100);
  expect(r.main.bottom[2]).toBeGreaterThan(150);
  expect(r.main.bottom[0]).toBeLessThan(100);
});

test('작은 사진(짧은 변 1200)은 확대하지 않음', async ({ page }) => {
  await page.goto(PAGE);
  await page.waitForFunction(() => window.ready);
  const r = await page.evaluate((u) => window.runPhoto(u), FX + 'plant-1600x1200.jpg');
  // 픽스처는 방향 6 → 세로 1200×1600, 짧은 변 1200 < 1280 → 확대 안 함
  expect(r.identify).toMatchObject({ w: 1200, h: 1600 });
  expect(r.main).toMatchObject({ w: 1200, h: 1600 });
  expect(r.thumb).toMatchObject({ w: 240, h: 320 });
});

test('이미지가 아닌 파일 → unreadable', async ({ page }) => {
  await page.goto(PAGE);
  await page.waitForFunction(() => window.ready);
  expect(await page.evaluate((u) => window.runBad(u), FX + 'not-image.jpg')).toBe('unreadable');
});

test('큰 사진 4032×3024 → 판별·저장 1707×1280, 썸네일 320×240', async ({ page }) => {
  await page.goto(PAGE);
  await page.waitForFunction(() => window.ready);
  const r = await page.evaluate((u) => window.runPhoto(u), FX + 'big-4032x3024.jpg');
  expect(r.identify).toMatchObject({ w: 1707, h: 1280 });
  expect(r.main).toMatchObject({ w: 1707, h: 1280 });
  expect(r.thumb).toMatchObject({ w: 320, h: 240 });
});
