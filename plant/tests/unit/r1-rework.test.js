// 재작업(90_review_qa.md·90_review_security.md 지적) 단위 테스트 — 지적 ID를 테스트 이름에 적음
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { parseBackup, reencodeBackupPhotos, bufToDataUrl } from '../../src/lib/backup.js';
import { identify, sanitizeResponse } from '../../src/lib/plantnet.js';
import { todayList, computeWater } from '../../src/lib/water.js';
import { checkCatalog } from '../../src/lib/catalog-check.js';
import { T, eul } from '../../src/ui/copy.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const catalog = JSON.parse(read('src/data/plants.json'));
const CAT_IDS = new Set(catalog.plants.map((p) => p.id));
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 1, 2, 3, 4, 0xff, 0xd9]).buffer;
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]).buffer;

const plantRow = (over = {}) => ({
  id: 'p1', nickname: '몬디', nameStatus: 'confirmed', catalogId: 'monstera-deliciosa', scientificName: 'Monstera deliciosa', commonNameRef: null,
  photoId: null, location: '', acquiredAt: '2026-12-01', water: { override: null, snoozeUntil: null }, memo: '', idHistory: [],
  createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', archived: false, ...over,
});
const backup = (plants, photos = []) => JSON.stringify({ format: 'plant-note-backup', formatVersion: 1, plants, records: [], photos });

describe('보안 S2 — 백업 catalogId·프로토타입 키', () => {
  for (const bad of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'not-a-real-plant']) {
    it(`catalogId "${bad}" → null + 이름 모름(가져오기는 받아들임)`, () => {
      const r = parseBackup(backup([plantRow({ catalogId: bad })]), { catalogIds: CAT_IDS });
      expect(r.ok).toBe(true);
      expect(r.data.plants[0]).toMatchObject({ catalogId: null, nameStatus: 'unknown' });
    });
  }
  it('실제 도감 id는 그대로', () => {
    const r = parseBackup(backup([plantRow()]), { catalogIds: CAT_IDS });
    expect(r.data.plants[0]).toMatchObject({ catalogId: 'monstera-deliciosa', nameStatus: 'confirmed' });
  });
  it('도감 id 목록을 넘기지 않아도 Object.prototype 이름은 받지 않음', () => {
    const r = parseBackup(backup([plantRow({ catalogId: '__proto__' })]));
    expect(r.data.plants[0].catalogId).toBe(null);
  });
  it('물 주기 계산은 Map 도감 + 이상한 catalogId에서도 예외 없음(임시 주기)', () => {
    const byId = new Map(catalog.plants.map((p) => [p.id, p]));
    const plants = [plantRow({ id: 'a', catalogId: '__proto__' }), plantRow({ id: 'b', catalogId: 'constructor' }), plantRow({ id: 'c' })];
    const list = todayList({ plants, recordsByPlant: {}, catalogById: byId, today: '2026-12-12' });
    expect(list.length).toBe(3);
    expect(list.find((x) => x.plant.id === 'a').water.source).toBe('temp');
    expect(list.find((x) => x.plant.id === 'c').water.source).toBe('catalog');
  });
});

describe('보안 S1 — 백업 사진 재인코딩·형식 검사', () => {
  it('mime과 실제 바이트(매직 넘버)가 다르면 손상으로 거부', () => {
    const r = parseBackup(backup([plantRow({ photoId: 'ph1' })], [{ id: 'ph1', mime: 'image/jpeg', main: bufToDataUrl(PNG, 'image/jpeg'), thumb: bufToDataUrl(JPEG, 'image/jpeg') }]), { catalogIds: CAT_IDS });
    expect(r).toMatchObject({ ok: false, error: 'corrupt' });
  });
  it('PNG 사진은 PNG로 받아들임', () => {
    const r = parseBackup(backup([plantRow({ photoId: 'ph1' })], [{ id: 'ph1', mime: 'image/png', main: bufToDataUrl(PNG, 'image/png'), thumb: bufToDataUrl(JPEG, 'image/jpeg') }]), { catalogIds: CAT_IDS });
    expect(r.ok).toBe(true);
  });
  it('가져온 사진은 모두 재인코딩 함수를 거쳐 JPEG로 바뀜, 실패한 사진은 빼고 식물의 photoId는 비움', async () => {
    const r = parseBackup(backup([plantRow({ id: 'p1', photoId: 'ph1' }), plantRow({ id: 'p2', photoId: 'ph2' })], [
      { id: 'ph1', mime: 'image/png', main: bufToDataUrl(PNG, 'image/png'), thumb: bufToDataUrl(JPEG, 'image/jpeg') },
      { id: 'ph2', mime: 'image/jpeg', main: bufToDataUrl(JPEG, 'image/jpeg'), thumb: bufToDataUrl(JPEG, 'image/jpeg') },
    ]), { catalogIds: CAT_IDS });
    const clean = new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 9, 9]).buffer;
    const reencode = vi.fn(async (blob) => {
      if (blob.type === 'image/jpeg') throw new Error('unreadable');
      return { main: new Blob([clean], { type: 'image/jpeg' }), thumb: new Blob([clean], { type: 'image/jpeg' }) };
    });
    const out = await reencodeBackupPhotos(r.data, reencode);
    expect(reencode).toHaveBeenCalledTimes(2);
    expect(out.photos.map((p) => p.id)).toEqual(['ph1']);
    expect(out.photos[0].mime).toBe('image/jpeg');
    expect([...new Uint8Array(out.photos[0].main)]).toEqual([...new Uint8Array(clean)]);
    expect(out.plants.find((p) => p.id === 'p2').photoId).toBe(null);
    expect(out.plants.find((p) => p.id === 'p1').photoId).toBe('ph1');
  });
});

describe('QA 중5 — Pl@ntNet 요청에 referrerPolicy 지정하지 않음(브라우저 기본값)', () => {
  it('fetch init에 referrerPolicy 없음, credentials omit 유지', async () => {
    const fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ results: [{ score: 0.9, species: { scientificNameWithoutAuthor: 'Epipremnum aureum' } }] }) }));
    await identify({ images: [new Blob([JPEG], { type: 'image/jpeg' })] }, { apiKey: 'K', online: true, fetch });
    const init = fetch.mock.calls[0][1];
    expect('referrerPolicy' in init).toBe(false);
    expect(init.credentials).toBe('omit');
  });
  it('index.html에 no-referrer 메타가 없음(문서 정책이 요청 기본값을 덮지 않게)', () => {
    expect(read('index.html')).not.toMatch(/name="referrer"\s+content="no-referrer"/);
  });
});

describe('보안 S8(하) — 점수 비정상 값', () => {
  it('0~1 밖의 점수(1e308, 1.7, -0.1)는 버림', () => {
    const sp = { scientificNameWithoutAuthor: 'Dracaena trifasciata' };
    const r = sanitizeResponse({ results: [{ score: 1e308, species: sp }, { score: 1.7, species: sp }, { score: -0.1, species: sp }, { score: 1, species: sp }, { score: 0, species: sp }] });
    expect(r.results.map((x) => x.score)).toEqual([1, 0]);
  });
});

describe('QA 하 — 숫자로 끝나는 애칭의 조사', () => {
  it.each([
    ['이름 모를 식물 1', '을'], ['몬디3', '을'], ['식물 0', '을'], ['식물 6', '을'], ['식물 7', '을'], ['식물 8', '을'],
    ['식물 2', '를'], ['식물 4', '를'], ['식물 5', '를'], ['식물 9', '를'], ['식물 10', '을'],
    ['몬스테라', '를'], ['스투키', '를'], ['산세베리아', '를'], ['몬디', '를'], ['분홍이', '를'], ['고무나무', '를'], ['행운목', '을'],
  ])('%s → %s', (w, p) => { expect(eul(w)).toBe(w + p); });
  it('라틴 문자로 끝나면 을(를)', () => { expect(eul('Alocasia macrorrhizos')).toBe('Alocasia macrorrhizos을(를)'); });
});

describe('새 문구 등록(copy.js)', () => {
  it('사람 독성(QA 중2), 같은 무리 안내·확인(QA 중4), 복구 화면(S2)', () => {
    expect(T.TOXh.toxic).toMatch(/사람/);
    expect(T.TOXh.caution).toMatch(/사람/);
    expect(T.K02warn).toContain('같은 무리라도 물 주는 법이 크게 달라요');
    expect(T.K02warn).toMatch(/잎 모양/);
    expect(T.K02confirm.t).toBeTruthy();
    expect(T.K02confirm.yes).toBe(T.P04yes);
    expect(T.K02confirm.no).toBe(T.P04no);
    expect(T.R01.t && T.R01.p && T.R01.export && T.R01.settings && T.R01.reload).toBeTruthy();
    for (const s of [T.TOXh.toxic, T.TOXh.caution, T.K02warn, T.K02confirm.t, T.K02confirm.p, T.R01.t, T.R01.p]) expect(s).not.toMatch(/합니다|습니다/);
  });
});

describe('QA 중3 — 에케베리아 여름 휴면', () => {
  const e = catalog.plants.find((p) => p.id === 'echeveria-elegans');
  it('여름 확인 간격이 봄·가을보다 김', () => {
    expect(e.water.summer.intervalDays[0]).toBeGreaterThan(e.water.spring.intervalDays[0]);
    expect(e.water.summer.intervalDays[0]).toBeGreaterThan(e.water.autumn.intervalDays[0]);
  });
  it('여름 문구가 쉬는 시기·물 아끼기를 말하고, 겨울 문구가 간격(봄과 같음)과 어긋나지 않음', () => {
    expect(e.water.summer.text).toMatch(/쉬/);
    if (e.water.winter.intervalDays[0] === e.water.spring.intervalDays[0]) expect(e.water.winter.text).not.toMatch(/더 아껴/);
  });
  // 팀 작업 공간(앱 폴더 바깥의 12_plants.json)이 있을 때만 대조. AI-TRY 저장소 안에서는 건너뜀
  it.skipIf(!existsSync(new URL('../../../12_plants.json', import.meta.url)))('앱 사본과 12_plants.json이 같음', () => {
    expect(read('src/data/plants.json')).toBe(read('../12_plants.json'));
  });
  it('여름(7/1) 물 준 뒤 다음 확인은 여름 최소 간격 뒤', () => {
    const w = computeWater({ plant: plantRow({ catalogId: e.id }), records: [{ type: 'water', date: '2026-07-01' }], entry: e, today: '2026-07-02' });
    expect(w.interval).toBe(e.water.summer.intervalDays[0]);
  });
});

describe('보안 S10(하) — 출처 링크 https', () => {
  it('도감의 모든 출처 URL이 https', () => {
    const urls = [...catalog.sourcesIndex.map((s) => s.url), ...catalog.plants.flatMap((p) => p.sources.map((s) => s.url))];
    expect(urls.filter((u) => !u.startsWith('https://'))).toEqual([]);
  });
  it('스키마가 http 출처를 거부', () => {
    const d = JSON.parse(JSON.stringify(catalog));
    d.plants[0].sources[0].url = 'http://example.org/x';
    expect(checkCatalog(d).ok).toBe(false);
  });
});

describe('보안 S3·S4 — 키 주입·워크플로 권한', () => {
  it('config.js에 키 문자열이 없고 빌드 환경 변수에서만 읽음', () => {
    const c = read('src/config.js');
    expect(c).not.toMatch(/PLANTNET_API_KEY\s*=\s*['"][^'"]+['"]/);
    expect(c).toMatch(/import\.meta\.env\.VITE_PLANTNET_API_KEY/);
  });
  it('.gitignore가 .env 파일을 뺌', () => {
    expect(read('.gitignore')).toMatch(/^\.env\*?$/m);
  });
  // AI-TRY 저장소에서는 저장소 최상위 워크플로가 식물 노트도 함께 빌드·배포한다
  const wf = read('../.github/workflows/deploy.yml');
  it('빌드 단계에 GitHub secret PLANTNET_API_KEY를 환경 변수로 넣음', () => {
    expect(wf).toMatch(/VITE_PLANTNET_API_KEY:\s*\$\{\{\s*secrets\.PLANTNET_API_KEY\s*\}\}/);
  });
  it('최상위 권한은 읽기만, pages·id-token 쓰기는 deploy 잡에만', () => {
    const [top, jobs] = wf.split(/^jobs:/m);
    expect(top).toMatch(/permissions:\s*\n\s+contents: read/);
    expect(top).not.toMatch(/pages: write|id-token: write/);
    const [buildJob, deployJob] = jobs.split(/^\s{2}deploy:/m);
    expect(buildJob).not.toMatch(/pages: write|id-token: write/);
    expect(deployJob).toMatch(/pages: write/);
    expect(deployJob).toMatch(/id-token: write/);
  });
});
