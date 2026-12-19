// 코드 탭 e2e(개발팀 F, 13c U5). 가짜 마이크 WAV: test/gen/make-fixtures.ts chordCheckSequence
// (로우G C 다운 스트럼 3번: 1.5초 정상 / 3.3초 C줄(3번) 막힘 / 5.1초 E줄(2번) 막힘, '%noloop'로 마이크를 열 때 처음부터 한 번).
// SHOTS_DIR 환경 변수가 있으면 390px 캡처를 그 폴더에 남긴다(시안 대조용).
import { type Page } from '@playwright/test';
import { test, expect } from './fixtures.ts';
import { chordHowTo } from '../../src/music/howto.ts';
import { bestShape } from '../../src/music/index.ts';

const SHOTS = process.env.SHOTS_DIR;
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  // 전체 페이지 캡처에서 아래 고정 단추가 중간에 찍히지 않게(시안 frame과 같은 처리) 캡처 때만 고정을 푼다
  await page.evaluate(() => document.querySelectorAll<HTMLElement>('.bottom-cta, .tabbar').forEach((e) => { e.style.position = 'static'; }));
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

/** 조작 요소 44pt 이상(세그먼트 칸은 기존 규칙: 칸 40 + 바깥 여백 3 = 터치 46) */
async function expectHit44(page: Page) {
  const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('button, input')]
    .filter((e) => e.offsetParent !== null && !e.closest('.seg'))
    .map((e) => ({ t: (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 20), h: e.getBoundingClientRect().height, w: e.getBoundingClientRect().width }))
    .filter((r) => r.h < 44 || r.w < 44));
  expect(small, '44pt 미만 조작 요소').toEqual([]);
}

async function open(page: Page, opts: { lowG?: boolean } = {}) {
  if (SHOTS) await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  await expect(page.locator('.app')).toHaveAttribute('data-ready', '1');
  if (opts.lowG) {
    await page.getByTestId('tab-settings').click();
    await page.getByTestId('set-tuning').getByRole('radio', { name: '로우 G' }).click();
    await expect(page.locator('.app')).toHaveAttribute('data-pending', '0');
  }
}

test('코드 탭 → 목록 → C 상세(설명 문장) → 확인 시작 → 가짜 마이크로 결과(맞음 → 줄 안 울림 → 반복)', async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => { (window as unknown as { __ukeE2E: object }).__ukeE2E = {}; });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => ({ released: false, release: async () => {}, addEventListener() {} }) } });
  });
  await open(page, { lowG: true });
  // 탭 순서: 튜너 · 라이브러리 · 코드 · 설정
  await expect(page.locator('nav.tabbar button.tab')).toHaveText(['튜너', '라이브러리', '코드', '설정']);
  await page.getByTestId('tab-chords').click();
  await expect(page.getByTestId('tab-chords')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('chords-screen')).toBeVisible();
  await expect(page.locator('.root-chip')).toHaveCount(12);
  await expect(page.locator('.ch-card')).toHaveCount(20);
  await expect(page.locator('.appbar .tag')).toHaveText('로우G');
  await expectHit44(page);
  await shot(page, '01_list');

  // ② 카드 → 상세(2단계)
  await page.getByTestId('chord-card-C').click();
  await expect(page.getByTestId('chord-detail')).toBeVisible();
  const want = chordHowTo('C', bestShape('C')!, 'lowG').steps;
  await expect(page.getByTestId('howto-steps').locator('li .txt')).toHaveText(want);
  await expect(page.locator('.lowg-note')).toHaveText('로우G: G줄(4번) G는 한 옥타브 낮은 소리입니다.');
  await expect(page.getByTestId('tab-chords')).toHaveCount(0); // 상세에서는 탭 막대 숨김
  await shot(page, '04_detail_C');

  // 확인 시작
  await page.getByTestId('check-start').click();
  await expect(page.getByTestId('check-screen')).toBeVisible();
  await expect(page.getByRole('button', { name: /듣기/ })).toHaveCount(1); // '그만 듣기'뿐, 소리 듣기 단추 없음
  await expect(page.getByTestId('need-calib')).toBeVisible(); // 보정 기록 없음 → 기본 보정 + 안내
  await expect(page.getByTestId('check-screen')).toHaveAttribute('data-mic', 'ready', { timeout: 10_000 });

  // 1번째 스트럼: 정상 → 맞음, 네 줄 울림
  const verdict = page.getByTestId('check-verdict');
  await expect(verdict).toHaveAttribute('data-verdict', 'match', { timeout: 15_000 });
  await expect(page.getByTestId('check-say')).toHaveText('C 소리가 납니다.');
  await expect(page.getByTestId('check-sub')).toHaveText('네 줄이 모두 울렸습니다.');
  for (let i = 0; i < 4; i++) await expect(page.getByTestId(`check-str-${i}`)).toHaveAttribute('data-state', 'rang');
  await expect(page.getByTestId('check-screen')).toHaveAttribute('data-wake', 'on');
  await shot(page, '08_result_match');

  // 2번째: C줄(3번) 막힘 — 엔진 신뢰도 medium → 약한 표시('안 울림?') + 한 번 더 확인 안내(빨간 고칠 점 없음, 재작업 중2)
  //   그 사이 새 스트럼 감지 신호(chordcheckStrum)로 직전 결과가 흐려지고 '듣는 중'이 보여야 함(재작업 중1)
  if (SHOTS) {
    await page.waitForFunction(() => document.querySelector('[data-testid="check-screen"]')?.getAttribute('data-dim') === '1', null, { polling: 'raf', timeout: 10_000 });
    await shot(page, '17_relisten_dim');
  }
  await expect(page.getByTestId('check-str-1')).toHaveAttribute('data-state', /^(maybe|muted)$/, { timeout: 10_000 });
  await expect(verdict).toHaveAttribute('data-verdict', 'match');
  const c2 = await page.getByTestId('check-str-1').getAttribute('data-state');
  console.log('[chords] 2번째 C줄 상태', c2);
  if (c2 === 'maybe') {
    await expect(page.getByTestId('check-sub')).toHaveText('다만 C줄(3번)이 안 울렸을 수 있습니다.');
    await expect(page.getByTestId('check-recheck')).toContainText('한 번 더 쳐서 확인해 보세요');
    await expect(page.locator('.banner.bad')).toHaveCount(0);
  } else {
    await expect(page.getByTestId('check-fix-1')).toContainText('C줄(3번) 이렇게 고쳐 보세요');
  }
  await expect(page.getByTestId('check-recent').locator('> div')).toHaveCount(2);
  await expectHit44(page);
  await shot(page, '09_result_match_weak');

  // 3번째: E줄(2번) 막힘 → 판정이 '다른 코드'·'불확실' 어느 쪽이어도 줄 안내가 먼저('다른 코드 같음'을 앞세우지 않음)
  await expect(page.getByTestId('check-str-2')).toHaveAttribute('data-state', /^(maybe|muted)$/, { timeout: 10_000 });
  await expect(page.getByTestId('check-say')).toContainText('E줄(2번)');
  await expect(page.getByTestId('check-head')).not.toHaveText('다른 코드 같음');
  await expect(page.getByTestId('check-recent').locator('> div')).toHaveCount(3);
  // 한 화면에 같은 문장 두 번 없음(재작업 중3)
  const texts = await page.locator('[data-testid="check-say"], [data-testid="check-sub"], .banner b').allTextContents();
  expect(texts.length, '보인 문장').toBeGreaterThan(1);
  expect(new Set(texts.map((t) => t.replace(/[.]$/, ''))).size, `중복: ${texts.join(' / ')}`).toBe(texts.length);
  // 다시 치기 감지: 결과 뒤 새 스트럼 신호가 오면 흐리게 + 듣는 중(재작업 중1)
  const log = await page.evaluate(() => (window as unknown as { __ukeE2E: { checkLog: string[] } }).__ukeE2E.checkLog);
  console.log('[chords] 화면 전이', log.join(' '));
  expect(log.filter((x) => x === 'listening:1').length, '결과 뒤 듣는 중(흐림)').toBeGreaterThanOrEqual(2);
  if (SHOTS) {
    await shot(page, '10_result_muted_first');
    await page.emulateMedia({ colorScheme: 'dark' });
    await shot(page, '16_dark_result');
    await page.emulateMedia({ colorScheme: 'light' });
  }
  console.log('[chords] 3번째 판정', await verdict.getAttribute('data-verdict'), await verdict.getAttribute('data-kind'));

  // 그만 듣기 → 마이크 끔, 다시 듣기 단추
  await page.getByTestId('check-stop').click();
  await expect(page.getByTestId('check-stopped')).toContainText('마이크를 껐습니다.');
  await expect(page.getByTestId('check-resume')).toBeVisible();
  // 뒤로 → 상세(같은 운지)
  await page.getByTestId('back').click();
  await expect(page.getByTestId('chord-detail')).toHaveAttribute('data-chord', 'C');
  await page.getByTestId('back').click();
  await expect(page.getByTestId('chords-screen')).toBeVisible();
});

test('검색: 소문자·다른 표기·공백 정규화, 결과 없음, 탭을 바꿔도 검색어 유지', async ({ page }) => {
  await open(page);
  await page.getByTestId('tab-chords').click();
  const input = page.getByTestId('chord-search');
  await input.fill('db');
  await expect(page.getByTestId('search-label')).toHaveText('‘db’ → C♯ 코드 16개');
  await expect(page.getByTestId('search-results').locator('li')).toHaveCount(16);
  await input.fill(' c m7 ');
  await expect(page.getByTestId('search-results').locator('li').first()).toContainText('찾은 코드');
  await expect(page.getByTestId('chord-row-Cm7')).toBeVisible();
  await input.fill('bb');
  await shot(page, '02_search');
  await page.getByTestId('tab-library').click();
  await page.getByTestId('tab-chords').click();
  await expect(page.getByTestId('chord-search')).toHaveValue('bb');
  await page.getByTestId('chord-search').fill('h7');
  await expect(page.getByTestId('search-empty')).toContainText('‘h7’에 맞는 코드가 없습니다');
  await page.getByTestId('chord-search-clear').click();
  await expect(page.locator('.ch-card')).toHaveCount(20);
});

test('근음 칩 → 근음별 전체 → 상세(B♭ 바레, 다른 운지·소리 듣기) → 뒤로', async ({ page }) => {
  await open(page, { lowG: true });
  await page.getByTestId('tab-chords').click();
  await page.getByTestId('root-chip-Bb').click();
  await expect(page.getByTestId('chord-root').locator('h1')).toHaveText('B♭ 코드 16개');
  await expect(page.getByTestId('root-list').locator('li')).toHaveCount(16);
  await expectHit44(page);
  await shot(page, '03_root_all');
  await page.getByTestId('chord-row-Bb').click();
  await expect(page.getByTestId('chord-detail')).toHaveAttribute('data-chord', 'Bb');
  await expect(page.locator('.ch-head .tag')).toContainText(['바레']);
  await expect(page.getByTestId('back')).toHaveText('코드');
  await expectHit44(page);
  // 소리 듣기(합성음, 외부 요청 없음): 누르면 멈춤 글자, 끝나면 원래대로
  await page.getByTestId('play-strings').click();
  await expect(page.getByTestId('play-strings')).toContainText('멈춤');
  await shot(page, '05_detail_Bb_barre');
  await expect(page.getByTestId('play-strings')).toHaveText('한 줄씩 듣기', { timeout: 6_000 });
  await page.getByTestId('play-strum').click();
  await expect(page.getByTestId('play-strum')).toHaveText('스트럼 듣기', { timeout: 6_000 });
  // 다른 운지
  await page.getByTestId('shape-seg').getByRole('radio', { name: '5프렛 위치' }).click();
  await expect(page.locator('[data-testid="chord-detail"] svg.dg text.bf').first()).toHaveText('5fr');
  await page.getByTestId('back').click();
  await expect(page.getByTestId('chord-root')).toBeVisible();
  await page.getByTestId('back').click();
  await expect(page.getByTestId('chords-screen')).toBeVisible();
});

test('캡처 전용: F 상세, 다크 목록·상세', async ({ page }) => {
  test.skip(!SHOTS, '캡처 전용(SHOTS_DIR)');
  await open(page, { lowG: true });
  await page.getByTestId('tab-chords').click();
  await page.getByTestId('chord-card-F').click();
  await shot(page, '05b_detail_F');
  await page.getByTestId('back').click();
  await page.emulateMedia({ colorScheme: 'dark' });
  await shot(page, '14_dark_list');
  await page.getByTestId('chord-card-C').click();
  await shot(page, '15_dark_detail');
});

test('곡 화면 운지 띠 → 상세(뒤로 = 곡 제목) → 곡 화면', async ({ page }) => {
  await open(page);
  await page.getByTestId('tab-library').click();
  await page.getByTestId('song-row').first().getByRole('button').first().click();
  await expect(page.getByTestId('song-screen')).toBeVisible();
  const title = (await page.getByTestId('song-title').textContent())!;
  const first = page.getByTestId('strip').locator('button.fig-btn').first();
  const chord = (await first.getAttribute('data-chord'))!;
  await expect(page.locator('.strip-hint')).toContainText('그림을 누르면 잡는 법을 봅니다.');
  await expect(page.locator('.strip-hint')).toContainText('1 검지 · 2 중지 · 3 약지 · 4 새끼');
  await shot(page, '13_song_strip_link');
  await first.click();
  await expect(page.getByTestId('chord-detail')).toHaveAttribute('data-chord', chord);
  await expect(page.getByTestId('back')).toHaveText(title);
  await page.getByTestId('back').click();
  await expect(page.getByTestId('song-screen')).toBeVisible();
});

test('마이크 거부: 안내와 다시 시도·잡는 법 보기', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => { throw Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }); };
  });
  await open(page);
  await page.getByTestId('tab-chords').click();
  await page.getByTestId('chord-card-Am').click();
  await page.getByTestId('check-start').click();
  await expect(page.getByTestId('mic-denied')).toContainText('마이크를 쓸 수 없습니다');
  await expect(page.getByTestId('check-stop')).toHaveCount(0);
  await shot(page, '12_mic_denied');
  await page.getByRole('button', { name: '잡는 법 보기' }).click();
  await expect(page.getByTestId('chord-detail')).toHaveAttribute('data-chord', 'Am');
});
