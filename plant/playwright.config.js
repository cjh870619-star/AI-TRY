import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';

// CHROME_PATH 또는 시스템 Chrome이 있으면 그것을, 없으면 Playwright 기본 Chromium(npx playwright install chromium)을 쓴다.
const chrome = process.env.CHROME_PATH || (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    launchOptions: chrome ? { executablePath: chrome } : {},
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
    serviceWorkers: 'allow',
  },
  webServer: [
    { command: 'node scripts/serve.mjs 4173 /plant-note/', url: 'http://127.0.0.1:4173/plant-note/', reuseExistingServer: true },
    // 개발 서버: 가짜 키를 넣어 '전송 본문' 검사(보안 S1 T3)에 씀. 실제 요청은 테스트에서 모두 가로채 끊거나 꾸민 응답을 줌
    { command: 'npx vite --port 5173 --strictPort', url: 'http://127.0.0.1:5173/', reuseExistingServer: false, env: { VITE_PLANTNET_API_KEY: 'E2E-FAKE-KEY' } },
  ],
});
