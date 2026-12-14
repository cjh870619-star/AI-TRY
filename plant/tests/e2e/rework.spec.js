// 재작업 종단 테스트: 품질검수(90_review_qa.md) '중'·일부 '하', 보안(90_review_security.md) S1·S2·S7 — T3·T4 방식 재현
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { APP, DEV, DEMO, FIX, seed, plant, rec, readStore, expectInFirstScreen, trackErrors } from './helpers.js';

const PHOTO = FIX + 'plant-1600x1200.jpg';
const CATALOG = JSON.parse(readFileSync(new URL('../../src/data/plants.json', import.meta.url), 'utf8')).plants;
const byId = (id) => CATALOG.find((e) => e.id === id);
const MARKER = 'PN-SECRET-MARKER-7731';

/** 위치 정보(EXIF)와 표식 주석(COM) 세그먼트가 든 JPEG(보안팀 T3와 같은 구성) */
function jpegWithExifAndMarker() {
  const src = readFileSync(FIX + 'exif-gps-orient6.jpg');
  const text = Buffer.from(MARKER, 'latin1');
  const com = Buffer.concat([Buffer.from([0xff, 0xfe, 0, text.length + 2]), text]);
  return Buffer.concat([src.subarray(0, 2), com, src.subarray(2)]);
}
const backupFile = (plants, photos = [], records = []) => ({
  name: 'backup.json', mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify({ format: 'plant-note-backup', formatVersion: 1, plants, records, photos })),
});
async function importFile(page, file, mode = '지금 기록과 합치기') {
  await page.goto(page.url().split('#')[0] + '#/settings');
  const [ch] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: '백업 파일 불러오기' }).click()]);
  await ch.setFiles(file);
  await page.getByRole('button', { name: mode }).click();
  await expect(page.locator('#toast')).toContainText('불러왔어요');
}
/** 저장된 사진 전체 바이트(latin1 문자열) */
const storedPhotoBytes = (page) => page.evaluate(async () => {
  const db = await new Promise((res) => { const r = indexedDB.open('plant-note'); r.onsuccess = () => res(r.result); });
  const all = await new Promise((res) => { const q = db.transaction(['photos']).objectStore('photos').getAll(); q.onsuccess = () => res(q.result); });
  db.close();
  return all.map((p) => ({ id: p.id, mime: p.mime, main: String.fromCharCode(...new Uint8Array(p.main)), thumb: String.fromCharCode(...new Uint8Array(p.thumb)) }));
});

test.describe('QA 중1 — 375×667에서도 관리법 요약 5줄이 첫 화면에', () => {
  test.use({ viewport: { width: 375, height: 667 } });
  for (const id of ['dieffenbachia-seguine', 'monstera-deliciosa', 'epipremnum-aureum', 'echeveria-elegans']) {
    test(`${byId(id).nameKo}(시연 표시 있음, 긴 애칭)`, async ({ page }) => {
      const e = byId(id);
      await seed(page, { plants: [plant({ id: 'p1', nickname: '이름이 아주 긴 우리집 식물', catalogId: id, scientificName: e.scientificName })], settings: DEMO });
      await page.goto(APP + '#/plant/p1');
      const care = page.getByTestId('care-summary');
      for (const k of ['빛', '물', '온도', '습도', '주의']) await expect(care.locator('.k', { hasText: k })).toBeVisible();
      await expectInFirstScreen(page, care);
    });
  }
  test('흐름 ①(사진 → 이름 찾기 → 등록) 직후 상세에서도 요약 전체가 첫 화면', async ({ page }) => {
    await seed(page, { settings: DEMO });
    const [ch] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.finder').click()]);
    await ch.setFiles([PHOTO]);
    await page.locator('.id-btn').click();
    await page.locator('.cand').nth(0).getByRole('button', { name: '이걸로 등록' }).click();
    await expect(page.getByRole('heading', { level: 1, name: '스킨답서스' })).toBeVisible();
    await expectInFirstScreen(page, page.getByTestId('care-summary'));
  });
});

test.describe('QA 중2 — 주의 줄에 사람 독성', () => {
  const cases = [
    ['dieffenbachia-seguine', '사람도 먹으면 위험해요. 어린이 손이 닿지 않게 두세요.'],
    ['monstera-deliciosa', '사람도 씹거나 즙이 닿으면 탈이 날 수 있어요.'],
  ];
  for (const [id, line] of cases) {
    test(`${byId(id).nameKo}(humans: ${byId(id).toxicity.humans}) → "${line}"`, async ({ page }) => {
      await seed(page, { plants: [plant({ id: 'p1', catalogId: id, scientificName: byId(id).scientificName })] });
      await page.goto(APP + '#/plant/p1');
      const row = page.getByTestId('care-tox');
      await expect(row).toContainText('반려동물에게 독성이 있어요.');
      await expect(row).toContainText(line);
      await expect(row).toHaveClass(/warn/);
    });
  }
  test('사람 독성 미확인(파키라)은 사람 줄을 덧붙이지 않음', async ({ page }) => {
    await seed(page, { plants: [plant({ id: 'p1', catalogId: 'pachira-aquatica', scientificName: 'Pachira aquatica' })] });
    await page.goto(APP + '#/plant/p1');
    await expect(page.getByTestId('care-tox')).toHaveText(/반려동물에게 독성이 없다고 알려져 있어요\./);
    await expect(page.getByTestId('care-tox')).not.toContainText('사람');
  });
});

test.describe('보안 S1 — 백업에서 온 사진도 EXIF 없이 저장·전송(T3 재현)', () => {
  test('위치 정보·표식이 든 JPEG 백업 → 저장본에 없음 → [이름 찾기] 전송 본문에도 없음', async ({ page }) => {
    const jpg = jpegWithExifAndMarker();
    expect(jpg.includes(Buffer.from('Exif'))).toBe(true); // 시험 재료 확인
    expect(jpg.includes(Buffer.from(MARKER))).toBe(true);
    const dataUrl = `data:image/jpeg;base64,${jpg.toString('base64')}`;
    const u = plant({ id: 'u1', nickname: '이름 모를 식물 1', nameStatus: 'unknown', catalogId: null, scientificName: null, photoId: 'ph1' });

    // 개발 서버(가짜 키 E2E-FAKE-KEY) — 실제 전송 대신 요청을 가로채 본문을 검사
    await seed(page, {}, DEV);
    const sent = [];
    await page.route('https://my-api.plantnet.org/**', async (route) => {
      sent.push({ url: route.request().url(), body: route.request().postDataBuffer() });
      await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({ results: [{ score: 0.9, species: { scientificNameWithoutAuthor: 'Epipremnum aureum', genus: { scientificNameWithoutAuthor: 'Epipremnum' }, family: { scientificNameWithoutAuthor: 'Araceae' }, commonNames: ['Pothos'] } }], remainingIdentificationRequests: 400, version: 't' }) });
    });
    await importFile(page, backupFile([u], [{ id: 'ph1', mime: 'image/jpeg', main: dataUrl, thumb: dataUrl }]));

    const stored = await storedPhotoBytes(page);
    expect(stored.length).toBe(1);
    for (const part of ['main', 'thumb']) {
      expect(stored[0][part].startsWith('\xff\xd8\xff'), `${part}는 JPEG`).toBe(true);
      expect(stored[0][part].includes('Exif'), `${part}에 EXIF 없음`).toBe(false);
      expect(stored[0][part].includes(MARKER), `${part}에 표식 없음`).toBe(false);
    }

    await page.goto(DEV + '#/plant/u1');
    await page.getByRole('button', { name: '이름 찾기' }).first().click();
    await expect(page.locator('.id-btn')).toBeVisible();
    await page.locator('.id-btn').click();
    await expect(page.getByRole('heading', { name: '이 식물일까요?' })).toBeVisible();
    expect(sent.length).toBe(1);
    expect(new URL(sent[0].url).pathname).toBe('/v2/identify/all');
    const body = sent[0].body.toString('latin1');
    expect(body).toContain('\xff\xd8\xff'); // JPEG가 실려 있음
    expect(body.includes('Exif'), '전송 본문에 EXIF 없음').toBe(false);
    expect(body.includes(MARKER), '전송 본문에 표식 없음').toBe(false);
  });
  test('mime과 실제 바이트가 다른 사진이 든 백업은 거부', async ({ page }) => {
    await seed(page);
    await page.goto(APP + '#/settings');
    const png = `data:image/jpeg;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]).toString('base64')}`;
    const [ch] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: '백업 파일 불러오기' }).click()]);
    await ch.setFiles(backupFile([plant({ id: 'p1', photoId: 'ph1' })], [{ id: 'ph1', mime: 'image/jpeg', main: png, thumb: png }]));
    await expect(page.getByRole('alertdialog')).toContainText('백업 파일이 아니거나 손상됐어요');
  });
});

test.describe('보안 S2 — 프로토타입 이름이 든 백업·주소에도 앱이 정상 시작(T4 재현)', () => {
  for (const bad of ['__proto__', 'constructor']) {
    test(`catalogId "${bad}" 백업 가져오기 → 새로 고침 후에도 정상, '이름 모름'으로`, async ({ page }) => {
      const errs = trackErrors(page);
      await seed(page);
      await importFile(page, backupFile([plant({ id: 'p1', nickname: '조작', catalogId: bad, scientificName: 'X y' })], [], [rec('p1', 3)]));
      await page.reload();
      await page.goto(APP + '#/today');
      await expect(page.locator('.tabbar')).toBeVisible();
      await expect(page.getByTestId('recovery')).toHaveCount(0);
      expect((await readStore(page, 'plants'))[0]).toMatchObject({ catalogId: null, nameStatus: 'unknown' });
      await page.goto(APP + '#/plant/p1');
      await expect(page.getByRole('heading', { level: 1, name: '조작' })).toBeVisible();
      await expect(page.locator('.unknown-banner .t')).toHaveText('아직 이름을 몰라요');
      expect(errs).toEqual([]);
    });
  }
  test("식물 id·기록 plantId가 '__proto__'인 백업 → 새로 고침 후에도 정상", async ({ page }) => {
    const errs = trackErrors(page);
    await seed(page);
    await importFile(page, backupFile([plant({ id: '__proto__', nickname: '프로토' })], [], [rec('__proto__', 2)]));
    await page.reload();
    await page.goto(APP + '#/plants');
    await expect(page.locator('.tile', { hasText: '프로토' })).toBeVisible();
    await expect(page.getByTestId('recovery')).toHaveCount(0);
    expect(errs).toEqual([]);
  });
  test('저장소에 이미 catalogId "__proto__"가 있어도(가져오기 검사 이전 데이터) 시작 화면이 열림', async ({ page }) => {
    const errs = trackErrors(page);
    await seed(page, { plants: [plant({ id: 'p1', nickname: '옛날', catalogId: '__proto__' }), plant({ id: 'p2', nickname: '생성자', catalogId: 'constructor' })], records: [rec('p1', 20)] });
    await expect(page.locator('.tcard', { hasText: '옛날' })).toBeVisible();
    await page.goto(APP + '#/plant/p2');
    await expect(page.getByRole('heading', { level: 1, name: '생성자' })).toBeVisible();
    expect(errs).toEqual([]);
  });
  for (const [h, msg] of [['#/catalog/constructor', '도감에 없는 항목이에요'], ['#/catalog/__proto__', '도감에 없는 항목이에요'], ['#/catalog/toString', '도감에 없는 항목이에요'], ['#/catalog/%3Csvg%3E', '도감에 없는 항목이에요'], ['#/plant/constructor', '식물을 찾을 수 없어요'], ['#/plant/..%2F..', '식물을 찾을 수 없어요']]) {
    test(`주소 ${h} → '${msg}'`, async ({ page }) => {
      const errs = trackErrors(page);
      await seed(page);
      await page.goto(APP + h);
      await expect(page.locator('.empty .h-display')).toHaveText(msg);
      expect(errs).toEqual([]);
    });
  }
  test('화면을 그리다 예외가 나면 복구 화면 → 백업 파일 만들기·설정 열기 가능', async ({ page }) => {
    const broken = (id, nick) => { const p = plant({ id, nickname: nick }); delete p.createdAt; return p; }; // 정렬 중 예외를 일부러 냄
    await seed(page, { plants: [broken('b1', '하나'), broken('b2', '둘')] });
    await expect(page.getByTestId('recovery')).toBeVisible();
    await expect(page.getByTestId('recovery')).toContainText('화면을 여는 중 문제가 생겼어요');
    await expect(page.locator('.tabbar')).toBeVisible();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '백업 파일 만들기' }).click()]);
    const saved = JSON.parse(readFileSync(await dl.path(), 'utf8'));
    expect(saved.plants.map((p) => p.nickname).sort()).toEqual(['둘', '하나']);
    await page.getByRole('button', { name: '설정·백업 열기' }).click();
    await expect(page.getByRole('button', { name: '백업 파일 불러오기' })).toBeVisible();
  });
});

test.describe('하 지적(쉬운 것)', () => {
  test('보안 S7: 운영 빌드에서 ?mock=1은 무시, 설정의 시연 모드 스위치는 동작', async ({ page }) => {
    await seed(page, {}, APP + '?mock=1');
    await expect(page.locator('#demoFlag')).toBeHidden();
    const [ch] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.finder').click()]);
    await ch.setFiles([PHOTO]);
    await expect(page.getByTestId('not-configured')).toBeVisible();
    await page.goto(APP + '#/settings');
    await page.getByRole('switch', { name: /시연 모드/ }).click();
    await expect(page.locator('#demoFlag')).toBeVisible();
  });
  test('도감 상세 독성 상자: 독성 없음은 중립색·정보 아이콘, 독성 있음·모름은 주의색', async ({ page }) => {
    await seed(page);
    await page.goto(APP + '#/catalog/echeveria-elegans');
    await expect(page.getByTestId('dex-tox')).toHaveClass(/safe/);
    await expect(page.getByTestId('dex-tox').locator('use')).toHaveAttribute('href', '#i-info');
    const safeBg = await page.getByTestId('dex-tox').evaluate((el) => getComputedStyle(el).backgroundColor);
    for (const id of ['dieffenbachia-seguine', 'pilea-peperomioides']) {
      await page.goto(APP + `#/catalog/${id}`);
      await expect(page.getByTestId('dex-tox')).not.toHaveClass(/safe/);
      expect(await page.getByTestId('dex-tox').evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(safeBg);
    }
  });
  test('오늘 카드: 애칭이 국명과 같으면 부제에 국명을 겹쳐 쓰지 않음', async ({ page }) => {
    await seed(page, { plants: [plant({ id: 'a', nickname: '스킨답서스', catalogId: 'epipremnum-aureum', scientificName: 'Epipremnum aureum', location: '' }), plant({ id: 'b', nickname: '몬스테라', location: '거실' })], records: [rec('a', 20), rec('b', 20)] });
    await expect(page.locator('.tcard', { hasText: '스킨답서스' }).locator('.kind')).toHaveCount(0);
    await expect(page.locator('.tcard', { hasText: '몬스테라' }).locator('.kind')).toHaveText('거실');
  });
  test('숫자로 끝나는 애칭의 등록 알림 조사: "이름 모를 식물 1을"', async ({ page }) => {
    await seed(page);
    await page.goto(APP + '#/add');
    await page.getByRole('button', { name: /이름 모르고 먼저 등록/ }).click();
    await expect(page.locator('#toast')).toContainText('이름 모를 식물 1을 내 식물에 등록했어요');
  });
  test('에케베리아 도감 상세: 여름 21~30일, 여름 문구는 쉬는 시기', async ({ page }) => {
    await seed(page);
    await page.goto(APP + '#/catalog/echeveria-elegans');
    await expect(page.locator('.seasons div', { hasText: '여름' })).toContainText('21~30일');
    await expect(page.locator('.seasons div', { hasText: '봄' })).toContainText('14~21일');
  });
});
