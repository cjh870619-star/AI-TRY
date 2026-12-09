// 6차 U1 첫 실행 안내 e2e(개발팀 L): 새 사용자 전 흐름(줄 선택 → 튜닝 → C·G7 확인 → Hello, Ukulele 반주 재생),
// 건너뛰기, 다시 보기, 접힌 막대(이어 하기), 기존 사용자 제안 1회(닫으면 다시 안 뜸), 44pt·대비·외부 요청 0, 390px 라이트·다크 캡처.
import { test, expect } from './fixtures.ts';
import { expectContrast, expectHit44, expectNoEmoji, readSetting, ready, settled, shot, watchExternal, writeSetting } from './onboarding-helpers.ts';

test.use({ viewport: { width: 390, height: 844 } });

test('새 사용자: 4단계 안내 → 로우G 저장 → C·G7 확인 → 첫 곡 반주 재생 → 마치기(다시 안 뜸)', async ({ page }) => {
  const ext = watchExternal(page);
  await page.goto('./');
  await ready(page);
  const bar = page.getByTestId('ob-bar');

  // 1단계: 튜너 탭 위 막대(흐름 안 블록 — 튜너를 덮지 않음), 튜너 줄 표시가 첫 화면(탭 막대 위)에 보임
  await expect(bar).toHaveAttribute('data-step', '1');
  await expect(bar).toContainText('1/4 악기 줄');
  await expect(page.getByTestId('tuner-screen')).toBeVisible();
  expect(await bar.evaluate((e) => getComputedStyle(e).position)).toBe('static');
  const firstScreen = 844 - (await page.locator('.tabbar').boundingBox())!.height;
  const strBox = (await page.getByTestId('string-1').boundingBox())!;
  expect(strBox.y + strBox.height, '튜너 줄 표시가 첫 화면 안').toBeLessThanOrEqual(firstScreen);
  const barBox = (await bar.boundingBox())!;
  expect(strBox.y, '막대가 튜너를 덮지 않음(막대 아래에 줄 표시)').toBeGreaterThanOrEqual(barBox.y + barBox.height - 1);
  await expect(page.getByTestId('ob-tuning-standard')).toHaveAttribute('aria-checked', 'true');
  await expectHit44(page, '[data-testid=ob-bar]');
  await expectContrast(page, '[data-testid=ob-bar]');
  await expectNoEmoji(page, '[data-testid=ob-bar]');
  // 1단계 막대 높이 측정(보고용 기록): 막대 높이, 튜너 줄 표시 아래 끝, 첫 화면(탭 막대 위) 높이
  const m = await page.evaluate(() => {
    const b = document.querySelector('[data-testid=ob-bar]')!.getBoundingClientRect();
    const st = document.querySelector('[data-testid=string-1]')!.getBoundingClientRect();
    const tab = document.querySelector('.tabbar')!.getBoundingClientRect();
    return { bar: Math.round(b.height), stringsBottom: Math.round(st.bottom), firstScreen: Math.round(tab.top) };
  });
  test.info().annotations.push({ type: 'ob1-height', description: JSON.stringify(m) });
  console.log('ob1-height', JSON.stringify(m));
  await shot(page, 'ob1_strings');

  // 로우G 선택 → 즉시 설정 반영(튜너 칩·저장소)
  await page.getByTestId('ob-tuning-lowG').click();
  await expect(page.getByTestId('ob-tuning-lowG')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('tuning-chip')).toHaveText('로우 G');
  await settled(page);
  expect((await readSetting(page, 'app') as { tuning: string }).tuning).toBe('lowG');

  // 2단계: 튜너는 그대로 동작(시작 단추 기존 것), 맞은 줄 표시
  await page.getByTestId('ob-next').click();
  await expect(bar).toHaveAttribute('data-step', '2');
  await expect(page.getByTestId('ob-strings')).toContainText('맞은 줄 0/4');
  await page.getByTestId('start').click();
  await expect(page.getByTestId('tuner-status')).not.toHaveAttribute('data-status', 'none', { timeout: 10_000 });
  await expectHit44(page, '[data-testid=ob-bar]');
  await expectContrast(page, '[data-testid=ob-bar]');
  await shot(page, 'ob2_tune');

  // 3단계: 코드 확인 C → G7 (결과와 관계없이 다음)
  await page.getByTestId('ob-next').click();
  await expect(page.getByTestId('check-screen')).toBeVisible();
  await expect(bar).toHaveAttribute('data-step', '3');
  await expect(bar).toContainText('C를 그림대로 잡고');
  await expect(page.getByTestId('back')).toContainText('C 잡는 법');
  await expectHit44(page, '[data-testid=ob-bar]');
  await expectContrast(page, '[data-testid=ob-bar]');
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, 'ob3_chord_c');
  await page.getByTestId('ob-next').click();
  await expect(bar).toContainText('G7을 그림대로 잡고');
  await expect(page.getByTestId('back')).toContainText('G7 잡는 법');

  // 4단계: Hello, Ukulele 곡 화면 + 기존 반주 막대로 재생
  await page.getByTestId('ob-next').click();
  await expect(page.getByTestId('song-screen')).toBeVisible();
  await expect(page.getByTestId('song-title')).toHaveText('Hello, Ukulele');
  await expect(bar).toHaveAttribute('data-step', '4');
  await page.getByTestId('pb-toggle').click();
  await expect(page.getByTestId('playback-bar')).toHaveAttribute('data-status', 'playing', { timeout: 10_000 });
  await expectHit44(page, '[data-testid=ob-bar]');
  await expectContrast(page, '[data-testid=ob-bar]');
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, 'ob4_song');
  await page.getByTestId('pb-toggle').click();

  // 마치기 → done 저장 → 라이브러리
  await page.getByTestId('ob-finish').click();
  await expect(page.getByTestId('library-screen')).toBeVisible();
  await expect(bar).toHaveCount(0);
  await settled(page);
  expect((await readSetting(page, 'onboarding') as { state: string }).state).toBe('done');
  // 안내를 마쳤으면 배우기 길에 Hello, Ukulele를 친 곡으로 넘김(extraPlayed) → 배우기 길 1단계에서 '연습함'
  await page.getByTestId('learn-open').click();
  await expect(page.locator('[data-testid=learn-song][data-song-id=original-hello-ukulele]')).toContainText('연습함');
  await shot(page, 'ob8_learn_after_done');
  await page.getByTestId('back').click();

  // 다시 열어도 안내·제안 없음, 로우G 유지
  await page.reload();
  await ready(page);
  await expect(page.getByTestId('tuning-chip')).toHaveText('로우 G');
  await expect(bar).toHaveCount(0);
  await page.getByTestId('tab-library').click();
  await expect(page.getByTestId('ob-offer')).toHaveCount(0);
  expect(ext).toEqual([]);
});

test('건너뛰기: 아무 단계에서 끝내기 → skipped 저장·한 줄 안내 → 이동하면 사라짐 → 다시 안 뜸 → 설정에서 다시 보기', async ({ page }) => {
  const ext = watchExternal(page);
  await page.goto('./');
  await ready(page);
  const bar = page.getByTestId('ob-bar');
  await page.getByTestId('ob-next').click();
  await expect(bar).toHaveAttribute('data-step', '2');
  await page.getByTestId('ob-skip').click();
  await expect(bar).toHaveAttribute('data-step', 'off');
  await expect(bar).toContainText('안내를 닫았습니다. 설정 > 처음 안내 다시 보기에서 다시 볼 수 있습니다.');
  await expectHit44(page, '[data-testid=ob-bar]');
  await shot(page, 'ob5_skipped');
  await settled(page);
  expect((await readSetting(page, 'onboarding') as { state: string }).state).toBe('skipped');
  await page.getByTestId('tab-library').click();
  await expect(bar).toHaveCount(0);
  await expect(page.getByTestId('ob-offer')).toHaveCount(0);
  // 건너뛴 사용자는 첫 곡을 친 것으로 보지 않음(extraPlayed = [])
  await page.getByTestId('learn-open').click();
  await expect(page.locator('[data-testid=learn-song][data-song-id=original-hello-ukulele]')).not.toContainText('연습함');
  await page.getByTestId('back').click();

  await page.reload();
  await ready(page);
  await expect(page.getByTestId('tuner-screen')).toBeVisible();
  await expect(bar).toHaveCount(0);

  // 다시 보기: 설정 > 도움말 → 튜너 탭 1단계
  await page.getByTestId('tab-settings').click();
  await page.getByTestId('ob-replay').click();
  await expect(page.getByTestId('tuner-screen')).toBeVisible();
  await expect(bar).toHaveAttribute('data-step', '1');
  // 다시 보기 중 마치기까지 가면 done으로 덮어씀
  for (let i = 0; i < 4; i++) await page.getByTestId('ob-next').click();
  await expect(page.getByTestId('song-title')).toHaveText('Hello, Ukulele');
  await page.getByTestId('ob-finish').click();
  await settled(page);
  expect((await readSetting(page, 'onboarding') as { state: string }).state).toBe('done');
  expect(ext).toEqual([]);
});

test('안내 중 다른 화면으로 가면 접힌 막대 → 이어 하기로 그 단계 화면, 끝내기도 가능', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  const bar = page.getByTestId('ob-bar');
  await page.getByTestId('ob-next').click();
  await page.getByTestId('ob-next').click();
  await expect(page.getByTestId('check-screen')).toBeVisible();
  // 뒤로 = C 잡는 법(코드 상세) → 접힌 막대, 기존 화면 조작 가능
  await page.getByTestId('back').click();
  await expect(bar).toHaveAttribute('data-step', 'paused');
  await expect(bar).toContainText('처음 안내 3/4 첫 코드에서 멈췄습니다.');
  await expectHit44(page, '[data-testid=ob-bar]');
  await expectContrast(page, '[data-testid=ob-bar]');
  await shot(page, 'ob6_paused');
  await page.getByTestId('ob-resume').click();
  await expect(page.getByTestId('check-screen')).toBeVisible();
  await expect(bar).toHaveAttribute('data-step', '3');
  // 탭 이동 → 접힘, 기록·연습 같은 화면에서는 막대를 그리지 않음
  await page.getByTestId('back').click();
  await page.getByTestId('back').click();
  await expect(page.getByTestId('chords-screen')).toBeVisible();
  await expect(bar).toHaveAttribute('data-step', 'paused');
  await page.getByTestId('tab-library').click();
  await expect(bar).toHaveAttribute('data-step', 'paused');
  await page.getByTestId('open-history').click();
  await expect(page.getByTestId('history-screen')).toBeVisible();
  await expect(bar).toHaveCount(0);
  await page.getByTestId('back').click();
  await expect(page.getByTestId('library-screen')).toBeVisible();
  await expect(bar).toHaveAttribute('data-step', 'paused');
  await page.getByTestId('ob-skip').click();
  await expect(bar).toHaveAttribute('data-step', 'off');
});

test('기존 사용자: 자동으로 안 뜨고 라이브러리 위 제안 1회 → 닫으면 다시 안 뜸', async ({ page }) => {
  const ext = watchExternal(page);
  await page.goto('./');
  await ready(page);
  // 기존 사용자 만들기: 할 줄 아는 코드가 있음(안내 저장값 없음)
  await writeSetting(page, 'knownChords', ['C']);
  await page.reload();
  await ready(page);
  await expect(page.getByTestId('tuner-screen')).toBeVisible();
  await expect(page.getByTestId('ob-bar')).toHaveCount(0);
  expect(await readSetting(page, 'onboarding')).toBeUndefined();

  await page.getByTestId('tab-library').click();
  const offer = page.getByTestId('ob-offer');
  await expect(offer).toBeVisible();
  await expect(offer).toContainText('처음 안내를 볼 수 있습니다');
  await expect(offer).toContainText('줄 맞추기부터 첫 곡까지 4단계, 약 5분입니다.');
  await expectHit44(page, '[data-testid=ob-offer]');
  await expectContrast(page, '[data-testid=ob-offer]');
  await shot(page, 'ob7_offer');
  await settled(page);
  expect((await readSetting(page, 'onboarding') as { state: string }).state).toBe('offered');
  // 이번 실행 동안은 닫기 전까지 보임
  await page.getByTestId('tab-settings').click();
  await page.getByTestId('tab-library').click();
  await expect(offer).toBeVisible();
  await page.getByTestId('ob-offer-close').click();
  await expect(offer).toHaveCount(0);

  await page.reload();
  await ready(page);
  await page.getByTestId('tab-library').click();
  await expect(page.getByTestId('library-screen')).toBeVisible();
  await expect(offer).toHaveCount(0);
  await expect(page.getByTestId('ob-bar')).toHaveCount(0);
  expect(ext).toEqual([]);
});

test('기존 사용자 제안의 [안내 보기] → 튜너 탭 1단계', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  await writeSetting(page, 'app', { tuning: 'standard', a4: 440, hand: 'right' });
  await page.reload();
  await ready(page);
  await expect(page.getByTestId('ob-bar')).toHaveCount(0);
  await page.getByTestId('tab-library').click();
  await page.getByTestId('ob-offer-start').click();
  await expect(page.getByTestId('tuner-screen')).toBeVisible();
  await expect(page.getByTestId('ob-bar')).toHaveAttribute('data-step', '1');
  await expect(page.getByTestId('ob-offer')).toHaveCount(0);
});
