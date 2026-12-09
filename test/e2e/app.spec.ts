// 앱 골격·저장소·라이브러리·악보 보기·가져오기 연결 e2e (개발팀 C). 가사는 모두 가짜 문구.
import { type Page } from '@playwright/test';
import { test, expect } from './fixtures.ts';
import { skipOnboarding } from './onboarding-helpers.ts';
import { deflateRawSync } from 'node:zlib';

const b64url = (b: Buffer) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hashOf = (p: object) => '#import=' + b64url(deflateRawSync(Buffer.from(JSON.stringify(p), 'utf8')));
const rawHashOf = (p: object) => '#importraw=' + b64url(Buffer.from(JSON.stringify(p), 'utf8'));

const SONG = {
  v: 1, url: 'https://unknown.example.invalid/song/1', title: '가짜 노래 셋',
  text: ['{title: 가짜 노래 셋}', '{artist: 예시 가수}', '{key: G}', '{comment: 1절}',
    '[G]가나다라 마바[Em]사 아자차', '[Cmaj7]카타파하 [D7]가나다 라마바', '[G]사아자 차카[Em]타 파하가', '[C/E]나다라 [D7]마바사 [G]아'].join('\n') + '\n',
};

function watchExternal(page: Page) {
  const ext: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith('http://127.0.0.1:4173/')) ext.push(r.url()); });
  return ext;
}

async function importViaHash(page: Page, payload: object = SONG, raw = false) {
  await page.goto('./' + (raw ? rawHashOf(payload) : hashOf(payload)));
  await expect(page.getByTestId('import-preview')).toBeVisible();
  await page.getByTestId('import-save').click();
  await expect(page.getByTestId('song-screen')).toBeVisible();
}

test('하단 탭 전환: 튜너 → 라이브러리 → 설정 → 튜너', async ({ page }) => {
  const ext = watchExternal(page);
  await page.goto('./');
  await expect(page.getByTestId('tuner-screen')).toBeVisible();
  await expect(page.getByTestId('tab-tuner')).toHaveAttribute('aria-current', 'page');
  await page.getByTestId('tab-library').click();
  await expect(page.getByTestId('library-screen')).toBeVisible();
  await expect(page.getByTestId('tuner-screen')).toHaveCount(0);
  await expect(page.getByTestId('tab-library')).toHaveAttribute('aria-current', 'page');
  await page.getByTestId('tab-settings').click();
  await expect(page.getByTestId('settings-screen')).toBeVisible();
  await page.getByTestId('tab-tuner').click();
  await expect(page.getByTestId('tuner-screen')).toBeVisible();
  // 기본곡(또는 대체 예시곡)이 라이브러리에 보임
  await page.getByTestId('tab-library').click();
  await expect(page.locator('[data-testid=song-row][data-kind=builtin]').first()).toBeVisible();
  const csp = await page.locator('meta[http-equiv=Content-Security-Policy]').getAttribute('content');
  expect(csp).toContain("connect-src 'self'");
  expect(csp).toContain("default-src 'self'");
  expect(ext).toEqual([]);
});

test('해시 가져오기: 미리보기 → 저장 → 악보 → 라이브러리 표시, 해시 제거, 새로고침 후 유지', async ({ page }) => {
  const ext = watchExternal(page);
  const workers: string[] = [];
  page.on('request', (r) => { if (/\/assets\/worker-[^/]+\.js$/.test(r.url())) workers.push(r.url()); });
  await page.goto('./' + hashOf({ ...SONG, url: SONG.url + '?token=SECRET#frag' }));
  const pv = page.getByTestId('import-preview');
  await expect(pv).toBeVisible();
  await expect(page.getByTestId('edit-title')).toHaveValue('가짜 노래 셋');
  await expect(page.getByTestId('edit-artist')).toHaveValue('예시 가수');
  await expect(page.getByTestId('edit-key')).toHaveValue('G');
  await expect(page.getByTestId('chips').locator('li')).toHaveText(['G', 'Em', 'Cmaj7', 'D7', 'C/E']);
  await expect(page.getByTestId('preview-lines').locator('.ln')).toHaveCount(4);
  await expect(page.getByTestId('unsupported-site')).toBeVisible();
  await expect(page.getByTestId('import-source')).toContainText('링크로 받은 내용');
  await expect(page.getByTestId('import-host')).toContainText('unknown.example.invalid');
  expect(workers.length).toBeGreaterThan(0); // 가져오기 워커(B, assets/worker-*.js)로 해석, CSP worker-src 'self' 위반 없음(가드)
  expect(new URL(page.url()).hash).toBe(''); // 읽자마자 주소에서 지움(보안 검토 중1)
  await page.getByTestId('import-save').click();
  await expect(page.getByTestId('song-screen')).toBeVisible();
  await expect(page.getByTestId('song-title')).toHaveText('가짜 노래 셋');
  expect(new URL(page.url()).hash).toBe('');
  await page.getByTestId('back').click();
  await expect(page.getByTestId('library-screen')).toBeVisible();
  await expect(page.getByTestId('list-imported').getByText('가짜 노래 셋')).toBeVisible();

  await page.reload();
  await page.getByTestId('tab-library').click();
  await expect(page.getByTestId('list-imported').getByText('가짜 노래 셋')).toBeVisible();
  // 저장된 원본 주소에 쿼리·조각 없음(보안 검토 중3 ③)
  const urls = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((res) => { const r = indexedDB.open('uke'); r.onsuccess = () => res(r.result); });
    const all = await new Promise<{ origin: { url?: string } }[]>((res) => { const r = db.transaction('songs').objectStore('songs').getAll(); r.onsuccess = () => res(r.result); });
    db.close();
    return all.map((s) => s.origin.url);
  });
  expect(urls).toEqual(['https://unknown.example.invalid/song/1']);
  expect(ext).toEqual([]);
});

test('비압축 해시(#importraw=, iOS 16.4 미만 단축어)도 가져온다', async ({ page }) => {
  await importViaHash(page, { ...SONG, url: 'https://unknown.example.invalid/raw' }, true);
  await expect(page.getByTestId('song-title')).toHaveText('가짜 노래 셋');
});

test('손상된 해시 → 실패 화면과 사유, 닫으면 라이브러리', async ({ page }) => {
  await page.goto('./#import=AAAAAAAA');
  await expect(page.getByTestId('import-fail')).toBeVisible();
  await expect(page.getByTestId('fail-banner')).toContainText('받은 내용이 잘렸습니다');
  await expect(page.getByTestId('fail-code')).toHaveAttribute('data-code', 'bad-encoding');
  await page.getByRole('button', { name: '닫기' }).first().click();
  await expect(page.getByTestId('library-screen')).toBeVisible();
  expect(new URL(page.url()).hash).toBe('');
  // 코드 없는 글
  await page.goto('./' + hashOf({ v: 1, url: '', title: 'x', text: '가나다라 마바사\n아자차카 타파하' }));
  await expect(page.getByTestId('fail-banner')).toContainText('코드를 찾지 못해 저장하지 않았습니다');
});

test('악보 보기: 조옮김 +2 반영, 쉬운 코드 점선 밑줄, 보기 설정 유지', async ({ page }) => {
  await importViaHash(page);
  const sheet = page.getByTestId('sheet');
  await expect(sheet.locator('b[data-chord]').first()).toHaveAttribute('data-chord', 'G');
  await expect(page.getByTestId('strip').locator('[data-chord]')).toHaveCount(5);
  await page.getByRole('button', { name: '반음 올리기' }).click();
  await page.getByRole('button', { name: '반음 올리기' }).click();
  await expect(page.getByTestId('transpose-value')).toHaveText('+2');
  await expect(sheet.locator('b[data-chord]')).toHaveText(['A', 'F♯m', 'Dmaj7', 'E7', 'A', 'F♯m', 'D/F♯', 'E7', 'A']);
  await expect(page.getByTestId('key-tag')).toHaveText('키 G에서 A로');
  await expect(sheet.locator('b.easy')).toHaveCount(0);

  await page.getByTestId('easy-toggle').click();
  await expect(page.getByTestId('easy-toggle')).toHaveAttribute('aria-checked', 'true');
  const easy = sheet.locator('b.easy');
  await expect(easy).toHaveText(['D', 'D']); // Dmaj7 → D, D/F# → D
  const deco = await easy.first().evaluate((el) => getComputedStyle(el).textDecorationStyle);
  expect(deco).toBe('dotted');
  await expect(page.getByTestId('strip').locator('[data-chord].easy')).toHaveCount(1);
  await expect(sheet.locator('b[data-chord=E7]').first()).not.toHaveClass(/easy/);

  await expect(page.locator('.app')).toHaveAttribute('data-pending', '0');
  await page.reload();
  await page.getByTestId('tab-library').click();
  await page.getByText('가짜 노래 셋').click();
  await expect(page.getByTestId('transpose-value')).toHaveText('+2');
  await expect(page.getByTestId('easy-toggle')).toHaveAttribute('aria-checked', 'true');
  // 연습 시작 → 보정 기록이 없으면 보정 안내
  await page.getByTestId('practice-start').click();
  await expect(page.getByTestId('need-calib')).toBeVisible();
  await page.getByTestId('go-calib').click();
  await expect(page.getByTestId('calib-screen')).toHaveAttribute('data-phase', 'intro');
  await page.getByRole('button', { name: '취소' }).click();
  await expect(page.getByTestId('practice-setup')).toBeVisible();
});

test('같은 주소 다시 가져오기: 덮어쓰기 / 새 곡으로 저장', async ({ page }) => {
  await importViaHash(page);
  await page.goto('./' + hashOf({ ...SONG, title: '바뀐 제목', text: SONG.text.replace('{title: 가짜 노래 셋}', '{title: 바뀐 제목}') }));
  await page.getByTestId('import-save').click();
  await expect(page.getByTestId('dup-dialog')).toBeVisible();
  await page.getByTestId('dup-overwrite').click();
  await expect(page.getByTestId('song-title')).toHaveText('바뀐 제목');
  await page.getByTestId('back').click();
  await expect(page.getByTestId('list-imported').locator('[data-testid=song-row]')).toHaveCount(1);
  await page.goto('./' + hashOf(SONG));
  await page.getByTestId('import-save').click();
  await page.getByTestId('dup-new').click();
  await page.getByTestId('back').click();
  await expect(page.getByTestId('list-imported').locator('[data-testid=song-row]')).toHaveCount(2);
});

test('라이브러리: 검색, 이름 바꾸기, 삭제 확인, 빈 상태', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('tab-library').click();
  await expect(page.getByTestId('empty-imported')).toBeVisible();
  await importViaHash(page);
  await page.getByTestId('back').click();
  await page.getByTestId('search').fill('없는제목');
  await expect(page.getByTestId('no-result')).toHaveText("'없는제목' 제목의 곡이 없습니다");
  await page.getByTestId('search').fill('셋');
  await expect(page.getByTestId('list-imported').getByText('가짜 노래 셋')).toBeVisible();
  await page.getByTestId('search').fill('');
  await page.getByTestId('filter').getByRole('radio', { name: '기본곡' }).click();
  await expect(page.getByTestId('list-imported')).toHaveCount(0);
  await page.getByTestId('filter').getByRole('radio', { name: '전체' }).click();

  await page.getByTestId('row-more').click();
  await page.getByRole('button', { name: '이름 바꾸기' }).click();
  await page.getByTestId('rename-input').fill('새 가짜 제목');
  await page.getByRole('button', { name: '저장' }).click();
  await expect(page.getByTestId('list-imported').getByText('새 가짜 제목')).toBeVisible();

  await page.getByTestId('row-more').click();
  await page.getByRole('button', { name: '삭제' }).click();
  await expect(page.getByTestId('delete-dialog')).toContainText("'새 가짜 제목'를 지울까요?");
  await page.getByTestId('confirm-delete').click();
  await expect(page.getByTestId('empty-imported')).toBeVisible();
  await page.reload();
  await page.getByTestId('tab-library').click();
  await expect(page.getByTestId('empty-imported')).toBeVisible();
});

test('홈 화면 앱: 클립보드 배너 → 누를 때만 읽음 → 미리보기 → 저장', async ({ page }) => {
  const clip = 'https://uke.example.invalid/app/' + hashOf({ ...SONG, url: 'https://unknown.example.invalid/clip' });
  await page.addInitScript((text) => {
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
    const w = window as unknown as { __reads: number };
    w.__reads = 0;
    navigator.clipboard.readText = async () => { w.__reads++; return text; };
  }, clip);
  await page.goto('./');
  await expect(page.getByTestId('clip-banner')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __reads: number }).__reads)).toBe(0);
  await page.getByTestId('clip-banner').getByRole('button', { name: /클립보드에 곡이 있습니다/ }).click();
  await expect(page.getByTestId('import-preview')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __reads: number }).__reads)).toBe(1);
  await page.getByTestId('import-save').click();
  await expect(page.getByTestId('song-title')).toHaveText('가짜 노래 셋');
});

test('사파리 탭에서는 클립보드 배너 없음, 가져오기 시트·텍스트 붙여넣기·단축어 안내', async ({ page, baseURL }) => {
  await page.goto('./');
  await expect(page.getByTestId('clip-banner')).toHaveCount(0);
  await page.getByTestId('tab-library').click();
  await page.getByTestId('open-import').click();
  await expect(page.getByTestId('import-sheet')).toBeVisible();
  await page.getByTestId('opt-guide').click();
  await expect(page.getByTestId('shortcut-guide')).toBeVisible();
  await expect(page.getByTestId('shortcut-code')).toContainText(`var APP_URL = '${baseURL}';`);
  await page.getByRole('button', { name: '돌아가기' }).click();
  await page.getByTestId('open-import').click();
  await page.getByTestId('opt-paste').click();
  await page.getByTestId('paste-input').fill('C       G7\n가나다라 마바사아\n');
  await page.getByTestId('paste-next').click();
  await expect(page.getByTestId('import-preview')).toBeVisible();
  await expect(page.getByTestId('chips').locator('li')).toHaveText(['C', 'G7']);
});

test('설정: 튜닝·기준음·손잡이 저장, 튜너에 반영, 모두 지우기', async ({ page }) => {
  await importViaHash(page);
  await page.getByTestId('back').click();
  await page.getByTestId('tab-settings').click();
  await page.getByTestId('set-tuning').getByRole('radio', { name: '로우 G' }).click();
  await page.getByRole('button', { name: '기준음 올리기' }).click();
  await page.getByTestId('set-hand').getByRole('radio', { name: '왼손' }).click();
  await expect(page.getByTestId('calib-group')).toHaveAttribute('data-state', 'none');
  await expect(page.locator('.app')).toHaveAttribute('data-pending', '0'); // 쓰기 끝난 뒤 새로고침
  await page.reload();
  await page.getByTestId('tab-settings').click();
  await expect(page.getByTestId('set-tuning').getByRole('radio', { name: '로우 G' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('set-a4-value')).toHaveText('441');
  await expect(page.getByTestId('set-hand').getByRole('radio', { name: '왼손' })).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('tab-tuner').click();
  await expect(page.getByTestId('tuning-chip')).toHaveText('로우 G');
  await expect(page.getByTestId('a4')).toHaveText('441');

  await page.getByTestId('tab-settings').click();
  await page.getByTestId('clear-all').click();
  await page.getByTestId('confirm-clear').click();
  await expect(page.getByTestId('cleared')).toBeVisible();
  await expect(page.getByTestId('set-a4-value')).toHaveText('440');
  await page.getByTestId('tab-library').click();
  await expect(page.getByTestId('empty-imported')).toBeVisible();
});

test('터치 영역 44pt 이상(탭·버튼·행·스테퍼)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await importViaHash(page);
  const small: string[] = [];
  const check = async () => {
    const r = await page.evaluate(() => [...document.querySelectorAll('button, input, textarea')]
      .filter((e) => (e as HTMLElement).offsetParent !== null && !e.closest('.seg'))
      .map((e) => { const b = e.getBoundingClientRect(); return { t: (e.textContent || (e as HTMLElement).getAttribute('aria-label') || e.tagName).trim().slice(0, 20), w: b.width, h: b.height }; })
      .filter((b) => b.h < 44 || b.w < 44));
    small.push(...r.map((x) => `${x.t} ${x.w.toFixed(0)}x${x.h.toFixed(0)}`));
  };
  await check();
  await page.getByTestId('back').click();
  await check();
  await page.getByTestId('tab-settings').click();
  await check();
  expect(small).toEqual([]);
});

test('반주 재생 중 악보 현재 줄 강조가 박을 따라 바뀜(onPosition.lineIndex)', async ({ page }) => {
  const text = ['{title: 가짜 줄 강조}', '{tempo: 200}', '[C:2]가나 [G7:2]다라', '[F:2]마바 [C:2]사아', '[Am:2]자차 [G7:2]카타'].join('\n') + '\n';
  await importViaHash(page, { v: 1, url: '', title: '가짜 줄 강조', text });
  const bar = page.getByTestId('playback-bar');
  await expect(bar).toBeVisible();
  await expect(page.locator('.ln.now')).toHaveCount(0);
  await bar.getByRole('button', { name: '재생' }).click();
  const now = page.locator('[data-testid=sheet] .ln.now');
  await expect(now).toHaveCount(1, { timeout: 5_000 });
  const first = await now.getAttribute('data-src');
  await expect.poll(async () => page.locator('[data-testid=sheet] .ln.now').getAttribute('data-src'), { timeout: 8_000 }).not.toBe(first);
  const second = await page.locator('[data-testid=sheet] .ln.now').getAttribute('data-src');
  console.log('[highlight] line', first, '→', second);
  expect(Number(second)).toBeGreaterThan(Number(first));
  await expect(page.locator('[data-testid=sheet] .ln.now')).toHaveAttribute('aria-current', 'true');
  await bar.getByRole('button', { name: '일시정지' }).click();
});

test('설정 → 오픈소스 라이선스: 번들 패키지 고지 표시', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('tab-settings').click();
  await page.getByTestId('open-licenses').click();
  const t = page.getByTestId('licenses-text');
  await expect(t).toContainText('preact');
  await expect(t).toContainText('MIT License');
  await expect(t).toContainText('workbox-window');
});

test('튜너 머리말: 제목 왼쪽·튜닝 칩 오른쪽 한 줄(시안 1), 기준음 줄 한 줄', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await skipOnboarding(page); // 6차: 첫 실행 안내 막대 없이 머리말 배치만 본다
  const h1 = await page.getByRole('heading', { name: '튜너' }).boundingBox();
  const chip = await page.getByTestId('tuning-chip').boundingBox();
  expect(h1 && chip).toBeTruthy();
  expect(Math.abs((h1!.y + h1!.height / 2) - (chip!.y + chip!.height / 2))).toBeLessThan(8); // 같은 줄
  expect(chip!.x).toBeGreaterThan(h1!.x + h1!.width);
  const border = await page.locator('.tuner-head').evaluate((el) => getComputedStyle(el).borderTopWidth);
  expect(border).toBe('0px');
  const ref = await page.locator('.ref').boundingBox();
  expect(ref!.height).toBeLessThan(60); // 기준 A4 [−] 440 Hz [+] 가 한 줄
  await page.screenshot({ path: '/tmp/shots/tuner-390.png' });
});

test('가져오기 워커가 2초 안에 답하지 않으면 읽는 중 표시 → timeout 실패 화면', async ({ page }) => {
  // 가져오기 워커(assets/worker-*.js)만 답하지 않는 가짜로 바꾼다(앱의 2초 제한이 실제로 걸리는지)
  await page.addInitScript(() => {
    const Real = window.Worker;
    (window as unknown as { Worker: unknown }).Worker = function (url: string | URL, o?: WorkerOptions) {
      if (/\/worker-[^/]+\.js/.test(String(url))) return { postMessage() {}, terminate() {}, onmessage: null, onerror: null, addEventListener() {}, removeEventListener() {} };
      return new Real(url, o);
    };
  });
  await page.goto('./' + hashOf(SONG));
  await expect(page.getByTestId('import-reading')).toBeVisible();
  expect(new URL(page.url()).hash).toBe(''); // 해석 전에 이미 지움
  await expect(page.getByTestId('import-fail')).toBeVisible({ timeout: 5000 });
  await expect(page.getByTestId('fail-code')).toHaveAttribute('data-code', 'timeout');
  await expect(page.getByTestId('fail-banner')).toContainText('너무 오래 걸려');
  await expect(page.getByTestId('import-reading')).toHaveCount(0);
});

test('튜너: 줄 칸을 누르면 그 줄 고정(다시 누르면 자동), 측정 중 화면 꺼짐 방지', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __wake: string[] };
    w.__wake = [];
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { w.__wake.push('request'); return { released: false, release: async () => { w.__wake.push('release'); }, addEventListener() {} }; } } });
  });
  await page.goto('./');
  await expect(page.getByTestId('lock-line')).toHaveText('자동 인식');
  await page.getByTestId('start').click();
  await expect(page.getByTestId('tuner-screen')).toHaveAttribute('data-wake', 'on');
  await page.getByTestId('string-1').click();
  await expect(page.getByTestId('string-1')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('tuner-screen')).toHaveAttribute('data-locked', '1');
  await expect(page.getByTestId('lock-line')).toHaveText('1번 줄 A 고정 · 다시 누르면 자동');
  await expect(page.getByTestId('string-1')).toContainText('고정');
  await page.getByTestId('string-4').click();
  await expect(page.getByTestId('tuner-screen')).toHaveAttribute('data-locked', '4');
  // 엔진(A) 줄 고정: A4+7센트 소리를 G줄 기준으로 재면 약 +207센트 → '많이 높음'(far), G 칸 강조
  await expect(page.getByTestId('tuner-status')).toHaveAttribute('data-status', 'far', { timeout: 5000 });
  await expect(page.getByTestId('string-4')).toHaveClass(/on/);
  await page.getByTestId('string-3').click();
  await expect(page.getByTestId('tuner-screen')).toHaveAttribute('data-locked', '3');
  await expect(page.getByTestId('string-1')).toHaveAttribute('aria-pressed', 'false');
  await page.getByTestId('string-3').click();
  await expect(page.getByTestId('tuner-screen')).toHaveAttribute('data-locked', '');
  await expect(page.getByTestId('lock-line')).toHaveText('자동 인식');
  // 자동으로 돌아오면 가짜 마이크 A4+7센트를 다시 A줄로 표시
  await expect(page.getByTestId('tuner-note')).toContainText('A');
  await page.getByTestId('tab-library').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __wake: string[] }).__wake)).toEqual(['request', 'release']);
});

test('1차 하21: 인라인 이벤트 속성(onerror)이 든 가져온 HTML도 CSP 위반·콘솔 오류 없이 미리보기', async ({ page }) => {
  // 원인: 메인 스레드 DOMParser가 속성을 그대로 해석하면 크롬이 inline 핸들러 CSP 위반을 기록(실행은 안 됨).
  // 처리: DOMParser 전에 속성을 지우는 개발팀 B 수정(보안 r2 N1 ①)과 함께 확인. 실패하면 B 수정이 아직 반영 안 된 것.
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const { readFileSync } = await import('node:fs');
  const html = readFileSync('test/music/fixtures/import/chordtool/01-div-br.input.html', 'utf8');
  // 5차: 코드툴 해석은 개인 가져오기를 켠 경우만(기본 꺼짐) — 설정에서 켠 뒤 같은 문서에서 해시로 받음
  await page.goto('./');
  await page.getByTestId('tab-settings').click();
  await page.getByTestId('set-personal-import').click();
  await expect(page.locator('.app')).toHaveAttribute('data-pending', '0');
  await page.goto('./' + hashOf({ v: 1, url: 'https://chordtool.com/song/1', title: '가짜 노래 하나 - 코드툴', html }));
  await expect(page.getByTestId('import-preview')).toBeVisible();
  await page.waitForTimeout(300);
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => (globalThis as unknown as { __pwned?: unknown }).__pwned)).toBeUndefined();
});

test('개인용 단축어 코드(docs/shortcut-personal.js)를 실제 크롬 페이지에서 실행: 크기·위치로 숨긴 글도 빠짐(보안 r2 N2)', async ({ page }) => {
  const { readFileSync } = await import('node:fs');
  const { shortcutCode } = await import('../../src/ui/shortcut-code.ts');
  const { decodeAnyImportHash } = await import('../../src/ui/import-receive.ts');
  const code = shortcutCode(readFileSync('docs/shortcut-personal.js', 'utf8'), 'https://app.example.invalid/');
  const fake = `<!doctype html><html><head><title>가짜 노래 - 코드툴</title><style>
    .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)} .off{position:absolute;left:-9999px}
    .h0{height:0;overflow:hidden} .cv{content-visibility:hidden} .op{opacity:0}</style></head><body>
    <h1>가짜 노래</h1><table><tr><th>가수</th><td>가짜가수</td></tr></table><div>원키 : G</div>
    <div class="sheet">[G][4]가나다라 <span class="sr">SR-ONLY</span><span class="off">OFFSCREEN</span><div class="h0">HEIGHT0</div>
    <div class="cv">CV-HIDDEN</div><span class="op">OPACITY0</span>[D7][4]마바사<br>[C][2]아자 [G][2]차카</div>
    <img src="https://img.example.invalid/eager.png"></body></html>`;
  const requests: string[] = [];
  await page.route('https://www.chordtool.com/**', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: fake }));
  await page.route('https://img.example.invalid/**', (r) => r.fulfill({ status: 404, body: '' }));
  await page.goto('https://www.chordtool.com/song/5?session=SECRET');
  page.on('request', (r) => requests.push(r.url()));
  const out: string = await page.evaluate((c) => new Promise<string>((res) => { new Function('completion', c)((v: string) => res(v)); }), code);
  expect(requests).toEqual([]); // 실행 중 새 요청 없음
  const dec = await decodeAnyImportHash(out.slice('https://app.example.invalid/'.length));
  if (!dec.ok) throw new Error(dec.message);
  const sent = JSON.stringify(dec.payload);
  for (const sec of ['SR-ONLY', 'OFFSCREEN', 'HEIGHT0', 'CV-HIDDEN', 'OPACITY0', 'SECRET', 'eager.png']) expect(sent, sec).not.toContain(sec);
  expect(dec.payload.url).toBe('https://www.chordtool.com/song/5');
  expect(dec.payload.html).toContain('[D7][4]마바사');
  expect(dec.payload.html).toContain('<td>가짜가수</td>');
  expect(dec.payload.html).toContain('원키 : G');
});

test('공개용 단축어 코드(docs/shortcut.js)를 실제 크롬 페이지에서 실행: 보이는 <pre>만, 크기·위치로 숨긴 글·숨은 원본은 빠짐', async ({ page }) => {
  const { readFileSync } = await import('node:fs');
  const { shortcutCode } = await import('../../src/ui/shortcut-code.ts');
  const { decodeAnyImportHash } = await import('../../src/ui/import-receive.ts');
  const code = shortcutCode(readFileSync('docs/shortcut.js', 'utf8'), 'https://app.example.invalid/');
  const fake = `<!doctype html><html><head><title>가짜 노래</title><style>
    .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)} .off{position:absolute;left:-9999px}
    .op{opacity:0}</style></head><body><h1>가짜 노래</h1><table><tr><th>가수</th><td>가짜가수</td></tr></table>
    <textarea id="src" style="display:none">[G][4]HIDDEN-SOURCE [D][4]가 [C][4]나 [G][4]다</textarea>
    <div class="sheet">[G][4]SHEET-BLOCK [D7][4]마바사</div>
    <pre>C       G7\n가나다라 <span class="sr">SR-ONLY</span><span class="off">OFFSCREEN</span><span class="op">OPACITY0</span>마바사</pre>
    <img src="https://img.example.invalid/eager.png"></body></html>`;
  const requests: string[] = [];
  await page.route('https://pub.example.invalid/**', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: fake }));
  await page.route('https://img.example.invalid/**', (r) => r.fulfill({ status: 404, body: '' }));
  await page.goto('https://pub.example.invalid/song/5?session=SECRET');
  page.on('request', (r) => requests.push(r.url()));
  const out: string = await page.evaluate((c) => new Promise<string>((res) => { new Function('completion', c)((v: string) => res(v)); }), code);
  expect(requests).toEqual([]);
  const dec = await decodeAnyImportHash(out.slice('https://app.example.invalid/'.length));
  if (!dec.ok) throw new Error(dec.message);
  const sent = JSON.stringify(dec.payload);
  for (const sec of ['SR-ONLY', 'OFFSCREEN', 'OPACITY0', 'SECRET', 'eager.png', 'HIDDEN-SOURCE', 'SHEET-BLOCK', '가짜가수']) expect(sent, sec).not.toContain(sec);
  expect(dec.payload.url).toBe('https://pub.example.invalid/song/5');
  expect(dec.payload.html).toContain('<pre>');
  expect(dec.payload.html).toContain('가나다라');
});

test('보안 r2 N3: 상한 안 최대 곡(2,000줄)·미인식 코드 다수도 미리보기 긴 작업 ≤500ms·악보 화면 ≤200ms', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    const w = window as unknown as { __long: number[] };
    w.__long = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__long.push(Math.round(e.duration)); }).observe({ type: 'longtask', buffered: true });
  });
  const longest = async () => Math.max(0, ...(await page.evaluate(() => (window as unknown as { __long: number[] }).__long.splice(0))));
  // ① 미인식 코드가 3,000종인 글(B 상한 고유 미인식 200종 → too-large 화면이어도 화면이 멈추지 않아야 함)
  const many = Array.from({ length: 3000 }, (_, i) => `[Q${i}]마`).join('\n');
  await page.goto('./' + hashOf({ v: 1, url: '', title: '가짜 큰 곡', text: many }));
  await expect(page.getByTestId('import-preview').or(page.getByTestId('import-fail'))).toBeVisible({ timeout: 10_000 });
  if (await page.getByTestId('import-preview').count()) {
    expect(await page.getByTestId('chips').locator('li').count()).toBeLessThanOrEqual(51);
    expect(await page.getByTestId('preview-lines').locator('.ln').count()).toBeLessThanOrEqual(8);
  }
  const l1 = await longest();
  // ② 저장 → 악보 화면
  // B 2차 상한(줄 2,000·코드 2,000) 안에서 가장 큰 곡: 줄마다 코드 1개, 미인식 코드 150종 섞음
  const big = Array.from({ length: 1990 }, (_, i) => `[${i % 13 === 0 ? `Zq${i % 150}` : ['C', 'G7', 'Am', 'F'][i % 4]}]가나다라 마바사 아자차 ${i}`).join('\n');
  await page.goto('about:blank');
  await page.goto('./' + hashOf({ v: 1, url: '', title: '가짜 긴 곡', text: big }));
  await expect(page.getByTestId('import-preview')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('unknown-chords')).toContainText('외 ');
  expect(await page.getByTestId('chips').locator('li').count()).toBeLessThanOrEqual(51);
  const l2 = await longest();
  const t0 = Date.now();
  await page.getByTestId('import-save').click();
  await expect(page.getByTestId('song-screen')).toBeVisible({ timeout: 10_000 });
  const firstPaint = Date.now() - t0;
  await expect(page.locator('[data-testid=sheet] .lines')).toHaveAttribute('data-rendered', 'all', { timeout: 20_000 });
  const allRendered = Date.now() - t0;
  const l3 = await longest();
  console.log('[N3] 저장→악보 화면 첫 표시', firstPaint, 'ms, 2,000줄 모두 그림', allRendered, 'ms');
  console.log('[N3] longest task ms: preview(미인식 3,000종)', l1, '/ preview(1,990줄)', l2, '/ 저장→악보 화면 전체 렌더', l3);
  expect(l1).toBeLessThanOrEqual(500);
  expect(l2).toBeLessThanOrEqual(500);
  expect(l3).toBeLessThanOrEqual(200); // B 2차 요청: 악보 화면 그리기 200ms 이하
});
