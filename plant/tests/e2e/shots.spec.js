// 화면 스크린샷(390×844, 375×667 × 밝은·어두운) + 잘림·넘침 자동 검사. 결과: shots/
import { test, expect } from '@playwright/test';
import { APP, DEV, DEMO, FIX, seed, plant, rec, kstToday } from './helpers.js';

const SIZES = [[390, 844], [375, 667]];
const MODES = ['light', 'dark'];
const PHOTO = FIX + 'plant-1600x1200.jpg';

async function layoutProblems(page) {
  return page.evaluate(() => {
    const out = [];
    const se = document.scrollingElement;
    if (se.scrollWidth > innerWidth + 1) out.push(`가로 넘침 ${se.scrollWidth}>${innerWidth}`);
    for (const el of document.querySelectorAll('.btn, .chip, .tab, .seg button, .filters button, .count-ring, .demo-flag, .nav .title, .k, .lbl, .val')) {
      const r = el.getBoundingClientRect();
      if (!r.width || getComputedStyle(el).display === 'none') continue;
      if (el.scrollWidth > el.clientWidth + 1) out.push(`글자 넘침: ${el.className} "${el.textContent.trim().slice(0, 20)}" ${el.scrollWidth}>${el.clientWidth}`);
      if (!el.closest('.filters') && (r.right > innerWidth + 1 || r.left < -1)) out.push(`화면 밖: ${el.className} "${el.textContent.trim().slice(0, 20)}"`);
    }
    // 시연 표시가 다른 글자와 겹치는지(맨 위에서)
    const flag = document.querySelector('.demo-flag:not([hidden])');
    if (flag && scrollY === 0) {
      const f = flag.getBoundingClientRect();
      for (const el of document.querySelectorAll('.view h1, .view .date, .view button, .view .title')) {
        const r = el.getBoundingClientRect();
        if (r.width && !(r.right < f.left || r.left > f.right || r.bottom < f.top || r.top > f.bottom)) out.push(`시연 표시 겹침: "${el.textContent.trim().slice(0, 20)}"`);
      }
    }
    return out;
  });
}

const p1 = () => plant({ id: 'p1', nickname: '몬디', location: '거실 창가' });
const u1 = () => plant({ id: 'u1', nickname: '이름 모를 식물 1', nameStatus: 'unknown', catalogId: null, scientificName: null, location: '베란다' });
const o1 = () => plant({ id: 'o1', nickname: '분홍이', catalogId: 'phalaenopsis-amabilis', scientificName: 'Phalaenopsis amabilis', location: '침실 선반', water: { override: { mode: 'all', days: 10 }, snoozeUntil: null } });
const s1 = () => plant({ id: 's1', nickname: '스투', catalogId: 'dracaena-angolensis', scientificName: 'Dracaena angolensis', location: '현관' });
const DATA = () => ({
  plants: [p1(), u1(), o1(), s1()],
  records: [rec('p1', 10), rec('p1', 20, 'fertilizer', '액비 반 농도'), rec('p1', 25, 'note', '새 잎이 나왔어요'), rec('u1', 8), rec('o1', 12), rec('s1', 2)],
  settings: { lastBackupAt: new Date(Date.now() - 40 * 86400e3).toISOString(), lastChangeAt: new Date().toISOString(), backupPromptShown: true },
});

async function pickAndIdentify(page, mock = '1', { identify = true } = {}) {
  // '1'(예시 결과)은 운영 빌드 + 설정의 시연 모드, 그 밖의 시연 종류(?mock=low 등)는 개발 서버에서만 켜짐(보안 S7)
  if (mock === '1') { const d = DATA(); await seed(page, { ...d, settings: { ...d.settings, ...DEMO } }); } else await seed(page, DATA(), DEV + `?mock=${mock}`);
  const [ch] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.finder').click()]);
  await ch.setFiles([PHOTO]);
  await page.waitForSelector('.photo-main img');
  if (identify) {
    await page.locator('.id-btn').click();
    await page.waitForURL(/#\/find\/result/);
    await page.waitForTimeout(150);
  }
}

const SCREENS = {
  S1_today: async (page) => { await seed(page, DATA()); },
  S1_today_empty: async (page) => { await seed(page, { plants: [plant({ id: 'p1' })], records: [rec('p1', 1)] }); },
  S2_plants: async (page) => { await seed(page, DATA()); await page.goto(APP + '#/plants'); },
  S3_detail: async (page) => { await seed(page, DATA()); await page.goto(APP + '#/plant/p1'); },
  S3_detail_scrolled: async (page) => { await seed(page, DATA()); await page.goto(APP + '#/plant/p1'); await page.evaluate(() => scrollTo(0, 99999)); },
  S3_unknown: async (page) => { await seed(page, DATA()); await page.goto(APP + '#/plant/u1'); },
  S4_photo: async (page) => { await pickAndIdentify(page, '1', { identify: false }); },
  S4_not_configured: async (page) => { await seed(page, DATA()); const [ch] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.finder').click()]); await ch.setFiles([PHOTO]); await page.waitForSelector('.photo-main img'); },
  S5_candidates: async (page) => { await pickAndIdentify(page); },
  S5_candidates_scrolled: async (page) => { await pickAndIdentify(page); await page.evaluate(() => scrollTo(0, 99999)); },
  S5_low: async (page) => { await pickAndIdentify(page, 'low'); },
  S5_low_confirm: async (page) => { await pickAndIdentify(page, 'low'); await page.locator('.cand').first().getByRole('button', { name: '이 이름으로 등록' }).click(); await page.waitForTimeout(200); },
  S5e_notfound: async (page) => { await pickAndIdentify(page, 'notfound'); },
  S5e_limit: async (page) => { await pickAndIdentify(page, 'limit'); },
  S5e_timeout: async (page) => { await pickAndIdentify(page, 'timeout'); },
  S3_toxic_people: async (page) => { await seed(page, { ...DATA(), plants: [...DATA().plants, plant({ id: 'd1', nickname: '디펜', catalogId: 'dieffenbachia-seguine', scientificName: 'Dieffenbachia seguine', location: '거실' })] }); await page.goto(APP + '#/plant/d1'); },
  S5_genus_confirm: async (page) => { await pickAndIdentify(page); await page.locator('.cand').nth(1).getByRole('button', { name: '스투키' }).click(); await page.waitForTimeout(200); },
  S8_dex_nontoxic: async (page) => { await seed(page, DATA()); await page.goto(APP + '#/catalog/echeveria-elegans'); await page.locator('.tox').scrollIntoViewIfNeeded(); },
  R_recovery: async (page) => { const b = (id) => { const p = plant({ id, nickname: id }); delete p.createdAt; return p; }; await seed(page, { plants: [b('b1'), b('b2')] }); await page.waitForSelector('[data-testid=recovery]'); },
  S6_add: async (page) => { await seed(page, DATA()); await page.goto(APP + '#/add'); },
  S7_catalog: async (page) => { await seed(page, DATA()); await page.goto(APP + '#/catalog'); },
  S8_dex: async (page) => { await seed(page, DATA()); await page.goto(APP + '#/catalog/monstera-deliciosa'); },
  S8_dex_scrolled: async (page) => { await seed(page, DATA()); await page.goto(APP + '#/catalog/monstera-deliciosa'); await page.evaluate(() => scrollTo(0, 99999)); },
  S9_record_sheet: async (page) => { await seed(page, DATA()); await page.goto(APP + '#/plant/p1'); await page.getByRole('button', { name: '기록 추가' }).last().click(); await page.waitForTimeout(350); },
  S3b_cycle_sheet: async (page) => { await seed(page, DATA()); await page.goto(APP + '#/plant/p1'); await page.getByRole('button', { name: '바꾸기', exact: true }).click(); await page.getByRole('button', { name: '하루 줄이기' }).click(); for (let i = 0; i < 4; i++) await page.getByRole('button', { name: '하루 줄이기' }).click(); await page.waitForTimeout(350); },
  S10_settings: async (page) => { await seed(page, DATA()); await page.goto(APP + '#/settings'); await page.waitForTimeout(200); },
  S10_settings_scrolled: async (page) => { await seed(page, DATA()); await page.goto(APP + '#/settings'); await page.waitForTimeout(200); await page.evaluate(() => scrollTo(0, 99999)); },
  F2_after_water: async (page) => { await seed(page, DATA()); await page.locator('.tcard').first().getByRole('button', { name: '물 줬어요' }).click(); await page.waitForTimeout(300); },
};

for (const [w, h] of SIZES) {
  for (const mode of MODES) {
    test.describe(`${w}x${h} ${mode}`, () => {
      test.use({ viewport: { width: w, height: h }, colorScheme: mode });
      for (const [name, setup] of Object.entries(SCREENS)) {
        test(name, async ({ page }) => {
          const errs = [];
          page.on('pageerror', (e) => errs.push(String(e)));
          page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
          await setup(page);
          await page.evaluate(() => document.fonts.ready);
          await page.waitForTimeout(120);
          await page.screenshot({ path: `shots/${w}x${h}-${mode}-${name}.png` });
          expect(await layoutProblems(page)).toEqual([]);
          // 복구 화면은 원인 기록용 console.error 1건을 일부러 남김
          expect(name === 'R_recovery' ? errs.filter((x) => !/localeCompare/.test(x)) : errs).toEqual([]);
        });
      }
    });
  }
}
