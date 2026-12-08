// 5차 U4(개발팀 K): 개인 가져오기 기본 꺼짐 — 코드툴 페이로드 해시 → 안내 → [설정 열기] → 켜기 → [다시 가져오기] 성공.
// 범용 텍스트는 꺼짐에서도 가져옴. 가사는 모두 가짜 문구. 개인용 단축어 v3 페이로드 형태(docs/shortcut-personal.js: text = 숨은 원본, url = chordtool.com)를 흉내 냄.
import { type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { test, expect } from './fixtures.ts';

const SHOTS = '/home/claude/team/ukulele-app/23_shots_K';
const b64url = (b: Buffer) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hashOf = (p: object) => '#import=' + b64url(deflateRawSync(Buffer.from(JSON.stringify(p), 'utf8')));

const CT = {
  v: 1, url: 'https://www.chordtool.com/song/77', title: '가짜 노래 코드 / 가사 / 악보 - 가짜가수',
  text: '(원키 E → 쉬운 키 Em로 표기)\n\n[G][4]가나다라 마바사\n[B7][4]카타 [C][4]파하 가나다\n[D][4]라마바[G][4]사아 자차',
};
const INLINE = { v: 1, url: '', title: '', text: '{title: 가짜 인라인 노래}\n[C]가나다라 [Am]마바사\n[F]아자차 [G7]카타파' };

function watchExternal(page: Page) {
  const ext: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith('http://127.0.0.1:4173/')) ext.push(r.url()); });
  return ext;
}

test('꺼짐(기본): 코드툴 페이로드 해시 → 안내 → 설정 열기 → 켜기 → 다시 가져오기 성공, 새로 고쳐도 켜짐 유지', async ({ page }) => {
  const ext = watchExternal(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./' + hashOf(CT));
  await expect(page.getByTestId('import-fail')).toBeVisible();
  await expect(page.getByTestId('fail-code')).toHaveAttribute('data-code', 'personal-off');
  await expect(page.getByTestId('fail-banner')).toContainText('설정 → 개인 가져오기를 켜면 개인 연습용으로 가져올 수 있습니다.');
  await expect(page.getByTestId('fail-banner')).toContainText('코드 사이트 주소에서 보낸 글은 직접 선택한 글도 받지 않습니다.');
  // 해시는 해석 전에 지워짐
  expect(new URL(page.url()).hash).toBe('');
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/personal-off-notice-light.png` });

  await page.getByTestId('fail-open-settings').click();
  await expect(page.getByTestId('settings-screen')).toBeVisible();
  const toggle = page.getByTestId('set-personal-import');
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await expect(toggle).toBeFocused();
  await expect(toggle).toBeInViewport();
  await expect(page.getByTestId('personal-import-note')).toHaveText('개인 연습용입니다. 가져온 악보는 이 기기 안에만 저장되며, 다른 사람과 공유하지 마세요.');
  for (const el of [toggle, page.getByTestId('tab-settings')]) expect((await el.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path: `${SHOTS}/settings-personal-off-light.png` });

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.app')).toHaveAttribute('data-pending', '0');
  const retry = page.getByTestId('retry-import');
  await expect(retry).toBeVisible();
  expect((await retry.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path: `${SHOTS}/settings-personal-on-light.png` });
  await retry.click();

  await expect(page.getByTestId('import-preview')).toBeVisible();
  await expect(page.getByTestId('import-format')).toContainText('코드툴 형식');
  await expect(page.getByTestId('edit-title')).toHaveValue('가짜 노래');
  await page.getByTestId('import-save').click();
  await expect(page.getByTestId('song-screen')).toBeVisible();
  await expect(page.getByTestId('song-title')).toHaveText('가짜 노래');
  // 가져온 곡에는 기본곡 출처 표시 없음
  await expect(page.getByTestId('song-credit')).toHaveCount(0);

  // 켠 상태는 저장됨: 새로 고친 뒤 같은 페이로드가 바로 미리보기로
  await page.goto('./');
  await expect(page.locator('.app')).toHaveAttribute('data-ready', '1');
  await page.getByTestId('tab-settings').click();
  await expect(page.getByTestId('set-personal-import')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('retry-import')).toHaveCount(0);
  // 새 문서로 열기(시작 때 설정을 읽은 뒤 해시 해석)
  await page.goto('about:blank');
  await page.goto('./' + hashOf({ ...CT, url: 'https://chordtool.com/song/78' }));
  await expect(page.getByTestId('import-preview')).toBeVisible();
  expect(ext).toEqual([]);
});

test('꺼짐에서도 범용 텍스트([C] 인라인 링크·붙여넣기)는 가져옴', async ({ page }) => {
  await page.goto('./' + hashOf(INLINE));
  await expect(page.getByTestId('import-preview')).toBeVisible();
  await expect(page.getByTestId('import-format')).toContainText('ChordPro 형식');
  await page.getByTestId('import-cancel').click();

  await page.getByTestId('open-import').click();
  await page.getByTestId('opt-paste').click();
  await page.getByTestId('paste-input').fill('C        Am\n가나다라 마바사\nF        G7\n아자차카 타파하');
  await page.getByTestId('paste-next').click();
  await expect(page.getByTestId('import-preview')).toBeVisible();
  await expect(page.getByTestId('import-format')).toContainText('가사 위 코드 형식');
  await page.getByTestId('import-cancel').click();

  // 붙여 넣은 [코드][박] 원본 형식은 꺼짐에서 안내
  await page.getByTestId('open-import').click();
  await page.getByTestId('opt-paste').click();
  await page.getByTestId('paste-input').fill(CT.text);
  await page.getByTestId('paste-next').click();
  await expect(page.getByTestId('fail-code')).toHaveAttribute('data-code', 'personal-off');
});

test('단축어 안내: 꺼짐이면 코드 사이트 이름 없이 설정 안내, 켜면 개인 가져오기 문단', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('tab-library').click();
  await page.getByTestId('open-import').click();
  await page.getByTestId('opt-guide').click();
  await expect(page.getByTestId('shortcut-personal-off')).toContainText('설정 → 개인 가져오기');
  await expect(page.getByTestId('shortcut-personal')).toHaveCount(0);
  // 붙여 넣을 코드까지 포함한 화면 전체에 사이트 이름·전용 코드가 없음(공개용 단축어)
  await expect(page.getByTestId('shortcut-code')).toContainText('var APP_URL');
  expect(await page.getByTestId('shortcut-guide').innerText()).not.toMatch(/코드툴|chordtool|songChordSource/i);
  await page.getByRole('button', { name: '돌아가기' }).click();
  await page.getByTestId('tab-settings').click();
  await page.getByTestId('set-personal-import').click();
  await page.getByTestId('tab-library').click();
  await page.getByTestId('open-import').click();
  await page.getByTestId('opt-guide').click();
  await expect(page.getByTestId('shortcut-personal')).toContainText('개인 가져오기를 켠 경우');
  await expect(page.getByTestId('shortcut-code')).toContainText('songChordSource');
});

test('다크: 안내·설정 캡처(390px)', async ({ page }) => {
  mkdirSync(SHOTS, { recursive: true });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./' + hashOf(CT));
  await expect(page.getByTestId('import-fail')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/personal-off-notice-dark.png` });
  await page.getByTestId('fail-open-settings').click();
  await page.getByTestId('set-personal-import').click();
  await expect(page.getByTestId('retry-import')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/settings-personal-on-dark.png` });
});
