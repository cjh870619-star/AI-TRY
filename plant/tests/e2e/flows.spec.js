// E7 핵심 흐름 ①②③ 종단 테스트 + 11_plan 1-3 표 탭 수 검증
import { test, expect } from '@playwright/test';
import { APP, DEV, DEMO, FIX, seed, plant, rec, readStore, tapCounter, expectInFirstScreen, trackExternal, trackErrors } from './helpers.js';

const PHOTO = FIX + 'plant-1600x1200.jpg';

test.describe('흐름 ① 사진으로 이름 찾기 → 후보 → 등록 (시연 모드)', () => {
  test('하단 탭에서 시작: 3단계 이내, 등록 후 관리법이 첫 화면에 보임', async ({ page }) => {
    const ext = trackExternal(page);
    const errs = trackErrors(page);
    await seed(page, { settings: DEMO });
    await expect(page.locator('#demoFlag')).toBeVisible();
    const c = tapCounter(page);
    await c.pick(page.getByRole('button', { name: '이름 찾기' }).last(), [PHOTO], '탭 이름 찾기 + 사진 고르기');
    await expect(page.locator('.photo-main img')).toBeVisible();
    await expect(page.getByText('[이름 찾기]를 누르면 사진이 Pl@ntNet')).toBeVisible();
    await c.tap(page.locator('.id-btn'), '[이름 찾기]');
    await expect(page.getByRole('heading', { name: '이 식물일까요?' })).toBeVisible({ timeout: 10000 });
    const cards = page.locator('.cand');
    await expect(cards).toHaveCount(3);
    await expect(cards.nth(0)).toContainText('가능성 높음');
    await expect(cards.nth(0)).toContainText('스킨답서스');
    await expect(cards.nth(1)).toContainText('산세베리아 무리');
    await expect(cards.nth(1).locator('.members button')).toHaveText(['산세베리아', '스투키']);
    await expect(cards.nth(2)).toContainText('도감에 없는 식물이에요');
    await expect(cards.nth(2)).toContainText('Alocasia macrorrhizos');
    await c.tap(cards.nth(0).getByRole('button', { name: '이걸로 등록' }), '[이걸로 등록]');
    await expect(page.getByRole('heading', { level: 1, name: '스킨답서스' })).toBeVisible();
    await expectInFirstScreen(page, page.getByTestId('care-summary'));
    await expect(page.locator('#toast')).toContainText('스킨답서스를 내 식물에 등록했어요');
    expect(c.n, c.log.join(' → ')).toBeLessThanOrEqual(3);
    // 저장된 대표 사진에 EXIF 없음(위치 정보 제거)
    const photos = await readStore(page, 'photos');
    expect(photos.length).toBe(1);
    const head = String.fromCharCode(...photos[0].main.slice(0, 40));
    expect(head.includes('Exif')).toBe(false);
    const plants = await readStore(page, 'plants');
    expect(plants[0]).toMatchObject({ catalogId: 'epipremnum-aureum', nameStatus: 'confirmed', nickname: '스킨답서스' });
    expect(plants[0].idHistory[0].topScientificName).toBe('Epipremnum aureum');
    expect(ext, '외부 요청 없음(시연)').toEqual([]);
    expect(errs).toEqual([]);
  });

  test('오늘 화면 버튼에서 시작해도 3단계', async ({ page }) => {
    await seed(page, { settings: DEMO });
    const c = tapCounter(page);
    await c.pick(page.locator('.finder'), [PHOTO], 'S1 [이름 모르는 식물이 있나요?] + 사진');
    await c.tap(page.locator('.id-btn'), '[이름 찾기]');
    await c.tap(page.locator('.cand').nth(0).getByRole('button', { name: '이걸로 등록' }), '[이걸로 등록]');
    await expect(page.getByTestId('care-summary')).toBeVisible();
    expect(c.n).toBe(3);
  });

  test('같은 무리(속 일치) 후보: 안내 문구 + 확인 대화상자 1회 후 스투키 등록(4단계, 가능성 낮음과 같은 예외 — QA 중4 PM 결정)', async ({ page }) => {
    await seed(page, { settings: DEMO });
    const c = tapCounter(page);
    await c.pick(page.getByRole('button', { name: '이름 찾기' }).last(), [PHOTO], '사진');
    await c.tap(page.locator('.id-btn'), '[이름 찾기]');
    const card = page.locator('.cand').nth(1);
    await expect(card.getByTestId('genus-warn')).toHaveText('같은 무리라도 물 주는 법이 크게 달라요. 잎 모양을 도감 사진·특징과 비교해 골라 주세요.');
    const warnBox = await card.getByTestId('genus-warn').boundingBox();
    const listBox = await card.locator('.members').boundingBox();
    expect(warnBox.y + warnBox.height).toBeLessThanOrEqual(listBox.y); // 목록 바로 위
    await c.tap(card.getByRole('button', { name: '스투키' }), '[스투키]');
    await expect(page.getByRole('alertdialog')).toContainText('같은 무리 중에서 고른 이름이에요. 이걸로 등록할까요?');
    await c.tap(page.getByRole('button', { name: '등록할게요' }), '[등록할게요]');
    await expect(page.getByRole('heading', { level: 1, name: '스투키' })).toBeVisible();
    expect(c.n).toBe(4);
  });
  test('같은 무리 확인에서 [다시 볼게요] → 등록 안 됨, 후보 화면 그대로', async ({ page }) => {
    await seed(page, { settings: DEMO });
    const [ch] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.finder').click()]);
    await ch.setFiles([PHOTO]);
    await page.locator('.id-btn').click();
    await page.locator('.cand').nth(1).getByRole('button', { name: '산세베리아' }).click();
    await page.getByRole('button', { name: '다시 볼게요' }).click();
    await expect(page.getByRole('heading', { name: '이 식물일까요?' })).toBeVisible();
    expect(await readStore(page, 'plants')).toEqual([]);
  });

  test('1순위가 가능성 낮음: 렌즈 안내 펼침 + 확인 대화상자 1회(4단계, 기획서 예외)', async ({ page }) => {
    await seed(page, {}, DEV + '?mock=low');
    const c = tapCounter(page);
    await c.pick(page.getByRole('button', { name: '이름 찾기' }).last(), [PHOTO], '사진');
    await c.tap(page.locator('.id-btn'), '[이름 찾기]');
    await expect(page.locator('.lens .lh').first()).toHaveText('휴대폰으로도 찾아볼 수 있어요');
    await expect(page.locator('.cand').first()).toContainText('가능성 낮음');
    await c.tap(page.locator('.cand').nth(1).getByRole('button', { name: '이걸로 등록' }), '[이걸로 등록]');
    await expect(page.getByRole('alertdialog')).toContainText('확실하지 않아요. 그래도 등록할까요?');
    await c.tap(page.getByRole('button', { name: '등록할게요' }), '[등록할게요]');
    await expect(page.getByRole('heading', { level: 1, name: '아이비' })).toBeVisible();
    expect(c.n).toBe(4);
  });

  test('후보 카드를 길게 누르면 일치 정도(%)', async ({ page }) => {
    await seed(page, { settings: DEMO });
    const [ch] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.finder').click()]);
    await ch.setFiles([PHOTO]);
    await page.locator('.id-btn').click();
    const card = page.locator('.cand').first();
    await expect(card.locator('.pct')).toBeHidden();
    await card.locator('.feat').click({ delay: 700 });
    await expect(card.locator('.pct')).toHaveText('일치 정도 82%');
  });

  test('①-보조: 이름 모르고 먼저 등록(내 식물 [+] → 1탭 저장)', async ({ page }) => {
    await seed(page);
    await page.getByRole('button', { name: '내 식물' }).click();
    const c = tapCounter(page);
    await c.tap(page.getByRole('button', { name: '식물 추가' }).first(), '[+]');
    await expect(page.getByRole('heading', { name: '어떻게 추가할까요?' })).toBeVisible();
    await c.tap(page.getByRole('button', { name: /이름 모르고 먼저 등록/ }), '[이름 모르고 먼저 등록]');
    await expect(page.getByRole('heading', { level: 1, name: '이름 모를 식물 1' })).toBeVisible();
    await expect(page.getByText('임시 주기예요. 흙을 만져 보고 말랐을 때만 주세요.')).toBeVisible();
    expect(c.n).toBeLessThanOrEqual(3);
  });

  test('도감에 없는 후보 [이 이름으로 등록] → 도감에 없음 표시', async ({ page }) => {
    await seed(page, { settings: DEMO });
    const [ch] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.finder').click()]);
    await ch.setFiles([PHOTO]);
    await page.locator('.id-btn').click();
    await page.locator('.cand').nth(2).getByRole('button', { name: '이 이름으로 등록' }).click();
    await page.getByRole('button', { name: '등록할게요' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Alocasia macrorrhizos' })).toBeVisible();
    await expect(page.getByText('도감에 없는 식물이에요. 관리법은 직접 적어 두세요.')).toBeVisible();
    expect((await readStore(page, 'plants'))[0]).toMatchObject({ nameStatus: 'not_in_catalog', commonNameRef: 'Giant taro' });
  });
});

test.describe('흐름 ② 오늘 물 줄 식물 확인 → 물 준 기록', () => {
  test('앱 열기 → [물 줬어요] 1단계, 다음 날짜 갱신, 되돌리기', async ({ page }) => {
    const p1 = plant({ id: 'p1', nickname: '몬디' });
    const p2 = plant({ id: 'p2', nickname: '스투', catalogId: 'dracaena-angolensis', scientificName: 'Dracaena angolensis' });
    await seed(page, { plants: [p1, p2], records: [rec('p1', 10), rec('p2', 40)] });
    await expect(page.locator('.tcard')).toHaveCount(2);
    await expect(page.locator('#badge')).toHaveText('2');
    const card = page.locator('.tcard', { hasText: '몬디' });
    await expect(card).toContainText('일 지남');
    const c = tapCounter(page);
    await c.tap(card.getByRole('button', { name: '물 줬어요' }), '[물 줬어요]');
    await expect(page.locator('#toast')).toContainText('물 준 날을 기록했어요. 다음 확인은');
    await expect(page.locator('.tcard')).toHaveCount(1);
    expect(c.n).toBe(1);
    const recs = await readStore(page, 'records');
    expect(recs.filter((r) => r.plantId === 'p1' && r.type === 'water').length).toBe(2);
    await page.getByRole('button', { name: '되돌리기' }).click();
    await expect(page.locator('.tcard')).toHaveCount(2);
    expect((await readStore(page, 'records')).filter((r) => r.plantId === 'p1').length).toBe(1);
  });

  test('[아직 젖어 있어요] → 이틀 뒤, [모두 물 줬어요] → 빈 상태', async ({ page }) => {
    await seed(page, { plants: [plant({ id: 'p1', nickname: '몬디' }), plant({ id: 'p2', nickname: '두번째' })], records: [rec('p1', 10), rec('p2', 10)] });
    await page.locator('.tcard', { hasText: '몬디' }).getByRole('button', { name: '아직 젖어 있어요' }).click();
    await expect(page.locator('#toast')).toContainText('이틀 뒤에 다시 보여 드릴게요');
    await expect(page.locator('.tcard')).toHaveCount(1);
    await page.getByRole('button', { name: '모두 물 줬어요' }).click();
    await expect(page.locator('#toast')).toContainText('1개 식물에 물 준 날을 기록했어요');
    await expect(page.getByText('오늘 확인할 식물을 모두 돌봤어요')).toBeVisible();
  });
});

test.describe('흐름 ③ 내 식물 관리법 보기', () => {
  test('카드 탭 1번 → 관리법 요약이 첫 화면, [관리법 전체 보기] → 도감 상세', async ({ page }) => {
    await seed(page, { plants: [plant({ id: 'p1' })], records: [rec('p1', 10)] });
    const c = tapCounter(page);
    await c.tap(page.locator('.tcard .who').nth(1), '식물 카드');
    await expect(page.getByRole('heading', { level: 1, name: '몬디' })).toBeVisible();
    const care = page.getByTestId('care-summary');
    await expectInFirstScreen(page, care);
    for (const k of ['빛', '물', '온도', '습도', '주의']) await expect(care.locator('.k', { hasText: k })).toBeVisible();
    expect(c.n).toBe(1);
    await c.tap(page.getByRole('button', { name: '관리법 전체 보기' }), '[관리법 전체 보기]');
    await expect(page.getByRole('heading', { level: 1, name: '몬스테라' })).toBeVisible();
    await expect(page.locator('.seasons div')).toHaveCount(4);
    await expect(page.getByText('내 식물: 몬디')).toBeVisible();
    expect(c.n).toBe(2);
  });

  test('내 식물 탭에서 시작해도 1단계', async ({ page }) => {
    await seed(page, { plants: [plant({ id: 'p1' })], records: [rec('p1', 1)] });
    await page.getByRole('button', { name: '내 식물' }).click();
    const c = tapCounter(page);
    await c.tap(page.locator('.tile', { hasText: '몬디' }), '타일');
    await expectInFirstScreen(page, page.getByTestId('care-summary'));
    expect(c.n).toBe(1);
  });
});

test.describe('이름 찾기 오류·설정 없음(2-6)', () => {
  for (const [mock, title] of [['notfound', '사진에서 식물을 찾지 못했어요'], ['limit', '오늘 이름 찾기 횟수를 다 썼어요'], ['timeout', '응답이 늦어요'], ['unavailable', '지금은 이름 찾기를 쓸 수 없어요'], ['server', '잠시 후 다시 시도해 주세요']]) {
    test(`시연 오류 ${mock}`, async ({ page }) => {
      await seed(page, {}, DEV + `?mock=${mock}`);
      const [ch] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.finder').click()]);
      await ch.setFiles([PHOTO]);
      await page.locator('.id-btn').click();
      await expect(page.getByRole('heading', { name: title })).toBeVisible({ timeout: 10000 });
      // 어떤 오류에서도 고른 사진으로 이름 모름 등록 가능
      await page.getByRole('button', { name: '이름 모르고 먼저 등록' }).click();
      await expect(page.getByRole('heading', { level: 1, name: '이름 모를 식물 1' })).toBeVisible();
      expect((await readStore(page, 'photos')).length).toBe(1);
    });
  }
  test('오프라인 → 전송 안 하고 E-01', async ({ page, context }) => {
    await seed(page, { settings: DEMO });
    const [ch] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.finder').click()]);
    await ch.setFiles([PHOTO]);
    await context.setOffline(true);
    await page.locator('.id-btn').click();
    await expect(page.getByRole('heading', { name: '인터넷이 연결되지 않아 이름을 찾을 수 없어요' })).toBeVisible();
    await expect(page.locator('.lens .lh')).toHaveText('휴대폰으로도 찾아볼 수 있어요');
    await context.setOffline(false);
  });
  test('키가 비어 있고 시연 모드가 아니면 "설정이 아직 안 됐어요" + 렌즈 안내, 외부 전송 없음', async ({ page }) => {
    const ext = trackExternal(page);
    await seed(page);
    await expect(page.locator('#demoFlag')).toBeHidden();
    const [ch] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.finder').click()]);
    await ch.setFiles([PHOTO]);
    await expect(page.getByTestId('not-configured')).toContainText('설정이 아직 안 됐어요');
    await expect(page.locator('.lens .lh')).toHaveText('휴대폰으로도 찾아볼 수 있어요');
    await expect(page.locator('.id-btn')).toHaveCount(0);
    expect(ext).toEqual([]);
  });
  test('읽을 수 없는 사진 → E-08', async ({ page }) => {
    await seed(page, { settings: DEMO });
    const [ch] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.finder').click()]);
    await ch.setFiles([FIX + 'not-image.jpg']);
    await expect(page.getByRole('heading', { name: '이 사진은 읽을 수 없어요' })).toBeVisible();
  });
  test('사진 6장 → 앞 5장만, 안내 문구', async ({ page }) => {
    await seed(page, { settings: DEMO });
    const [ch] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.finder').click()]);
    await ch.setFiles(Array(6).fill(PHOTO));
    await expect(page.getByText('5장까지 쓸 수 있어요. 앞의 5장만 담았어요.')).toBeVisible();
    await expect(page.locator('.thumbs img')).toHaveCount(5);
  });
});

test.describe('이름 모름 → 나중에 이름 정하기(2-8)', () => {
  test('상세 [이름 찾기] → 저장된 사진으로 바로 판별 → 같은 식물에 이름이 붙고 기록 유지', async ({ page }) => {
    const u = plant({ id: 'u1', nickname: '이름 모를 식물 1', nameStatus: 'unknown', catalogId: null, scientificName: null });
    await seed(page, { plants: [u], records: [rec('u1', 3)], settings: DEMO });
    await page.goto(APP + '#/plant/u1');
    const [ch] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: '이름 찾기' }).first().click()]);
    await ch.setFiles([PHOTO]);
    await page.locator('.id-btn').click();
    await page.locator('.cand').nth(0).getByRole('button', { name: '이걸로 등록' }).click();
    await expect(page.getByText('이름을 정했어요. 기록과 사진은 그대로예요.')).toBeVisible();
    const plants = await readStore(page, 'plants');
    expect(plants.length).toBe(1);
    expect(plants[0]).toMatchObject({ id: 'u1', nickname: '이름 모를 식물 1', catalogId: 'epipremnum-aureum', nameStatus: 'confirmed' });
    expect((await readStore(page, 'records')).length).toBe(1);
  });
  test('렌즈 안내 [도감에서 찾기] → 검색 → [이 식물로 정하기]', async ({ page }) => {
    const u = plant({ id: 'u1', nickname: '이름 모를 식물 1', nameStatus: 'unknown', catalogId: null, scientificName: null });
    await seed(page, { plants: [u] });
    await page.goto(APP + '#/plant/u1');
    await page.getByText('다른 방법으로도 확인해 보기').click();
    await page.getByRole('button', { name: '도감에서 찾기' }).click();
    await page.getByRole('searchbox', { name: '도감 검색' }).fill('Sansevieria trifasciata');
    await expect(page.locator('.cat')).toHaveCount(1);
    await page.locator('.cat').first().click();
    await page.getByRole('button', { name: '이 식물로 정하기' }).click();
    await expect(page.getByRole('heading', { level: 1, name: '이름 모를 식물 1' })).toBeVisible();
    await expect(page.locator('.hero .ko')).toHaveText('산세베리아');
  });
});

test.describe('기록·주기·백업·캘린더', () => {
  test('기록 추가 시트: 비료 기록, 미래 날짜 막기', async ({ page }) => {
    await seed(page, { plants: [plant({ id: 'p1' })] });
    await page.goto(APP + '#/plant/p1');
    await page.getByRole('button', { name: '기록 추가' }).last().click();
    await page.getByRole('button', { name: '비료' }).click();
    await page.locator('#recMemo').fill('<b>액비</b> 반 농도');
    await page.getByRole('button', { name: '저장' }).click();
    await expect(page.locator('#toast')).toContainText('기록했어요');
    await expect(page.locator('.tl .memo').first()).toHaveText('<b>액비</b> 반 농도'); // 이스케이프되어 글자 그대로
  });
  test('주기 바꾸기: 10일 저장 → 내가 정한 주기, 되돌리기', async ({ page }) => {
    await seed(page, { plants: [plant({ id: 'p1' })], records: [rec('p1', 1)] });
    await page.goto(APP + '#/plant/p1');
    await page.getByRole('button', { name: '바꾸기', exact: true }).click();
    const start = parseInt(await page.locator('#cycVal').innerText(), 10);
    for (let i = start; i < 10; i++) await page.getByRole('button', { name: '하루 늘리기' }).click();
    await page.getByRole('button', { name: '저장' }).click();
    await expect(page.locator('.cycle .t')).toHaveText('이번 계절 10일마다 확인');
    await expect(page.locator('.cycle .s')).toHaveText('내가 정한 주기');
    await page.getByRole('button', { name: '바꾸기', exact: true }).click();
    await page.getByRole('button', { name: '도감 기준으로 되돌리기' }).click();
    await expect(page.locator('.cycle .s')).toContainText('도감 기준');
  });
  test('백업 만들기 → 모두 지움 → 불러오기(합치기) 왕복', async ({ page }) => {
    await seed(page, { plants: [plant({ id: 'p1' }), plant({ id: 'p2', nickname: '둘' })], records: [rec('p1', 2), rec('p2', 3, 'note', '메모')] });
    await page.goto(APP + '#/settings');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '백업 파일 만들기' }).click()]);
    expect(dl.suggestedFilename()).toMatch(/^plant-note-backup-\d{8}-\d{4}\.json$/);
    const path = await dl.path();
    await expect(page.getByTestId('last-backup')).not.toHaveText('아직 없어요');
    await seed(page, {}, APP + '#/settings');
    const [ch] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: '백업 파일 불러오기' }).click()]);
    await ch.setFiles(path);
    await expect(page.getByRole('alertdialog')).toContainText('식물 2개, 기록 2개, 사진 0장이 들어 있어요.');
    await page.getByRole('button', { name: '지금 기록과 합치기' }).click();
    await expect(page.locator('#toast')).toContainText('불러왔어요. 식물 2개, 기록 2개');
    expect((await readStore(page, 'plants')).length).toBe(2);
  });
  test('손상된 백업 파일 → 거부, 데이터 그대로', async ({ page }) => {
    await seed(page, { plants: [plant({ id: 'p1' })] });
    await page.goto(APP + '#/settings');
    const [ch] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: '백업 파일 불러오기' }).click()]);
    await ch.setFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"plant-note-backup","formatVersion":1,"plants":[{"id":"<x>"}],"records":[]}') });
    await expect(page.getByRole('alertdialog')).toContainText('백업 파일이 아니거나 손상됐어요. 아무것도 바뀌지 않았어요.');
    expect((await readStore(page, 'plants')).length).toBe(1);
  });
  test('캘린더 .ics 내려받기(Blob 링크)', async ({ page }) => {
    await seed(page);
    await page.goto(APP + '#/settings');
    await page.getByRole('button', { name: '이틀마다' }).click();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /아이폰 캘린더에 일정 추가/ }).click()]);
    expect(dl.suggestedFilename()).toBe('plant-note-reminder.ics');
    const text = (await import('node:fs')).readFileSync(await dl.path(), 'utf8');
    expect(text.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(text).toContain('RRULE:FREQ=DAILY;INTERVAL=2');
    expect(text).toContain('\r\nUID:plant-note-daily-check@127.0.0.1\r\n');
    expect(text).toContain('URL:http://127.0.0.1:4173/plant-note/');
    await expect(page.locator('#toast')).toContainText('캘린더에 추가하는 화면이 열려요');
  });
});

test('하단 탭 4개가 모든 주요 화면에 보임 + 금지 기능 없음', async ({ page }) => {
  await seed(page, { plants: [plant({ id: 'p1' })] });
  for (const h of ['#/today', '#/plants', '#/plant/p1', '#/add', '#/catalog', '#/catalog/hoya-carnosa', '#/settings', '#/find']) {
    await page.goto(APP + h);
    await expect(page.locator('.tabbar .tab')).toHaveText(['오늘', '내 식물', '이름 찾기', '도감'].map((t) => new RegExp(t)));
    // '광고·분석 도구는 쓰지 않아요'라는 고지 문장은 기능이 아니므로 빼고 검사
    const body = (await page.locator('body').innerText()).replace('광고·분석 도구는 쓰지 않아요', '');
    expect(body).not.toMatch(/로그인|회원가입|계정|구매|쇼핑|장바구니|광고|공유하기|커뮤니티/);
    expect(body).not.toMatch(/\b(score|API|JSON|EXIF|HTTP|UTC|IndexedDB)\b|\.ics|401|403|404|429/);
  }
});
