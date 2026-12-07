import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Use Playwright's bundled Chromium if installed; otherwise a system Chrome (CHROME_PATH or /usr/bin/google-chrome).
const systemChrome = process.env.CHROME_PATH ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
const fx = (name: string) => fileURLToPath(new URL(`./test/fixtures/${name}`, import.meta.url));

// 가짜 마이크 WAV는 브라우저 실행 단위로 정해지므로 WAV마다 프로젝트를 나눈다.
// 보정·연습 WAV는 '%noloop'로 한 번만 재생(스트림을 열 때 파일 처음부터 시작 → 시간축이 정해짐).
function chrome(wav: string) {
  return {
    ...devices['Desktop Chrome'],
    launchOptions: {
      executablePath: process.env.PW_BUNDLED ? undefined : systemChrome,
      args: [
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        `--use-file-for-fake-audio-capture=${wav}`,
        '--autoplay-policy=no-user-gesture-required',
      ],
    },
  };
}

export default defineConfig({
  testDir: 'test/e2e',
  timeout: 60_000,
  retries: 0,
  // 시간에 민감한 시험(반주 실시간 예약, 연습 판정)이 여러 브라우저를 동시에 돌릴 때 CPU 경합으로 늦어지므로 한 번에 하나씩
  workers: 1,
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:4173/', trace: 'off' },
  webServer: {
    command: 'npm run build && npm run preview -- --host 127.0.0.1',
    url: 'http://127.0.0.1:4173/',
    reuseExistingServer: false,
    timeout: 120_000,
  },
  projects: [
    { name: 'chromium', testIgnore: /(calib|practice|chords|chords-tuning)\.spec\.ts/, use: chrome(process.env.FAKE_WAV ?? fx('a4_plus7c_48k.wav')) },
    { name: 'calib', testMatch: /calib\.spec\.ts/, use: chrome(fx('calib_seq_48k.wav')) },
    { name: 'practice', testMatch: /practice\.spec\.ts/, use: chrome(fx('practice_seq_48k.wav') + '%noloop') },
    // 코드 탭(개발팀 F): 로우G C 스트럼 3번(정상 / C줄 막힘 / E줄 막힘), 마이크를 열 때 파일 처음부터 한 번만
    { name: 'chords', testMatch: /\/chords\.spec\.ts/, use: chrome(fx('chordcheck_c_lowg_48k.wav') + '%noloop') },
    // 튜닝 의심(재작업 중4): 표준 튜닝 악기 C 스트럼 2번, 앱 설정은 로우G
    { name: 'chords-tuning', testMatch: /chords-tuning\.spec\.ts/, use: chrome(fx('chordcheck_c_std_48k.wav') + '%noloop') },
    // 코드 전환 연습(4차 U1, 개발팀 H): C↔Am 60 BPM 연주(결함 3가지), 시험대 화면을 vite 개발 서버로 직접 띄움(drill.spec.ts)
    { name: 'drill', testMatch: /\/drill\.spec\.ts/, use: chrome(fx('drill_c_am_60_48k.wav') + '%noloop') },
  ],
});
