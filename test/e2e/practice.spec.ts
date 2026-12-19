// 연습 평가 e2e(개발팀 C 2차): 가짜 마이크 WAV(test/gen/eval-fixtures.ts 연습 시퀀스: C·Am·F·G7 각 1마디, 박마다 다운,
// 2마디 4박 안 침 / 3마디 2박 2번 줄 막음 / 4마디 1박 120ms 빠름 / 4마디 3박 G7 대신 C)로 결과 화면 판정이 라벨과 일치하는지.
// 가짜 마이크는 앱의 클릭을 듣지 못하므로 __ukeE2E.beat0FileSec로 '박 0 = 파일 4.0초'를 알려 박을 맞춘다(그 밖은 실제 경로).
import { type Page } from '@playwright/test';
import { test, expect } from './fixtures.ts';
import { deflateRawSync } from 'node:zlib';
import { calibSequence, practiceLabels, PRACTICE } from '../gen/eval-fixtures.ts';
import { CalibRecorder } from '../../src/practice/calib-recorder.ts';

const b64url = (b: Buffer) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hashOf = (p: object) => '#import=' + b64url(deflateRawSync(Buffer.from(JSON.stringify(p), 'utf8')));

/** 브라우저 AudioContext와 같은 sampleRate로 보정 시퀀스를 만들어 Node에서 보정값을 계산(보정 화면 자체는 calib.spec.ts가 확인) */
function nodeCalibration(SR: number) {
  const r = new CalibRecorder(SR, 'standard');
  const x = calibSequence(SR);
  for (let i = 0; i < x.length; i += 1024) {
    r.push(x.subarray(i, Math.min(x.length, i + 1024)), i / SR);
    if ((i / 1024) % 12 === 0) { r.stepQuiet(); r.stepStrings(); }
  }
  r.stepQuiet(); r.stepStrings();
  // 지연 20ms: 크롬 가짜 마이크가 파일을 흘려보내기 시작할 때의 입력 지연(실측 10~31ms)을 보정값으로 둔다(실기기의 지연 보정과 같은 역할)
  const c = r.build({ latencyMs: 20, method: 'tap' })!;
  return { ...c, noiseFloorDb: Array.from(c.noiseFloorDb), id: 'e2e-cal', createdAt: Date.now() };
}

/**
 * 연주 WAV는 코드 스트로크뿐이라 개방현 점검은 준비 화면에서 '건너뛰기'로 끈다(점검 자체는 calib.spec.ts에서 확인).
 * 점검을 시작했다가 건너뛰면 그때 연 마이크 스트림이 가짜 WAV 재생을 먼저 시작시켜 시간축이 어긋난다(실측 −68ms) — 그래서 준비 화면에서 끈다.
 */
async function skipTuneCheck(page: Page) {
  await expect(page.getByTestId('practice-go')).toHaveText(/줄 점검 후 시작/);
  await page.getByTestId('tune-option').getByRole('radio', { name: '건너뛰기' }).click();
  await expect(page.getByTestId('practice-go')).toHaveText(/^시작$/);
}

export async function seedCalibration(page: Page) {
  const sr = await page.evaluate(async () => { const c = new AudioContext(); const r = c.sampleRate; await c.close(); return r; });
  console.log('[practice] AudioContext sampleRate', sr);
  const cal = nodeCalibration(sr);
  await page.evaluate(async (c) => {
    const db = await new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open('uke'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    await new Promise<void>((res, rej) => {
      const tx = db.transaction('calibrations', 'readwrite');
      tx.objectStore('calibrations').put({ ...c, noiseFloorDb: new Float32Array(c.noiseFloorDb) });
      tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error);
    });
    db.close();
  }, cal);
}

test('연습 평가: 카운트인 → 실시간 판정 → 결과가 라벨과 일치 → 기록 저장', async ({ page }) => {
  test.setTimeout(90_000);
  // 화면 꺼짐 방지: 요청·해제를 기록하는 가짜 wakeLock
  await page.addInitScript(() => {
    const w = window as unknown as { __wake: string[] };
    w.__wake = [];
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { w.__wake.push('request'); return { released: false, release: async () => { w.__wake.push('release'); }, addEventListener() {} }; } } });
  });
  await page.addInitScript((b0) => { (window as unknown as { __ukeE2E: unknown }).__ukeE2E = { beat0FileSec: b0 }; }, PRACTICE.beat0);
  await page.goto('./');
  await expect(page.locator('.app')).toHaveAttribute('data-ready', '1');
  await seedCalibration(page);
  await page.goto('about:blank');
  await page.goto('./' + hashOf({ v: 1, url: '', title: '가짜 연습곡', text: PRACTICE.chordpro }));
  await page.getByTestId('import-save').click();
  await expect(page.getByTestId('song-screen')).toBeVisible();
  await page.getByTestId('practice-start').click();
  await expect(page.getByTestId('practice-setup')).toBeVisible();
  await expect(page.getByTestId('need-calib')).toHaveCount(0);
  await expect(page.getByTestId('practice-bpm-value')).toHaveText(String(PRACTICE.bpm));
  await page.getByTestId('practice-output').getByRole('radio', { name: '이어폰' }).click();
  await skipTuneCheck(page);
  await page.getByTestId('practice-go').click();
  await expect(page.getByTestId('practice-run')).toBeVisible();
  // 진행 중 화면: 판정 칸이 생긴다
  await expect(page.getByTestId('verdict-chord')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('practice-run')).toHaveAttribute('data-wake', 'on');
  await expect(page.getByTestId('wake-notice')).toHaveCount(0);
  await expect(page.getByTestId('noisy')).toHaveCount(0); // 조용한 방(보정과 같은 잡음)에서 소음 경고 없음
  await expect(page.getByTestId('practice-result')).toBeVisible({ timeout: 30_000 });
  // 대표 요청(12. 18.): 맨 위 글 요약, 마디별 상세는 접혀 있다가 펼치면 보임
  await expect(page.getByTestId('res-feedback').locator('.fb-head')).not.toBeEmpty();
  await expect(page.getByTestId('res-feedback').locator('.fb-points li').first()).toBeVisible();
  // 리텐션 1차 ⑥: 코드 93%로 끝까지 → 첫 완주 한 줄
  await expect(page.getByTestId('res-first-finish')).toContainText("'가짜 연습곡'을 처음으로 끝까지 쳤습니다");
  await expect(page.getByTestId('res-bars')).toBeHidden();
  await page.getByTestId('res-more').locator('summary').click();
  await expect(page.getByTestId('res-bars')).toBeVisible();
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/practice-result.png`, fullPage: true });

  const got = await page.getByTestId('res-detail').locator('li').evaluateAll((els) => els.map((e) => ({
    beat: Number(e.getAttribute('data-beat')), off: e.getAttribute('data-offset'), chord: e.getAttribute('data-chord'), timing: e.getAttribute('data-timing'), muted: e.getAttribute('data-muted'), text: e.textContent,
  })));
  console.log('[practice] beat:timing:chord:muted:offsetMs', got.map((g) => `${g.beat}:${g.timing}:${g.chord}:${g.muted}:${g.off}`).join(' '));
  await expect(page.getByTestId('practice-result')).toHaveAttribute('data-cal', 'e2e-cal'); // 주입한 보정값을 썼는지(sampleRate 일치)
  const labels = practiceLabels();
  expect(got.length).toBe(labels.length);
  let falseMuted = 0;
  for (const l of labels) {
    const g = got.find((x) => x.beat === l.beat)!;
    expect(g.timing, `beat ${l.beat}`).toBe(l.want.timing);
    if (l.want.chord) expect(g.chord, `beat ${l.beat}`).toBe(l.want.chord);
    if (l.want.chord === 'mismatch') continue;
    const muted = g.muted ? g.muted.split(',') : [];
    const want = l.want.muted === null ? null : String(4 - l.want.muted);
    if (want) expect(muted, `beat ${l.beat}`).toContain(want); // 막은 줄은 반드시 '안 울림'
    falseMuted += muted.filter((m) => m !== want).length;
  }
  // 멀쩡한 줄의 '안 울림' 오표시는 판정한 줄의 10%(6건)까지(D 엔진 평가용 오표시율 6.2%, 16_dev_D 4.2)
  console.log('[practice] false muted', falseMuted);
  expect(falseMuted).toBeLessThanOrEqual(6); // 판정한 줄 약 56개의 10%(D 평가용 6.2%에 여유)
  // 요약: 코드 14번 중 13번(놓친 1박 제외), 박자 16박 중 14박, 자주 안 울린 줄 1위 = 2번 줄, 4마디 '틀림 있음'
  await expect(page.getByTestId('res-chord')).toHaveText('93%');
  await expect(page.getByTestId('res-timing')).toHaveText('88%');
  await expect(page.getByTestId('res-weak').locator('[data-string]').first()).toHaveAttribute('data-string', '2');
  const bars = await page.getByTestId('res-bars').locator('button').evaluateAll((els) => els.map((e) => e.getAttribute('data-verdict')));
  expect(bars).toEqual(['ok', 'bad', 'ok', 'bad']);
  await expect(page.getByTestId('practice-result')).toHaveAttribute('data-saved', '1');
  expect(await page.evaluate(() => (window as unknown as { __wake: string[] }).__wake)).toEqual(['request', 'release']);
  // 리텐션 1차 ④: 선생님께 보내기 — 기본 글엔 점수 없음, 고르면 점수, 공유 창으로 글만
  await page.evaluate(() => {
    const w = window as unknown as { __shared: unknown[] };
    w.__shared = [];
    Object.defineProperty(navigator, 'share', { configurable: true, value: async (d: unknown) => { w.__shared.push(d); } });
  });
  await page.getByTestId('result-share-open').click();
  const shareText = page.getByTestId('result-share-text');
  await expect(shareText).toContainText('🎵 가짜 연습곡 연습했습니다');
  await expect(shareText).not.toContainText('%');
  await page.getByTestId('result-share-score').check();
  await expect(shareText).toContainText('코드 93% · 박자 88%');
  await page.getByTestId('result-share-send').click();
  await expect(page.getByTestId('result-share-msg')).toHaveText('보냈습니다.');
  const shared = await page.evaluate(() => (window as unknown as { __shared: { text: string; url?: string }[] }).__shared);
  expect(shared).toHaveLength(1);
  expect(shared[0]!.text).toContain('코드 93%');
  expect(shared[0]!.url).toBeUndefined();
  // 저장된 연습 기록
  const n = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((res) => { const r = indexedDB.open('uke'); r.onsuccess = () => res(r.result); });
    const all = await new Promise<{ events: unknown[]; completed?: boolean }[]>((res) => { const r = db.transaction('sessions').objectStore('sessions').getAll(); r.onsuccess = () => res(r.result); });
    db.close();
    return all.map((s) => `${s.events.length}:${s.completed}`);
  });
  expect(n).toEqual(['16:true']);
});

test('검증 기록 모드: 버전 7번 → 지시 1개 수행 → JSON에 라벨·판정, WAV 함께 저장', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript((b0) => { (window as unknown as { __ukeE2E: unknown }).__ukeE2E = { beat0FileSec: b0 }; }, PRACTICE.beat0);
  await page.goto('./');
  await expect(page.locator('.app')).toHaveAttribute('data-ready', '1');
  await seedCalibration(page);
  await page.reload();
  await page.getByTestId('tab-settings').click();
  for (let i = 0; i < 7; i++) await page.getByTestId('version').click();
  await expect(page.getByTestId('record-screen')).toBeVisible();
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: '다음 지시' }).first().click();
  await expect(page.getByTestId('ins-text')).toHaveText('C 코드, 정상으로 다운 4회 (1/3)');
  await page.getByRole('button', { name: '빠르게' }).click();
  await page.getByRole('button', { name: '빠르게' }).click();
  await expect(page.getByTestId('rec-bpm-value')).toHaveText('90');
  await page.getByTestId('rec-start').click();
  await expect(page.getByTestId('rec-save')).toBeVisible({ timeout: 30_000 });
  const downloads: import('@playwright/test').Download[] = [];
  page.on('download', (d) => downloads.push(d));
  await page.getByTestId('rec-save').click();
  await expect(page.getByTestId('rec-msg')).toContainText('내려받았습니다');
  await expect.poll(() => downloads.length).toBe(2);
  const json = downloads.find((d) => d.suggestedFilename().endsWith('.json'))!;
  const wav = downloads.find((d) => d.suggestedFilename().endsWith('.wav'))!;
  expect(json.suggestedFilename()).toMatch(/^uke-C-ok-1-\d{8}-\d{6}\.json$/);
  const fs = await import('node:fs');
  const data = JSON.parse(fs.readFileSync((await json.path())!, 'utf8'));
  console.log('[record] judgments', data.judgments.map((j: { chord: string; timing: string }) => `${j.chord}/${j.timing}`).join(' '));
  expect(data.format).toBe('uke-validation-v1');
  expect(data.label).toEqual({ kind: 'chord', chord: 'C', frets: [0, 0, 0, 3], mutedString: null, stringIdx: null, strokes: 4 });
  expect(data.judgments.length).toBe(4);
  for (const j of data.judgments) { expect(j.chord).toBe('match'); expect(j.timing).toBe('ok'); }
  expect(data.wavFile).toBe(wav.suggestedFilename());
  const wbuf = fs.readFileSync((await wav.path())!);
  expect(wbuf.subarray(0, 4).toString()).toBe('RIFF');
  expect(wbuf.readUInt32LE(24)).toBe(data.sampleRate);
  expect(wbuf.length - 44).toBeGreaterThan(data.sampleRate * 2 * 5); // 5초 넘는 원음
  // 묶음 내보내기(ZIP) → bench:real 경로로 다시 계산
  const before = downloads.length;
  await page.getByTestId('rec-bundle').click();
  await expect.poll(() => downloads.length).toBe(before + 1);
  const zip = downloads[before]!;
  expect(zip.suggestedFilename()).toMatch(/^uke-validation-\d{8}-\d{6}\.zip$/);
  const { loadRecords, evaluate } = await import('../bench/real-lib.ts');
  const zpath = (await zip.path())! + '.zip';
  fs.copyFileSync((await zip.path())!, zpath);
  const rep = evaluate(loadRecords(zpath));
  console.log('[record] bench:real', JSON.stringify({ chordNormal: rep.chordNormal, timing: rep.timing, consistency: rep.consistency }));
  expect(rep.records).toBe(1);
  expect(rep.chordNormal.strokes).toBe(4);
  expect(rep.timing.okRate).toBe(1);
});

async function openPractice(page: Page, chordpro: string) {
  await page.addInitScript((b0) => { (window as unknown as { __ukeE2E: unknown }).__ukeE2E = { beat0FileSec: b0 }; }, PRACTICE.beat0);
  await page.goto('./');
  await expect(page.locator('.app')).toHaveAttribute('data-ready', '1');
  await seedCalibration(page);
  await page.goto('about:blank');
  await page.goto('./' + hashOf({ v: 1, url: '', title: '가짜 연습곡', text: chordpro }));
  await page.getByTestId('import-save').click();
  await page.getByTestId('practice-start').click();
  await page.getByTestId('practice-output').getByRole('radio', { name: '이어폰' }).click();
  await skipTuneCheck(page);
  await page.getByTestId('practice-go').click();
  await expect(page.getByTestId('practice-run')).toBeVisible();
}

test('8박 동안 소리가 없으면 자동 일시정지 → 그 마디부터 이어서', async ({ page }) => {
  test.setTimeout(90_000);
  // 파일 연주는 4마디(16박)에서 끝나므로 7마디 곡이면 17~24박이 연달아 비어 자동 일시정지
  await openPractice(page, PRACTICE.chordpro + '[C:4]하하하하 [C:4]하하하하 [C:4]하하하하\n');
  await expect(page.getByTestId('auto-paused')).toBeVisible({ timeout: 40_000 });
  await expect(page.getByTestId('resume')).toHaveText('5마디부터 이어서 하기');
  const bars = await page.getByTestId('res-bars').locator('button').evaluateAll((els) => els.map((e) => e.getAttribute('data-verdict')));
  expect(bars.slice(0, 4)).toEqual(['ok', 'bad', 'ok', 'bad']);
  expect(bars[4]).toBe('bad');
});

test('화면이 숨겨지면 멈추고 결과 저장 / 화면 꺼짐 방지 미지원 안내', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => { Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: undefined }); });
  await openPractice(page, PRACTICE.chordpro);
  await expect(page.getByTestId('practice-run')).toHaveAttribute('data-wake', 'unsupported');
  await expect(page.getByTestId('wake-notice')).toBeVisible();
  await expect(page.getByTestId('verdict-chord')).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByTestId('practice-result')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('practice-result')).toHaveAttribute('data-saved', '1');
  // 리텐션 1차 ⑥: 화면 꺼짐으로 멈춘 연습은 완주가 아니다
  await expect(page.getByTestId('res-first-finish')).toHaveCount(0);
  const n = await page.getByTestId('res-detail').locator('li').count();
  expect(n).toBeGreaterThan(0);
  expect(n).toBeLessThanOrEqual(16);
});

test('연습 중 받은 가져오기 링크는 미뤘다가 연습 화면을 떠나면 연다(보안 검토 하6)', async ({ page }) => {
  test.setTimeout(90_000);
  await openPractice(page, PRACTICE.chordpro);
  await page.evaluate((h) => { location.hash = h; }, hashOf({ v: 1, url: 'https://unknown.example.invalid/later', title: '나중 곡', text: '[C]가나 [G7]다라\n' }));
  await expect.poll(() => page.evaluate(() => location.hash)).toBe(''); // 해석 전에 지움
  await page.waitForTimeout(1000);
  await expect(page.getByTestId('practice-run')).toBeVisible(); // 연습 화면 그대로
  await expect(page.getByTestId('import-preview')).toHaveCount(0);
  await page.getByTestId('practice-stop').click();
  await expect(page.getByTestId('practice-result')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('import-preview')).toHaveCount(0); // 결과 화면도 연습 화면 안
  await page.getByRole('button', { name: '악보로' }).click();
  await expect(page.getByTestId('import-preview')).toBeVisible();
  await expect(page.getByTestId('edit-title')).toHaveValue('나중 곡');
});
