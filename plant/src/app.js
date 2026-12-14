// 식물 노트 화면(E7): S1~S10. 화면 문구는 ui/copy.js(13_copy.md), 외형은 13_mockup.html 기준.
import catalogData from './data/plants.json';
import { PLANTNET_API_KEY, PLANTNET_LANG, APP_VERSION } from './config.js';
import { openDb, requestPersist, storageEstimate } from './lib/db.js';
import { todayKst, kstDateOf, addDays, diffDays, fmtMonthDay, fmtMonthDayDow, fmtFull, fmtTime, isYmd } from './lib/dates.js';
import { computeWater, todayList, applyWatered, applyStillWet, seasonOf, SEASON_KO, intervalFor, TEMP_INTERVAL } from './lib/water.js';
import { buildCandidates, norm } from './lib/match.js';
import { identify, MAX_PHOTOS, ORGANS } from './lib/plantnet.js';
import { processPhoto, PhotoError } from './lib/photo.js';
import { exportBackup, serializeBackup, parseBackup, importBackup, backupFileName, reencodeBackupPhotos } from './lib/backup.js';
import { buildIcs } from './lib/ics.js';
import { html, raw, icon } from './ui/html.js';
import { T, eul, CATEGORY_KO, DIFF_KO, FILTERS, GENUS_KO } from './ui/copy.js';
import { SPRITE } from './ui/sprite.js';

const CAT = catalogData.plants;
// 조회는 Map으로(보안 S2: __proto__·constructor 같은 id가 Object.prototype을 돌려주지 않게)
const CAT_BY_ID = new Map(CAT.map((p) => [p.id, p]));
const CAT_IDS = new Set(CAT_BY_ID.keys());
const SOURCES = new Map(catalogData.sourcesIndex.map((s) => [s.id, s]));
const ROUTE_ID = /^[A-Za-z0-9_-]{1,64}$/;
const ORGAN_KO = { auto: '자동', flower: '꽃', leaf: '잎', fruit: '열매' };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
const $ = (sel) => document.querySelector(sel);

const st = {
  db: null, preview: false,
  plants: [], records: {}, photoUrls: new Map(), settings: {},
  find: { items: [], organs: [], sel: 0, loading: false, outcome: null, forPlantId: null },
  catQ: '', catF: 'all', renameTarget: null,
  toastTimer: null, undo: null, sheet: null, dialog: null, cycle: null, rec: null,
  navDepth: 0,
};

// ---------------------------------------------------------------- 데이터
async function loadAll() {
  const [plants, records, photos, settings] = await Promise.all([st.db.getAll('plants'), st.db.getAll('records'), st.db.getAll('photos'), st.db.getAll('settings')]);
  st.plants = plants;
  st.records = Object.create(null); // 식물 id가 '__proto__'여도 안전하게
  for (const r of records) (st.records[r.plantId] ||= []).push(r);
  for (const list of Object.values(st.records)) list.sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
  for (const { thumb, main } of st.photoUrls.values()) { URL.revokeObjectURL(thumb); URL.revokeObjectURL(main); }
  st.photoUrls = new Map(photos.map((p) => [p.id, {
    thumb: URL.createObjectURL(new Blob([p.thumb], { type: 'image/jpeg' })),
    main: URL.createObjectURL(new Blob([p.main], { type: p.mime })),
  }]));
  st.settings = Object.fromEntries(settings.map((s) => [s.key, s.value]));
}
const today = () => todayKst();
const entryOf = (p) => (p?.catalogId ? CAT_BY_ID.get(p.catalogId) || null : null);
const waterOf = (p) => computeWater({ plant: p, records: st.records[p.id] || [], entry: entryOf(p), today: today() });
const dueList = () => todayList({ plants: st.plants, recordsByPlant: st.records, catalogById: CAT_BY_ID, today: today() });
const activePlants = () => st.plants.filter((p) => !p.archived).sort((a, b) => a.createdAt.localeCompare(b.createdAt));

function mockMode() {
  // 주소의 ?mock= 는 개발 서버에서만(보안 S7). 운영 빌드에서는 설정의 시연 모드 스위치만 씀.
  const q = import.meta.env.DEV ? new URLSearchParams(location.search).get('mock') : null;
  if (q) return q === '1' ? 'demo' : q;
  if (st.settings.demoMode === true) return 'demo';
  if (st.settings.demoMode === undefined && st.preview) return 'demo';
  return null;
}

// ---------------------------------------------------------------- 공통 조각
const ILL = { 'monstera-deliciosa': ['monstera', '--a-monstera'], 'epipremnum-aureum': ['pothos', '--a-pothos'], 'dracaena-trifasciata': ['stucky', '--a-stucky'], 'dracaena-angolensis': ['stucky', '--a-stucky'], 'phalaenopsis-amabilis': ['orchid', '--a-orchid'] };
function illFor(entry) {
  if (!entry) return ['unknown', '--a-unknown'];
  if (ILL[entry.id]) return ILL[entry.id];
  if (['succulent', 'cactus'].includes(entry.category)) return ['stucky', '--a-stucky'];
  if (['flowering', 'orchid'].includes(entry.category)) return ['orchid', '--a-orchid'];
  if (entry.category === 'herb') return ['unknown', '--a-philo'];
  return ['philo', '--a-philo'];
}
const ill = (key, bg, cls = '') => html`<div class="arch ${cls}" style="--bg:var(${bg})"><svg viewBox="0 0 120 160" preserveAspectRatio="xMidYMax meet" aria-hidden="true"><use href="#ill-${key}"/></svg></div>`;
const entryIll = (entry, cls = '') => { const [k, bg] = illFor(entry); return ill(k, bg, cls); };
const noPhoto = (cls = '') => html`<div class="arch none ${cls}"><span>${T.K03none}</span></div>`;
function plantPic(p, cls = '', big = false) {
  const u = p.photoId && st.photoUrls.get(p.photoId);
  if (u) return html`<div class="arch photo ${cls}"><img src="${big ? u.main : u.thumb}" alt="${p.nickname} 사진"></div>`;
  if (p.nameStatus === 'not_in_catalog') return noPhoto(cls);
  return entryIll(entryOf(p), cls);
}
const chipLevel = (l) => html`<span class="chip c-${l}">${l === 'high' ? icon('i-check') : ''}${T.P[l]}</span>`;
const firstSentence = (s) => { const m = /^(.+?[.!?。])(\s|$)/.exec(s); return m ? m[1] : s; };
const kindLine = (p) => {
  const e = entryOf(p);
  const name = e ? e.nameKo : p.nameStatus === 'not_in_catalog' ? p.scientificName : T.U03t;
  if (name === p.nickname) return p.location || ''; // 애칭이 국명과 같으면 겹쳐 쓰지 않음
  return p.location ? `${name} — ${p.location}` : name;
};
function dueChip(w) {
  if (w.overdueDays > 0) return html`<span class="chip c-due">${T.W03due(w.overdueDays)}</span>`;
  if (w.isDue) return html`<span class="chip c-today">${T.W03today}</span>`;
  return html`<span class="chip c-low">${fmtMonthDay(w.due)}</span>`;
}
function lensBody() {
  return html`<div class="body">
    <h3>${T.L03h}</h3><ol>${T.L03.map((s) => html`<li>${s}</li>`)}</ol>
    <h3>${T.L04h}</h3><ol>${T.L04.map((s) => html`<li>${s}</li>`)}</ol>
    <p class="warn">${T.L05}</p>
    <p>${T.L06} ${T.L07}</p>
    <button class="btn btn-soft btn-block" data-act="lens-catalog">${icon('i-search')}${T.L06btn}</button></div>`;
}
const lensOpen = () => html`<div class="lens"><div class="lh">${icon('i-phone')}${T.L01}</div>${lensBody()}</div>`;
const lensClosed = (style = '') => html`<details class="lens" style="${style}"><summary>${icon('i-phone')}${T.L02}</summary>${lensBody()}</details>`;
const nav = (backLabel, title = '', right = '') => html`<div class="nav"><button class="back" data-act="back">${icon('i-back')}${backLabel}</button>${title ? html`<span class="title">${title}</span>` : html`<span></span>`}${right || html`<span style="width:70px"></span>`}</div>`;

// ---------------------------------------------------------------- 화면
const V = {};

V.today = () => {
  const list = dueList();
  const plants = activePlants();
  const cards = list.map(({ plant: p, water: w }) => {
    const e = entryOf(p);
    return html`<article class="card tcard" data-plant="${p.id}">
      <button class="who" data-act="open-plant" data-arg="${p.id}" aria-label="${p.nickname} 자세히">${plantPic(p)}</button>
      <div>
        <button class="who" data-act="open-plant" data-arg="${p.id}">
          <div class="nick">${p.nickname}</div>
          ${kindLine(p) ? html`<div class="kind">${kindLine(p)}</div>` : ''}
        </button>
        <div class="row">${dueChip(w)}${w.source === 'user' ? html`<span class="chip c-info">${T.C02s}</span>` : ''}${w.source === 'temp' ? html`<span class="chip c-low">임시 주기</span>` : ''}</div>
        <div class="hint">${icon('i-drop')}<span>${e && w.code ? T.W04[w.code] : T.W04temp}</span></div>
      </div>
      <div class="acts">
        <button class="btn btn-primary" data-act="water" data-arg="${p.id}">${icon('i-check')}물 줬어요</button>
        <button class="btn btn-line" data-act="wet" data-arg="${p.id}">아직 젖어 있어요</button>
      </div>
    </article>`;
  });
  let empty = '';
  if (!list.length) {
    if (!plants.length) empty = html`<div class="empty"><div class="h-display">${T.N02t}</div><p>${T.N02}</p></div>`;
    else {
      const next = plants.map((p) => ({ p, w: waterOf(p) })).sort((a, b) => a.w.due.localeCompare(b.w.due))[0];
      empty = html`<div class="empty"><div class="h-display">${T.W08t}</div><p>${next ? T.W08(next.p.nickname, fmtMonthDay(next.w.due)) : ''}</p></div>`;
    }
  }
  const s = st.settings;
  const band = s.lastBackupAt && Date.now() - Date.parse(s.lastBackupAt) > 30 * 86400000 && (s.lastChangeAt || '') > s.lastBackupAt
    ? html`<div class="band" role="note">${icon('i-info')}<div><p><b>${T.B01b}</b> ${T.B01}</p><button class="btn btn-primary" data-act="go" data-arg="#/settings">${T.B01btn}</button></div></div>` : '';
  return html`
  <header class="today-head">
    <div><div class="date">${fmtMonthDayDow(today())}</div><h1 class="h-display">${T.W01}</h1></div>
    ${list.length ? html`<div class="count-ring" aria-label="오늘 확인할 식물 ${list.length}개">${list.length}<small>개</small></div>` : ''}
  </header>
  <button class="finder" data-act="find-start">
    <span class="deco"></span><span class="deco b"></span>
    <span><span class="t">${T.F01t}</span><span class="s" style="display:block">${T.F01s}</span></span>
    <span class="cam">${icon('i-camera')}</span>
  </button>
  <div class="list-h"><h2>${T.W02}</h2>${list.length ? html`<button class="link" data-act="water-all">${T.W02all}</button>` : ''}</div>
  ${cards}${empty}${band}`;
};

V.plants = () => {
  const plants = activePlants();
  return html`
  <header class="page-h"><h1 class="h-display">내 식물</h1>
    <div class="tools"><button class="icon-btn" data-act="go" data-arg="#/add" aria-label="식물 추가">${icon('i-plus')}</button><button class="icon-btn" data-act="go" data-arg="#/settings" aria-label="설정·백업">${icon('i-gear')}</button></div></header>
  <p class="page-sub">${plants.length ? `${plants.length}개의 식물을 돌보고 있어요` : T.N02t}</p>
  <div class="grid">
    ${plants.map((p) => {
      const w = waterOf(p);
      return html`<button class="tile" data-act="open-plant" data-arg="${p.id}">
        <div style="position:relative">${plantPic(p)}${p.nameStatus === 'unknown' ? html`<span class="tag"><span class="chip c-mid">이름 모름</span></span>` : ''}</div>
        <div class="nick">${p.nickname}</div>
        <div class="next">${icon('i-drop')}${w.isDue ? (w.overdueDays ? T.W03due(w.overdueDays) : T.W03today) : `${fmtMonthDay(w.due)} 확인`}</div>
      </button>`;
    })}
    <button class="tile add" data-act="go" data-arg="#/add"><span class="in">${icon('i-plus')}식물 추가</span></button>
  </div>`;
};

function careRows(e, season, full = false) {
  const t = e.temperature;
  const petTox = e.toxicity.pets === 'toxic' ? '반려동물에게 독성이 있어요.' : e.toxicity.pets === 'non_toxic' ? '반려동물에게 독성이 없다고 알려져 있어요.' : T.G04;
  // 사람 독성(QA 중2): toxic·caution이면 한 줄 더함. unknown·non_toxic은 덧붙이지 않음(도감 상세에 원문 있음)
  const humanTox = e.toxicity.humans === 'toxic' || e.toxicity.humans === 'caution' ? T.TOXh[e.toxicity.humans] : '';
  const toxWarn = e.toxicity.pets === 'toxic' || !!humanTox;
  const rows = [
    ['i-sun', '빛', full ? e.light.text : firstSentence(e.light.text)],
    ['i-drop', '물', full ? e.water[season].text : T.W04[e.water[season].code]],
    ['i-thermo', '온도', `${t.optimalMin}~${t.optimalMax}℃, 겨울에도 ${t.winterMin}℃ 이상`],
    ['i-humid', '습도', e.humidity.text ? (full ? e.humidity.text : firstSentence(e.humidity.text)) : { low: '건조해도 잘 견뎌요', medium: '보통 습도', high: '습한 공기를 좋아해요' }[e.humidity.level]],
  ];
  return html`${rows.map(([ic, k, v]) => html`<div class="care-row">${icon(ic)}<span class="k">${k}</span><span class="v">${v}</span></div>`)}
    ${full ? '' : html`<div class="care-row ${toxWarn ? 'warn' : ''}" data-testid="care-tox">${icon('i-alert')}<span class="k">주의</span><span class="v">${petTox}${humanTox ? html`<span class="tox-h"> ${humanTox}</span>` : ''}</span></div>`}`;
}
const sourceLine = (e) => {
  const names = [...new Set(e.sources.map((s) => { const src = SOURCES.get(s.sourceId); return src?.publisher === '농촌진흥청' ? `농촌진흥청 ${src.title}` : src?.title.split(' (')[0].split(' / ')[0]; }))].filter(Boolean);
  const checked = e.sources.map((s) => s.checkedAt).sort().at(-1);
  return `출처: ${names.join('·')}, 확인일 ${fmtFull(checked)}`;
};

V.plant = (id) => {
  const p = id ? st.plants.find((x) => x.id === id) : null;
  if (!p) return html`${nav('뒤로')}<div class="empty"><div class="h-display">식물을 찾을 수 없어요</div></div>`;
  const e = entryOf(p);
  const w = waterOf(p);
  const season = seasonOf(today());
  const cyc = intervalFor(p, e, season);
  const recs = st.records[p.id] || [];
  const recIcon = { water: 'i-drop', check_wet: 'i-wet', fertilizer: 'i-fert', repot: 'i-pot', note: 'i-note' };
  return html`
  ${nav('뒤로', '', html`<button class="icon-btn" aria-label="기록 추가" data-act="sheet-record" data-arg="${p.id}">${icon('i-plus')}</button>`)}
  <section class="hero">
    ${plantPic(p, '', true)}
    <div>
      <h1 class="h-display${[...p.nickname].length > 7 ? ' long' : ''}">${p.nickname}</h1>
      ${e ? html`${e.nameKo !== p.nickname ? html`<div class="ko">${e.nameKo}</div>` : ''}<div class="sci">${e.scientificName}</div>`
        : p.nameStatus === 'not_in_catalog' ? html`<div class="sci">${p.scientificName}</div>${p.commonNameRef ? html`<div class="small muted">${T.K03ref}: ${p.commonNameRef}</div>` : ''}`
          : html`<div class="ko muted">${T.U03t}</div>`}
      <button class="where" data-act="sheet-edit" data-arg="${p.id}">${icon('i-pin')}${p.location || '위치 추가'}</button>
    </div>
  </section>
  <div class="card waterbar">
    <div><div class="lbl">${T.W09l}</div><div class="val">${w.overdueDays > 0 ? T.W09due(w.overdueDays) : w.isDue ? T.W09today : fmtMonthDay(w.due)}</div></div>
    <button class="btn btn-primary" data-act="water" data-arg="${p.id}">${icon('i-check')}물 줬어요</button>
  </div>
  ${e ? html`<div class="card care" aria-label="관리법 요약" data-testid="care-summary">${careRows(e, season)}</div>`
    : p.nameStatus === 'unknown' ? html`<div class="unknown-banner"><div class="t">${T.U03t}</div><p>${T.U03}</p>
      <div class="acts"><button class="btn btn-primary" data-act="find-for" data-arg="${p.id}">${icon('i-camera')}${T.U03btn}</button></div>
      ${lensClosed('margin:12px 0 0')}</div>`
      : html`<div class="unknown-banner"><p>${T.K03}</p></div>`}
  <div class="card cycle">
    <div><div class="t">${cyc.source === 'temp' ? T.U04t(cyc.days) : T.C01(cyc.days)}</div><div class="s">${cyc.source === 'user' ? T.C02s : cyc.source === 'temp' ? T.U04 : T.C01s(SEASON_KO[season])}</div></div>
    <button class="btn btn-soft" data-act="sheet-cycle" data-arg="${p.id}">바꾸기</button>
  </div>
  ${p.memo ? html`<p class="memo-box">${p.memo}</p>` : ''}
  <h2 class="section-h">기록</h2>
  <div class="card timeline">
    ${recs.length ? recs.map((r) => html`<div class="tl"><span class="dot">${icon(recIcon[r.type])}</span><div><div class="what">${T.REC[r.type]}</div>${r.note ? html`<div class="memo">${r.note}</div>` : ''}</div><span class="d">${fmtMonthDay(r.date)}<button class="rec-del" data-act="del-record" data-arg="${r.id}" aria-label="${fmtMonthDay(r.date)} ${T.REC[r.type]} 기록 지우기">${icon('i-close')}</button></span></div>`)
      : html`<div class="tl"><span class="dot">${icon('i-note')}</span><div><div class="what">아직 기록이 없어요</div><div class="memo">물을 주면 여기에 쌓여요</div></div><span></span></div>`}
  </div>
  <div class="row-btns"><button class="btn btn-line" data-act="sheet-record" data-arg="${p.id}">${icon('i-plus')}기록 추가</button>${e ? html`<button class="btn btn-soft" data-act="go" data-arg="#/catalog/${e.id}">관리법 전체 보기</button>` : ''}</div>
  <div class="row-btns"><button class="btn btn-line" data-act="sheet-edit" data-arg="${p.id}">${icon('i-note')}정보 바꾸기</button></div>
  ${e ? html`<p class="src">${sourceLine(e)}</p>` : ''}`;
};

V.find = () => {
  const f = st.find;
  if (!f.items.length) {
    return html`${nav('뒤로', '사진 확인')}
      <div class="empty" style="margin-top:20px"><div class="h-display">${T.F01t}</div><p>${T.F01s}</p>
      <button class="btn btn-primary" style="margin-top:14px" data-act="find-start">${icon('i-camera')}사진 고르기</button></div>`;
  }
  const sel = Math.min(f.sel, f.items.length - 1);
  const organ = f.organs[sel] || 'auto';
  return html`
  ${nav('취소', '사진 확인')}
  ${f.warn ? html`<p class="warnline on" style="margin:0 16px 10px">${f.warn}</p>` : ''}
  <div class="photo-main ${f.loading ? 'loading' : ''}" id="photoMain"><img src="${f.items[sel].url}" alt="고른 사진 ${sel + 1}"><span class="num">${sel + 1} / ${f.items.length}</span><div class="scan"></div></div>
  <div class="thumbs">
    ${f.items.map((x, i) => html`<button class="${i === sel ? 'on' : ''}" data-act="sel-photo" data-arg="${i}" aria-label="사진 ${i + 1}"><img src="${x.url}" alt=""></button>`)}
    ${f.items.length < MAX_PHOTOS ? html`<button class="add-ph" data-act="add-photo" aria-label="사진 더하기">${icon('i-plus')}</button>` : ''}
  </div>
  <div class="organ"><div class="q">${T.F04(sel + 1)} <span>${T.F04s}</span></div>
    <div class="seg" role="radiogroup">${ORGANS.map((o) => html`<button role="radio" aria-checked="${organ === o}" class="${organ === o ? 'on' : ''}" data-act="organ" data-arg="${o}">${ORGAN_KO[o]}</button>`)}</div></div>
  <p class="tip">${icon('i-leaf')}<span>${T.F03}</span></p>
  ${!PLANTNET_API_KEY && !mockMode() ? html`<div style="margin-top:14px">${lensOpen()}</div>` : ''}`;
};

function dockFind() {
  const f = st.find;
  if (!f.items.length) return '';
  const mock = mockMode();
  const blocked = st.settings.idBlockedUntil && new Date(st.settings.idBlockedUntil) > new Date();
  if (!PLANTNET_API_KEY && !mock) {
    const e = T.E.notConfigured;
    return html`<div class="notice" data-testid="not-configured"><b>${e.t}</b> ${e.p}</div>
      <button class="btn btn-primary btn-block" data-act="register-unknown-photo">${T.regUnknown}</button>`;
  }
  if (blocked && !mock) {
    return html`<div class="notice">${T.E.limit.t}. ${T.E.limit.p}</div><button class="btn btn-block" disabled>${T.E04btn}</button>`;
  }
  const rem = st.settings.lastRemaining;
  return html`<div class="${f.loading ? 'loading' : ''}">
    <div class="notice"><b>${T.F05b}</b> ${T.F05} <button class="link" data-act="go" data-arg="#/settings?about">자세히</button></div>
    <button class="btn btn-primary btn-block id-btn" data-act="identify">${icon('i-search')}${T.F06}</button>
    <div class="loading-msg" role="status"><span class="spinner"></span>${T.F07}</div>
    ${Number.isInteger(rem) && rem < 50 && !mock ? html`<p class="remain">${T.E05(rem)}</p>` : ''}</div>`;
}

function candCard(c, i) {
  const pct = Math.round(c.score * 100);
  const pctEl = html`<span class="pct">${T.P05(pct)}</span>`;
  const merged = c.mergedCount > 1 ? html`<p class="small muted" style="margin-top:6px">${T.K04(c.mergedCount)}</p>` : '';
  if (c.kind === 'species') {
    const e = CAT_BY_ID.get(c.catalogIds[0]);
    return html`<article class="card cand" data-cand="${i}" data-pct="${pct}">
      <div class="top">${entryIll(e)}<div>${chipLevel(c.level)}${pctEl}<div class="name">${e.nameKo}</div><div class="sci">${e.scientificName}</div></div></div>
      <p class="feat"><b>${T.Pline[c.level]}</b> ${e.summary}</p>
      ${c.matchKind === 'synonym' ? html`<p class="small muted" style="margin-top:6px">${T.K05(c.sci, e.scientificName)}</p>` : ''}${merged}
      <div class="acts"><button class="btn btn-primary" data-act="reg-cand" data-arg="${i}">${T.K01reg}</button><button class="btn btn-line" data-act="go" data-arg="#/catalog/${e.id}">${T.K01dex}</button></div></article>`;
  }
  if (c.kind === 'genus') {
    const members = c.catalogIds.map((id) => CAT_BY_ID.get(id));
    const gko = GENUS_KO[c.genus] || members[0].nameKo;
    return html`<article class="card cand" data-cand="${i}" data-pct="${pct}">
      <div class="top">${entryIll(members[0])}<div>${chipLevel(c.level)}${pctEl}<div class="name">${T.K02t(gko)}</div><div class="sci">${c.sci}</div></div></div>
      <div class="note c-info">${T.Pline[c.level]} ${T.K02}</div>${merged}
      <p class="genus-warn" data-testid="genus-warn">${icon('i-alert')}<span>${T.K02warn}</span></p>
      <div class="members">${members.map((m) => html`<button data-act="reg-member" data-arg="${i}:${m.id}">${entryIll(m)}<span class="m">${m.nameKo}</span>${icon('i-next')}</button>`)}</div>
      <div class="acts" style="grid-template-columns:1fr"><button class="btn btn-line" data-act="reg-sci" data-arg="${i}">${T.K02sci}</button></div></article>`;
  }
  return html`<article class="card cand" data-cand="${i}" data-pct="${pct}">
    <div class="top">${noPhoto()}<div>${chipLevel(c.level)}${pctEl}<div class="name sci" style="font-size:20px;color:var(--ink)">${c.sci}</div>${c.commonNames.length ? html`<div class="sci" style="font-style:normal;font-family:var(--sans)">${T.K03ref}: ${c.commonNames[0]}</div>` : ''}</div></div>
    <div class="note c-low">${T.Pline[c.level]} ${T.K03}</div>${merged}
    <div class="acts" style="grid-template-columns:1fr"><button class="btn btn-line" data-act="reg-sci" data-arg="${i}">${T.K03reg}</button></div></article>`;
}

V.result = () => {
  const f = st.find;
  const head = nav('사진 확인');
  const out = f.outcome;
  if (!out) return html`${head}<div class="empty"><div class="h-display">${T.F01t}</div><button class="btn btn-primary" style="margin-top:12px" data-act="find-start">${icon('i-camera')}사진 고르기</button></div>`;
  if (!out.ok) {
    const e = T.E[out.kind] || T.E.server;
    return html`${head}<section class="card err" data-testid="error-${out.kind}"><div class="em">${icon(e.ic)}</div><h1 class="h-display">${e.t}</h1><p>${e.p}</p>
      ${e.tips ? html`<ul>${e.tips.map((t) => html`<li>${icon('i-check')}${t}</li>`)}</ul>` : ''}
      <div class="acts">${e.retry ? html`<button class="btn btn-primary" data-act="identify">${T.retry}</button>` : ''}${e.repick ? html`<button class="btn btn-primary" data-act="find-start">${icon('i-camera')}${T.repick}</button>` : ''}
      ${e.noUnknown ? '' : html`<button class="btn ${e.retry || e.repick ? 'btn-line' : 'btn-primary'}" data-act="register-unknown-photo">${T.regUnknown}</button>`}</div></section>
      ${e.lens ? lensOpen() : ''}`;
  }
  const cs = out.cards;
  const first = cs[0]?.level;
  return html`${head}
  <header class="res-head">${f.items[0] ? html`<div class="ph"><img src="${f.items[0].url}" alt=""></div>` : ''}
    <div><h1 class="h-display">${T.F08t}</h1><p>${T.F08s}</p></div></header>
  ${first === 'low' ? lensOpen() : ''}
  ${cs.map(candCard)}
  ${first === 'mid' ? lensClosed() : ''}
  <p class="src">${T.F11}</p>`;
};

V.add = () => html`
  ${nav('내 식물', '식물 추가')}
  <div class="pad" style="padding-top:8px"><h1 class="h-display" style="font-size:28px">${T.G02t}</h1><p class="muted" style="margin-top:6px;font-size:16px;line-height:1.5">${T.G02}</p></div>
  <button class="card opt main" data-act="find-start"><span class="oi">${icon('i-camera')}</span><span><span class="t" style="display:block">사진으로 이름 찾기</span><span class="s" style="display:block">사진을 고르면 이름 후보를 보여 드려요</span></span>${icon('i-next')}</button>
  <button class="card opt" data-act="go" data-arg="#/catalog"><span class="oi">${icon('i-book')}</span><span><span class="t" style="display:block">도감에서 고르기</span><span class="s" style="display:block">이름을 알면 검색해서 바로 등록해요</span></span>${icon('i-next')}</button>
  <button class="card opt" data-act="register-unknown"><span class="oi">${icon('i-leaf')}</span><span><span class="t" style="display:block">${T.U01t}</span><span class="s" style="display:block">${T.U01s}</span></span>${icon('i-next')}</button>
  ${lensClosed()}`;

function catalogMatches() {
  const q = st.catQ.trim().toLowerCase().replace(/\s+/g, '');
  const filter = FILTERS.find((f) => f[0] === st.catF)?.[2];
  return CAT.filter((e) => {
    if (filter && !filter.includes(e.category)) return false;
    if (!q) return true;
    const hay = [e.nameKo, ...(e.aliasesKo || []), ...(e.nameEn || [])].map((s) => s.toLowerCase().replace(/\s+/g, ''));
    const sci = [e.scientificName, ...e.synonyms].map((s) => norm(s).replace(/\s+/g, ''));
    return hay.some((h) => h.includes(q)) || sci.some((s) => s.includes(norm(q).replace(/\s+/g, '')));
  });
}
const catalogItems = () => {
  const items = catalogMatches();
  if (!items.length) return html`<p class="page-sub" style="padding:20px 4px">찾는 식물이 도감에 없어요. 다른 이름이나 학명으로 찾아보세요.</p>`;
  return items.map((e) => html`<button class="cat" data-act="go" data-arg="#/catalog/${e.id}">${entryIll(e)}<div><div class="n">${e.nameKo}</div>${e.aliasesKo?.length ? html`<div class="al">${e.aliasesKo.slice(0, 2).join(', ')}</div>` : ''}<div class="sci">${e.scientificName}</div><div class="chips"><span class="chip c-info">${CATEGORY_KO[e.category]}</span><span class="chip c-low">키우기 ${DIFF_KO[e.difficulty]}</span>${e.toxicity.pets === 'toxic' ? html`<span class="chip c-danger">반려동물 주의</span>` : ''}</div></div>${icon('i-next')}</button>`);
};
V.catalog = () => html`
  <header class="page-h"><h1 class="h-display">도감</h1></header>
  <p class="page-sub">${st.renameTarget ? '이름을 정할 식물을 골라 주세요' : `흔한 실내식물·꽃 ${CAT.length}종`}</p>
  <label class="search">${icon('i-search')}<input type="search" id="catSearch" value="${st.catQ}" placeholder="${T.G03}" aria-label="도감 검색" autocomplete="off"></label>
  <div class="filters" role="tablist">${FILTERS.map(([k, label]) => html`<button role="tab" aria-selected="${st.catF === k}" class="${st.catF === k ? 'on' : ''}" data-act="filter" data-arg="${k}">${label}</button>`)}</div>
  <div class="cat-list" id="catList">${catalogItems()}</div>
  <p class="src">관리 정보 출처: 농촌진흥청 농사로 외. 항목마다 출처·확인일을 적었어요.</p>`;

V.dex = (id) => {
  const e = id ? CAT_BY_ID.get(id) : null;
  if (!e) return html`${nav('뒤로')}<div class="empty"><div class="h-display">도감에 없는 항목이에요</div></div>`;
  const season = seasonOf(today());
  const owned = activePlants().find((p) => p.catalogId === e.id);
  const [k, bg] = illFor(e);
  const SEAS = ['spring', 'summer', 'autumn', 'winter'];
  const tox = e.toxicity;
  const toxTitle = tox.pets === 'toxic' ? '반려동물에게 독성이 있어요' : tox.pets === 'non_toxic' ? '반려동물에게 독성이 없다고 알려져 있어요' : '독성 정보 확인 안 됨';
  // 독성 없음은 중립색·정보 아이콘, 있음·모름은 주의색(QA 하)
  const toxSafe = tox.pets === 'non_toxic';
  return html`
  ${nav('뒤로')}
  <div class="dex-hero" style="background:var(${bg})"><svg viewBox="0 0 120 160" style="--bg:var(${bg})" aria-hidden="true"><use href="#ill-${k}"/></svg></div>
  <div class="dex-title"><h1 class="h-display">${e.nameKo}</h1><div class="sci">${e.scientificName}</div><div class="small muted">${T.G05}${e.familyKo ? ` · ${e.familyKo}` : ''}</div><p>${e.summary}</p>
    <div class="chip-row"><span class="chip c-info">${CATEGORY_KO[e.category]}</span><span class="chip c-low">키우기 ${DIFF_KO[e.difficulty]}</span>${owned ? html`<span class="chip c-high">${icon('i-check')}${T.G07own(owned.nickname)}</span>` : ''}</div>
    ${e.features?.length ? html`<ul class="feat-list">${e.features.map((f) => html`<li>${f}</li>`)}</ul>` : ''}</div>
  <div class="card facts">
    <div class="care-row">${icon('i-sun')}<span class="k">빛</span><span class="v">${e.light.text}</span></div>
    <div class="care-row">${icon('i-drop')}<span class="k">물</span><span class="v">${e.water[season].text}</span>
      <div style="grid-column:2/-1"><div class="seasons">${SEAS.map((s) => html`<div class="${s === season ? 'now' : ''}"><b>${SEASON_KO[s]}</b><span>${e.water[s].intervalDays[0]}~${e.water[s].intervalDays[1]}일</span></div>`)}</div>
      <p class="small muted" style="margin-top:8px">${T.C10}</p></div></div>
    <div class="care-row">${icon('i-thermo')}<span class="k">온도</span><span class="v">${e.temperature.optimalMin}~${e.temperature.optimalMax}℃, 겨울에도 ${e.temperature.winterMin}℃ 이상${e.temperature.text ? `. ${e.temperature.text}` : ''}</span></div>
    <div class="care-row">${icon('i-humid')}<span class="k">습도</span><span class="v">${e.humidity.text || ''}</span></div>
    <div class="care-row">${icon('i-pot')}<span class="k">흙</span><span class="v">${e.soil.text}${e.repot ? ` ${e.repot.text}` : ''}</span></div>
    <div class="care-row">${icon('i-fert')}<span class="k">비료</span><span class="v">${e.fertilizer.text}${e.fertilizer.months?.length ? ` (${e.fertilizer.months.join('·')}월)` : ''}</span></div>
  </div>
  <div class="tox ${toxSafe ? 'safe' : ''}" data-testid="dex-tox"><div class="t">${icon(toxSafe ? 'i-info' : 'i-alert')}${toxTitle}</div><p>${tox.pets === 'unknown' ? T.G04 : tox.text}</p></div>
  ${e.cautions?.length ? html`<div class="card facts" style="padding:12px 16px">${e.cautions.map((c) => html`<p class="small" style="margin:4px 0">${c}</p>`)}</div>` : ''}
  <div class="src"><p>${sourceLine(e)}</p><ul class="src-list">${e.sources.map((s) => html`<li><a href="${s.url}" target="_blank" rel="noopener noreferrer">${SOURCES.get(s.sourceId)?.title || s.sourceId}</a> (${s.checkedAt})</li>`)}</ul></div>`;
};
function dockDex(id) {
  const e = id ? CAT_BY_ID.get(id) : null;
  if (!e) return '';
  if (st.renameTarget) return html`<button class="btn btn-primary btn-block" data-act="choose-catalog" data-arg="${e.id}">${icon('i-check')}${T.L06choose}</button>`;
  return html`<button class="btn btn-primary btn-block" data-act="reg-catalog" data-arg="${e.id}">${icon('i-plus')}${T.G07reg}</button>`;
}

V.settings = () => {
  const s = st.settings;
  const nPhotos = st.photoUrls.size;
  const recCount = Object.values(st.records).reduce((a, b) => a + b.length, 0);
  const last = s.lastBackupAt ? `${fmtMonthDay(kstDateOf(s.lastBackupAt))} (${diffDays(today(), kstDateOf(s.lastBackupAt))}일 전)` : '아직 없어요';
  const withPhotos = s.backupPhotos !== false;
  const time = s.calendarTime || '08:00';
  const rep = s.calendarRepeat || 'daily';
  const demo = mockMode() === 'demo';
  return html`
  ${nav('내 식물', '설정·백업')}
  <div class="keep">${icon('i-alert')}<span>${T.B03}</span></div>
  <p class="set-label">백업</p>
  <div class="card set-group">
    <div class="set-row"><div><div class="k">마지막 백업</div><div class="s" data-testid="last-backup">${last}</div></div></div>
    <button class="set-row" data-act="toggle-photos" role="switch" aria-checked="${withPhotos}"><div><div class="k">${T.B04t}</div><div class="s">${T.B04(nPhotos, st.photoMb ?? '…')}</div></div><span class="switch ${withPhotos ? '' : 'off'}"></span></button>
    <button class="set-row" data-act="export"><span style="color:var(--indigo-text)">${icon('i-down')}</span><div><div class="k" style="color:var(--indigo-text)">백업 파일 만들기</div></div></button>
    <button class="set-row" data-act="import"><span style="color:var(--indigo-text)">${icon('i-up')}</span><div><div class="k" style="color:var(--indigo-text)">백업 파일 불러오기</div><div class="s">지금 기록과 합치거나 바꿀 수 있어요</div></div></button>
  </div>
  <p class="set-label">캘린더 알림</p>
  <div class="card set-group">
    <label class="set-row"><div><div class="k">${T.A02t}</div><div class="s">${fmtTime(time)}</div></div><input class="time-in" type="time" id="calTime" value="${time}" aria-label="${T.A02t}"></label>
    <div class="set-row" style="display:block"><div class="k">${T.A02r}</div>
      <div class="seg" style="margin-top:8px">${Object.entries(T.A02opts).map(([k, v]) => html`<button class="${rep === k ? 'on' : ''}" data-act="cal-repeat" data-arg="${k}" aria-pressed="${rep === k}">${v}</button>`)}</div></div>
    <button class="set-row" data-act="ics"><span style="color:var(--indigo-text)">${icon('i-cal')}</span><div><div class="k" style="color:var(--indigo-text)">${T.A01t}</div><div class="s">${T.A01}</div></div></button>
    ${s.calendarExportedAt ? html`<div class="set-row"><div class="s">${T.A04} ${T.A05}</div></div>` : ''}
  </div>
  <p class="set-label">이름 찾기</p>
  <div class="card set-group">
    <button class="set-row" data-act="toggle-demo" role="switch" aria-checked="${demo}"><div><div class="k">${T.N03t}</div><div class="s">${T.N03}</div></div><span class="switch ${demo ? '' : 'off'}"></span></button>
    <div class="set-row" id="about"><div><div class="k">이름 판별: Pl@ntNet</div><div class="s">${T.F10} 이름 판별은 Pl@ntNet 제공(Powered by Pl@ntNet).</div></div></div>
  </div>
  <p class="set-label">저장 공간</p>
  <div class="card set-group"><div class="set-row" style="display:block"><div style="display:flex;justify-content:space-between"><span class="k">사용 중</span><span class="muted" id="usage">${st.usageText || '확인 중'}</span></div><div class="meter"><i style="width:${st.usagePct ?? 2}%"></i></div><div class="s" style="margin-top:6px">식물 ${st.plants.filter((p) => !p.archived).length}개, 기록 ${recCount}개, 사진 ${nPhotos}장</div></div></div>
  <p class="set-label">출처·정보</p>
  <div class="card set-group">
    <div class="set-row"><div><div class="k">도감 출처 (${catalogData.catalogVersion} 판)</div>${catalogData.sourcesIndex.map((src) => html`<div class="s">${src.title} — ${src.publisher}</div>`)}</div></div>
    <div class="set-row"><div><div class="k">글꼴</div><div class="s">Pretendard, 함렡(Hahmlet) — SIL 오픈 폰트 라이선스 1.1${st.preview ? '' : html` (<a href="./fonts/LICENSE-Pretendard-OFL.txt">Pretendard</a>, <a href="./fonts/LICENSE-Hahmlet-OFL.txt">Hahmlet</a>)`}</div></div></div>
    <div class="set-row"><div><div class="k">이 앱이 밖으로 보내는 것</div><div class="s">[이름 찾기]를 누를 때 고른 사진만 Pl@ntNet으로 보내요. 그 밖의 기록·사진은 이 기기 밖으로 나가지 않아요. 광고·분석 도구는 쓰지 않아요.</div></div></div>
    <div class="set-row"><div><div class="k">앱 버전</div><div class="s">${APP_VERSION}</div></div></div>
  </div>`;
};

// ---------------------------------------------------------------- 라우터·렌더
function route() {
  const h = location.hash.replace(/^#/, '') || '/today';
  const [path] = h.split('?');
  const parts = path.split('/').filter(Boolean);
  return { name: parts[0] || 'today', arg: parts.slice(1).join('/') ? decodeURIComponent(parts.slice(1).join('/')) : null, query: h.split('?')[1] || '' };
}
const TAB_OF = { today: 'today', plants: 'plants', plant: 'plants', add: 'plants', settings: 'plants', find: 'find', catalog: 'catalog' };

// 복구 화면(보안 S2): 화면을 그리다 예외가 나도 백업·설정으로 갈 수 있게
const recoveryView = () => html`<section class="card err" data-testid="recovery"><div class="em">${icon('i-info')}</div><h1 class="h-display">${T.R01.t}</h1><p>${T.R01.p}</p>
  <div class="acts col"><button class="btn btn-primary" data-act="rescue-export">${icon('i-down')}${T.R01.export}</button><button class="btn btn-line" data-act="go" data-arg="#/settings">${T.R01.settings}</button><button class="btn btn-line" data-act="rescue-reload">${T.R01.reload}</button></div></section>`;
function showRecovery(err) {
  if (err) console.error(err);
  if (!$('#view')) return;
  $('#view').innerHTML = String(recoveryView());
  for (const id of ['#dock', '#ctaDock']) { $(id).innerHTML = ''; $(id).classList.remove('on'); }
  document.documentElement.style.setProperty('--dockh', '0px');
}

function render() {
  try {
    renderRoute();
  } catch (e) {
    showRecovery(e);
  }
}
function renderRoute() {
  const r = route();
  // 해시의 id 검사(보안 S2): 허용 문자가 아니면 '찾을 수 없어요'로
  const id = r.arg !== null && ROUTE_ID.test(r.arg) ? r.arg : null;
  let body;
  let dock = '';
  let cta = '';
  if (r.name === 'plants') body = V.plants();
  else if (r.name === 'plant') body = V.plant(id);
  else if (r.name === 'find' && r.arg === 'result') body = V.result();
  else if (r.name === 'find') { body = V.find(); dock = dockFind(); }
  else if (r.name === 'add') body = V.add();
  else if (r.name === 'catalog' && r.arg) { body = V.dex(id); cta = dockDex(id); }
  else if (r.name === 'catalog') body = V.catalog();
  else if (r.name === 'settings') body = V.settings();
  else body = V.today();
  $('#view').innerHTML = String(body);
  $('#dock').innerHTML = String(dock);
  $('#dock').classList.toggle('on', !!String(dock));
  $('#ctaDock').innerHTML = String(cta);
  $('#ctaDock').classList.toggle('on', !!String(cta));
  const tab = TAB_OF[r.name] || 'today';
  for (const b of document.querySelectorAll('.tab')) {
    const on = b.dataset.tab === tab;
    b.classList.toggle('on', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  const n = dueList().length;
  const badge = $('#badge');
  badge.textContent = n;
  badge.hidden = n === 0;
  try { if (navigator.setAppBadge) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {}); } catch { /* 보조 기능 */ }
  $('#demoFlag').hidden = !mockMode();
  document.documentElement.classList.toggle('demo', !!mockMode());
  requestAnimationFrame(syncDockPadding);
  if (r.name === 'settings') refreshUsage();
}
function syncDockPadding() {
  const d = $('#dock').classList.contains('on') ? $('#dock') : $('#ctaDock').classList.contains('on') ? $('#ctaDock') : null;
  document.documentElement.style.setProperty('--dockh', `${d ? d.offsetHeight : 0}px`);
}
async function refreshUsage() {
  const est = await storageEstimate();
  let mb = 0;
  for (const id of st.photoUrls.keys()) {
    const p = await st.db.get('photos', id);
    if (p) mb += (p.main.byteLength + p.thumb.byteLength) * 1.37;
  }
  const photoMb = Math.max(0.1, Math.round((mb / 1048576) * 10) / 10);
  const text = est?.usage !== undefined ? `약 ${Math.max(0.1, Math.round((est.usage / 1048576) * 10) / 10)}MB` : '확인할 수 없어요';
  const pct = est?.quota ? Math.min(100, Math.max(2, (est.usage / est.quota) * 100)) : 2;
  if (text !== st.usageText || photoMb !== st.photoMb || pct !== st.usagePct) {
    st.usageText = text; st.photoMb = photoMb; st.usagePct = pct;
    if (route().name === 'settings') { const y = scrollY; render(); scrollTo(0, y); }
  }
}

function go(hash, { replace = false } = {}) {
  if (location.hash === hash) { render(); return; }
  st.navDepth += 1;
  if (replace) location.replace(hash); else location.hash = hash;
}

// ---------------------------------------------------------------- 알림·시트·대화상자
function toast(msg, undoFn = null) {
  clearTimeout(st.toastTimer);
  st.undo = undoFn;
  $('#toastMsg').textContent = msg;
  $('#toastBtn').hidden = !undoFn;
  $('#toast').classList.add('on');
  st.toastTimer = setTimeout(() => { $('#toast').classList.remove('on'); st.undo = null; }, 5000);
}
function openSheet(content) {
  $('#sheet').innerHTML = String(content);
  $('#sheet').classList.add('on');
  $('#scrim').classList.add('on');
}
function openDialog(content) {
  $('#dialog').innerHTML = String(content);
  $('#dialog').classList.add('on');
  $('#scrim').classList.add('on');
  $('#dialog').querySelector('button')?.focus();
}
function closeOverlays() {
  for (const id of ['#sheet', '#dialog', '#scrim']) $(id).classList.remove('on');
  st.sheet = null;
  st.dialog = null;
}
function confirmDialog(title, body, yes, no, onYes, { danger = false } = {}) {
  st.dialog = { onYes };
  openDialog(html`<h2>${title}</h2>${body ? html`<p>${body}</p>` : ''}<div class="acts"><button class="btn btn-line" data-act="close-overlay">${no}</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-act="dialog-yes">${yes}</button></div>`);
}

function sheetRecord(plantId) {
  const p = st.plants.find((x) => x.id === plantId);
  st.rec ||= { plantId, type: 'water', date: today(), note: '' };
  const r = st.rec;
  const TYPES = [['water', 'i-drop', '물'], ['fertilizer', 'i-fert', '비료'], ['repot', 'i-pot', '분갈이'], ['note', 'i-note', '메모']];
  openSheet(html`<div class="grab"></div><h2>${T.W10t}</h2><p class="sub">${p.nickname}</p>
    <div class="field"><span class="lb">${T.W10q}</span><div class="types">${TYPES.map(([k, ic, label]) => html`<button class="${r.type === k ? 'on' : ''}" aria-pressed="${r.type === k}" data-act="rec-type" data-arg="${k}">${icon(ic)}${label}</button>`)}</div></div>
    <div class="field"><label class="lb" for="recDate">날짜</label><input class="box" type="date" id="recDate" value="${r.date}" max="${today()}"></div>
    <p class="warnline" id="recWarn">${T.W11}</p>
    <div class="field"><label for="recMemo">${T.W10memo} <span class="muted" style="font-weight:500">(선택)</span></label><textarea id="recMemo" maxlength="300" placeholder="${T.W10ph}">${r.note}</textarea></div>
    <div class="acts"><button class="btn btn-primary btn-block" data-act="save-record">저장</button></div>`);
}
function sheetCycle(plantId) {
  const p = st.plants.find((x) => x.id === plantId);
  const e = entryOf(p);
  const season = seasonOf(today());
  const base = e ? e.water[season].intervalDays[0] : TEMP_INTERVAL;
  st.cycle ||= { plantId, val: intervalFor(p, e, season).days, all: p.water?.override?.mode === 'all' };
  const c = st.cycle;
  openSheet(html`<div class="grab"></div><h2>${T.C03t}</h2><p class="sub">${e ? T.C03(p.nickname, SEASON_KO[season], base) : `${p.nickname} — ${T.U04}`}</p>
    <div class="stepper"><button data-act="cyc" data-arg="-1" aria-label="하루 줄이기">${icon('i-minus')}</button><div class="val" id="cycVal" aria-live="polite">${c.val}일<small>마다 확인</small></div><button data-act="cyc" data-arg="1" aria-label="하루 늘리기">${icon('i-plus')}</button></div>
    <div class="warnline ${c.val < base * 0.5 ? 'on' : ''}">${T.C07}</div>
    <button class="check ${c.all ? 'on' : ''}" data-act="cyc-all" aria-pressed="${c.all}"><span class="bx">${c.all ? icon('i-check') : ''}</span><span><span class="t" style="display:block">${T.C05t}</span><span class="s" style="display:block">${c.all ? T.C06 : T.C05(SEASON_KO[season])}</span></span></button>
    <div class="acts"><button class="btn btn-primary btn-block" data-act="save-cycle">저장</button><button class="btn btn-line btn-block" data-act="reset-cycle">${T.C08reset}</button></div>`);
}
function sheetEdit(plantId) {
  const p = st.plants.find((x) => x.id === plantId);
  st.sheet = { kind: 'edit', plantId };
  openSheet(html`<div class="grab"></div><h2>정보 바꾸기</h2><p class="sub">${p.nickname}</p>
    <div class="field"><label class="lb" for="edNick">애칭</label><input class="box" id="edNick" maxlength="30" value="${p.nickname}"></div>
    <div class="field"><label class="lb" for="edLoc">위치</label><input class="box" id="edLoc" maxlength="30" value="${p.location || ''}" placeholder="예: 거실 창가"></div>
    <div class="field"><label class="lb" for="edAcq">들인 날</label><input class="box" type="date" id="edAcq" value="${p.acquiredAt}" max="${today()}"></div>
    <div class="field"><label class="lb" for="edMemo">메모</label><textarea id="edMemo" maxlength="500">${p.memo || ''}</textarea></div>
    <p class="warnline" id="edWarn"></p>
    <div class="acts"><button class="btn btn-primary btn-block" data-act="save-edit">저장</button>
      <button class="btn btn-line btn-block" data-act="change-photo">${icon('i-camera')}대표 사진 바꾸기</button>
      <button class="btn btn-line btn-block danger-text" data-act="delete-plant">이 식물 지우기</button></div>`);
}

// ---------------------------------------------------------------- 사진 고르기·이름 찾기
const picker = () => $('#picker');
function openPicker(mode) {
  st.pickMode = mode;
  const inp = picker();
  inp.value = '';
  inp.multiple = mode !== 'replace-photo';
  inp.click();
}
async function onPicked(files) {
  const mode = st.pickMode;
  if (!files.length) return;
  if (mode === 'replace-photo') return replacePhoto(files[0]);
  const f = st.find;
  if (mode === 'new') {
    for (const it of f.items) URL.revokeObjectURL(it.url);
    st.find = { items: [], organs: [], sel: 0, loading: false, outcome: null, forPlantId: st.pendingFor || null };
    st.pendingFor = null;
  }
  const room = MAX_PHOTOS - st.find.items.length;
  const take = [...files].slice(0, room);
  st.find.warn = files.length > room ? T.F02 : null;
  let bad = 0;
  for (const file of take) {
    try {
      const out = await processPhoto(file);
      st.find.items.push({ ...out, url: URL.createObjectURL(out.main) });
      st.find.organs.push('auto');
    } catch (e) {
      if (!(e instanceof PhotoError)) console.warn(e);
      bad += 1;
    }
  }
  if (!st.find.items.length) {
    st.find.outcome = { ok: false, kind: 'unreadable' };
    go('#/find/result');
    return;
  }
  if (bad) toast(`${T.E.unreadable.t}. ${T.E.unreadable.p}`);
  st.find.sel = mode === 'new' ? 0 : st.find.items.length - 1;
  if (route().name === 'find' && !route().arg) render(); else go('#/find');
}

async function runIdentify() {
  const f = st.find;
  if (f.loading || !f.items.length) return;
  f.loading = true;
  render();
  const out = await identify({ images: f.items.map((x) => x.identify), organs: f.organs }, {
    apiKey: PLANTNET_API_KEY, lang: PLANTNET_LANG, online: navigator.onLine, mock: mockMode(),
    blockedUntil: mockMode() ? null : st.settings.idBlockedUntil,
  });
  f.loading = false;
  if (out.ok) {
    out.cards = buildCandidates(out.results, CAT);
    if (out.remaining !== null && !mockMode()) await setSetting('lastRemaining', out.remaining);
  } else if (out.kind === 'limit' && out.blockedUntil && !mockMode()) {
    await setSetting('idBlockedUntil', out.blockedUntil);
  }
  f.outcome = out;
  go('#/find/result');
}
async function setSetting(k, v) {
  await st.db.setSetting(k, v);
  st.settings[k] = v;
}

// ---------------------------------------------------------------- 등록
function nextUnknownNumber() {
  let max = 0;
  for (const p of st.plants) {
    const m = /^이름 모를 식물 (\d+)$/.exec(p.nickname);
    if (m) max = Math.max(max, +m[1]);
  }
  return max + 1;
}
async function savePhotoFrom(item) {
  const id = uid();
  try {
    await st.db.put('photos', { id, mime: 'image/jpeg', main: await item.main.arrayBuffer(), thumb: await item.thumb.arrayBuffer() });
    return id;
  } catch (e) {
    if (e?.name === 'QuotaExceededError') toast(T.B11);
    return null;
  }
}
/** spec: {catalogId?, scientificName?, nameStatus, commonNameRef?} */
async function register(spec, { withPhoto = true } = {}) {
  const f = st.find;
  const now = new Date().toISOString();
  const hist = f.outcome?.ok && f.outcome.results[0] ? [{ at: now, topScientificName: f.outcome.results[0].sci, score: f.outcome.results[0].score, engineVersion: f.outcome.version || '' }] : [];
  const e = spec.catalogId ? CAT_BY_ID.get(spec.catalogId) || null : null;
  const target = f.forPlantId ? st.plants.find((p) => p.id === f.forPlantId) : st.renameTarget ? st.plants.find((p) => p.id === st.renameTarget) : null;
  if (target) {
    // 이름 모름 식물의 이름 정하기(2-8): 기록·사진·애칭 유지
    const updated = { ...target, catalogId: e?.id || null, scientificName: e?.scientificName || spec.scientificName || null, nameStatus: e ? 'confirmed' : 'not_in_catalog', commonNameRef: spec.commonNameRef || null, idHistory: [...hist, ...(target.idHistory || [])].slice(0, 5) };
    await st.db.savePlant(updated);
    clearFind();
    st.renameTarget = null;
    await loadAll();
    go(`#/plant/${updated.id}`, { replace: true });
    toast(T.U06);
    const o = updated.water?.override;
    if (e && o) {
      const season = seasonOf(today());
      const mine = intervalFor(updated, e, season).days;
      const theirs = e.water[season].intervalDays[0];
      confirmDialog(T.U05(mine, theirs), '', T.U05yes, T.U05no, async () => {
        await st.db.savePlant({ ...updated, water: { ...updated.water, override: null } });
        await loadAll();
        render();
      });
    }
    return;
  }
  const photoId = withPhoto && f.items[0] ? await savePhotoFrom(f.items[0]) : null;
  const nickname = (e ? e.nameKo : spec.nameStatus === 'unknown' ? T.U02(nextUnknownNumber()) : spec.scientificName || T.U02(nextUnknownNumber())).slice(0, 30);
  const plant = {
    id: uid(), nickname, nameStatus: spec.nameStatus, catalogId: e?.id || null,
    scientificName: e ? e.scientificName : spec.scientificName || null, commonNameRef: spec.commonNameRef || null,
    photoId, location: '', acquiredAt: today(), water: { override: null, snoozeUntil: null }, memo: '',
    idHistory: hist, archived: false,
  };
  const first = !st.plants.length;
  await st.db.savePlant(plant);
  if (first) requestPersist();
  if (withPhoto) clearFind();
  await loadAll();
  go(`#/plant/${plant.id}`, { replace: route().name === 'find' });
  toast(T.F09(eul(nickname)));
  if (activePlants().length === 3 && !st.settings.lastBackupAt && !st.settings.backupPromptShown) {
    await setSetting('backupPromptShown', true);
    confirmDialog(T.B02, '', T.B02yes, T.B02no, () => go('#/settings'));
  }
}
function clearFind() {
  for (const it of st.find.items) URL.revokeObjectURL(it.url);
  st.find = { items: [], organs: [], sel: 0, loading: false, outcome: null, forPlantId: null };
}
async function replacePhoto(file) {
  const plantId = st.sheet?.plantId;
  const p = st.plants.find((x) => x.id === plantId);
  if (!p) return;
  try {
    const out = await processPhoto(file);
    const id = await savePhotoFrom(out);
    if (!id) return;
    if (p.photoId) await st.db.delete('photos', p.photoId);
    await st.db.savePlant({ ...p, photoId: id });
    closeOverlays();
    await loadAll();
    render();
    toast('대표 사진을 바꿨어요');
  } catch {
    toast(`${T.E.unreadable.t}. ${T.E.unreadable.p}`);
  }
}

// ---------------------------------------------------------------- 물 기록
async function water(id) {
  const before = st.plants.find((p) => p.id === id);
  const act = applyWatered(before, today(), uid);
  await st.db.addRecord(act.record, act.plant);
  await loadAll();
  render();
  const w = waterOf(st.plants.find((p) => p.id === id));
  toast(T.W05(fmtMonthDay(w.due)), async () => {
    await st.db.deleteRecord(act.record.id, before);
    await loadAll();
    render();
  });
}
async function waterAll() {
  const list = dueList();
  const done = [];
  for (const { plant } of list) {
    const act = applyWatered(plant, today(), uid);
    await st.db.addRecord(act.record, act.plant);
    done.push({ act, before: plant });
  }
  await loadAll();
  render();
  toast(T.W07(done.length), async () => {
    for (const d of done) await st.db.deleteRecord(d.act.record.id, d.before);
    await loadAll();
    render();
  });
}
async function stillWet(id) {
  const before = st.plants.find((p) => p.id === id);
  const act = applyStillWet(before, today(), uid);
  await st.db.addRecord(act.record, act.plant);
  await loadAll();
  render();
  toast(T.W06, async () => {
    await st.db.deleteRecord(act.record.id, before);
    await loadAll();
    render();
  });
}

// ---------------------------------------------------------------- 백업·캘린더
function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
async function doExport() {
  const b = await exportBackup(st.db, { includePhotos: st.settings.backupPhotos !== false, appVersion: APP_VERSION, catalogVersion: catalogData.catalogVersion });
  const name = backupFileName();
  const blob = new Blob([serializeBackup(b)], { type: 'application/json' });
  const file = typeof File === 'function' ? new File([blob], name, { type: 'application/json' }) : null;
  let shared = false;
  if (file && navigator.canShare?.({ files: [file] }) && /iPhone|iPad|iPod/.test(navigator.userAgent)) {
    try { await navigator.share({ files: [file] }); shared = true; } catch (e) { if (e?.name === 'AbortError') shared = true; }
  }
  if (!shared) download(blob, name);
  await loadAll();
  render();
  toast(T.B05);
}
async function onImportFile(file) {
  if (!file) return;
  if (file.size > 200 * 1024 * 1024) { toast(T.B09); return; }
  const parsed = parseBackup(await file.text(), { catalogIds: CAT_IDS });
  if (!parsed.ok) {
    openDialog(html`<h2>${parsed.error === 'newer' ? T.B10 : T.B09}</h2><div class="acts"><button class="btn btn-primary" data-act="close-overlay">확인</button></div>`);
    return;
  }
  st.dialog = { parsed };
  openDialog(html`<h2>${T.B06t}</h2><p>${T.B06(parsed.counts)}</p><div class="acts col"><button class="btn btn-primary" data-act="import-merge">${T.B06merge}</button><button class="btn btn-line" data-act="import-replace">${T.B06replace}</button><button class="btn btn-line" data-act="close-overlay">취소</button></div>`);
}
async function finishImport(parsed, mode) {
  try {
    // 가져온 사진은 모두 다시 인코딩해서 저장(보안 S1). 읽을 수 없는 사진은 빼고 식물만 가져옴
    const data = await reencodeBackupPhotos(parsed.data, processPhoto);
    const c = await importBackup(st.db, data, mode);
    closeOverlays();
    await loadAll();
    render();
    toast(T.B08(c));
  } catch (e) {
    closeOverlays();
    toast(e?.name === 'QuotaExceededError' ? T.B11 : T.B09);
  }
}
function appUrl() {
  return location.href.split('#')[0].split('?')[0].replace(/index\.html$/, '');
}
async function doIcs() {
  const time = st.settings.calendarTime || '08:00';
  const repeat = st.settings.calendarRepeat || 'daily';
  const text = buildIcs({ time, repeat, appUrl: appUrl(), uidHost: location.hostname || 'plant-note.local' });
  download(new Blob([text], { type: 'text/calendar;charset=utf-8' }), 'plant-note-reminder.ics');
  await setSetting('calendarExportedAt', new Date().toISOString());
  render();
  toast(T.A03);
}

// ---------------------------------------------------------------- 동작
const A = {
  go: (arg) => {
    if (arg === '#/settings?about') { go('#/settings'); setTimeout(() => $('#about')?.scrollIntoView({ block: 'center' }), 50); return; }
    go(arg);
  },
  tab: (arg) => {
    st.renameTarget = arg === 'catalog' ? st.renameTarget : null;
    if (arg === 'find') { openPicker('new'); return; }
    go({ today: '#/today', plants: '#/plants', catalog: '#/catalog' }[arg]);
  },
  back: () => {
    if (st.navDepth > 0 && history.length > 1) { st.navDepth -= 1; history.back(); return; }
    const r = route();
    go(r.name === 'plant' || r.name === 'add' || r.name === 'settings' ? '#/plants' : r.name === 'catalog' ? '#/catalog' : r.name === 'find' && r.arg ? '#/find' : '#/today', { replace: true });
  },
  'open-plant': (id) => go(`#/plant/${id}`),
  'find-start': () => openPicker('new'),
  'find-for': async (id) => {
    const p = st.plants.find((x) => x.id === id);
    const ph = p?.photoId && (await st.db.get('photos', p.photoId));
    if (ph) {
      clearFind();
      // 저장된 사진도 보내기 전에 다시 인코딩(보안 S1: 백업에서 온 사진의 EXIF·위치 정보 제거)
      let out;
      try {
        out = await processPhoto(new Blob([ph.main], { type: ph.mime }));
      } catch {
        st.find.outcome = { ok: false, kind: 'unreadable' };
        go('#/find/result');
        return;
      }
      st.find = { items: [{ ...out, url: URL.createObjectURL(out.main) }], organs: ['auto'], sel: 0, loading: false, outcome: null, forPlantId: id };
      go('#/find');
    } else {
      st.pendingFor = id;
      openPicker('new');
    }
  },
  'add-photo': () => openPicker('add'),
  'sel-photo': (i) => { st.find.sel = +i; render(); },
  organ: (o) => { st.find.organs[st.find.sel] = o; render(); },
  identify: () => runIdentify(),
  'reg-cand': (i) => regCandidate(+i, (c) => ({ catalogId: c.catalogIds[0], nameStatus: 'confirmed' })),
  'reg-member': (arg) => {
    // 같은 무리(속 일치)에서 고르면 '가능성 낮음'처럼 확인 한 번(QA 중4, PM 결정)
    const [i, id] = arg.split(':');
    const c = st.find.outcome?.cards?.[+i];
    if (!c || !c.catalogIds.includes(id)) return;
    const k = T.K02confirm;
    confirmDialog(k.t, k.p, k.yes, k.no, () => register({ catalogId: id, nameStatus: 'confirmed' }, { withPhoto: true }));
  },
  'reg-sci': (i) => regCandidate(+i, (c) => ({ scientificName: c.sci, nameStatus: 'not_in_catalog', commonNameRef: c.commonNames[0] || null })),
  'reg-catalog': (id) => register({ catalogId: id, nameStatus: 'confirmed' }, { withPhoto: false }),
  'choose-catalog': (id) => register({ catalogId: id, nameStatus: 'confirmed' }, { withPhoto: false }),
  'register-unknown': () => register({ nameStatus: 'unknown' }, { withPhoto: false }),
  'register-unknown-photo': () => {
    if (st.find.forPlantId) { const id = st.find.forPlantId; clearFind(); go(`#/plant/${id}`); return; }
    register({ nameStatus: 'unknown' }, { withPhoto: true });
  },
  'lens-catalog': () => {
    const r = route();
    if (r.name === 'plant') st.renameTarget = r.arg;
    else if (st.find.forPlantId) st.renameTarget = st.find.forPlantId;
    go('#/catalog');
    setTimeout(() => $('#catSearch')?.focus(), 50);
  },
  filter: (k) => { st.catF = k; $('#catList').innerHTML = String(catalogItems()); for (const b of document.querySelectorAll('.filters button')) { const on = b.dataset.arg === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); } },
  water: (id) => water(id),
  'water-all': () => waterAll(),
  wet: (id) => stillWet(id),
  undo: async () => {
    const fn = st.undo;
    st.undo = null;
    $('#toast').classList.remove('on');
    if (fn) await fn();
  },
  'sheet-record': (id) => { st.rec = null; sheetRecord(id); },
  'rec-type': (k) => { st.rec.type = k; st.rec.note = $('#recMemo').value; st.rec.date = $('#recDate').value; sheetRecord(st.rec.plantId); },
  'save-record': async () => {
    const date = $('#recDate').value;
    const note = $('#recMemo').value.slice(0, 300);
    if (!isYmd(date) || date > today()) { $('#recWarn').classList.add('on'); return; }
    const p = st.plants.find((x) => x.id === st.rec.plantId);
    await st.db.addRecord({ id: uid(), plantId: p.id, type: st.rec.type, date, note }, st.rec.type === 'water' ? { ...p, water: { ...p.water, snoozeUntil: null } } : null);
    closeOverlays();
    await loadAll();
    render();
    toast(T.W10done);
  },
  'del-record': (id) => confirmDialog('이 기록을 지울까요?', '물 확인 날짜가 다시 계산돼요.', '지우기', '취소', async () => {
    await st.db.deleteRecord(id);
    closeOverlays();
    await loadAll();
    render();
    toast('기록을 지웠어요');
  }, { danger: true }),
  'sheet-cycle': (id) => { st.cycle = null; sheetCycle(id); },
  cyc: (d) => { st.cycle.val = Math.min(60, Math.max(1, st.cycle.val + +d)); sheetCycle(st.cycle.plantId); },
  'cyc-all': () => { st.cycle.all = !st.cycle.all; sheetCycle(st.cycle.plantId); },
  'save-cycle': async () => {
    const p = st.plants.find((x) => x.id === st.cycle.plantId);
    const season = seasonOf(today());
    const old = p.water?.override;
    const override = st.cycle.all ? { mode: 'all', days: st.cycle.val }
      : { mode: 'season', spring: null, summer: null, autumn: null, winter: null, ...(old?.mode === 'season' ? old : {}), [season]: st.cycle.val };
    await st.db.savePlant({ ...p, water: { ...p.water, override } });
    const v = st.cycle.val;
    closeOverlays();
    await loadAll();
    render();
    toast(T.C08(v));
  },
  'reset-cycle': async () => {
    const p = st.plants.find((x) => x.id === st.cycle.plantId);
    await st.db.savePlant({ ...p, water: { ...p.water, override: null } });
    closeOverlays();
    await loadAll();
    render();
    toast(T.C08resetDone);
  },
  'sheet-edit': (id) => sheetEdit(id),
  'save-edit': async () => {
    const p = st.plants.find((x) => x.id === st.sheet.plantId);
    const nickname = $('#edNick').value.trim();
    const acquiredAt = $('#edAcq').value;
    if (!nickname || nickname.length > 30) { $('#edWarn').textContent = '애칭은 1~30자로 적어 주세요.'; $('#edWarn').classList.add('on'); return; }
    if (!isYmd(acquiredAt) || acquiredAt > today()) { $('#edWarn').textContent = T.W11; $('#edWarn').classList.add('on'); return; }
    await st.db.savePlant({ ...p, nickname, location: $('#edLoc').value.trim().slice(0, 30), acquiredAt, memo: $('#edMemo').value.slice(0, 500) });
    closeOverlays();
    await loadAll();
    render();
    toast('바꿨어요');
  },
  'change-photo': () => openPicker('replace-photo'),
  'delete-plant': () => {
    const id = st.sheet.plantId;
    confirmDialog('이 식물과 기록을 모두 지울까요?', '지우면 되돌릴 수 없어요. 먼저 백업 파일을 만들어 두면 안전해요.', '지우기', '취소', async () => {
      const p = st.plants.find((x) => x.id === id);
      const recs = st.records[id] || [];
      await st.db.tx(['plants', 'records', 'photos', 'settings'], (s) => {
        s.plants.delete(id);
        for (const r of recs) s.records.delete(r.id);
        if (p.photoId) s.photos.delete(p.photoId);
        s.settings.put({ key: 'lastChangeAt', value: new Date().toISOString() });
      });
      closeOverlays();
      await loadAll();
      go('#/plants', { replace: true });
      toast('식물을 지웠어요');
    }, { danger: true });
  },
  'close-overlay': () => closeOverlays(),
  'dialog-yes': async () => { const fn = st.dialog?.onYes; closeOverlays(); if (fn) await fn(); },
  'confirm-low': async () => { const fn = st.dialog?.onYes; closeOverlays(); if (fn) await fn(); },
  'rescue-export': async () => { st.db ||= await openDb(); await doExport(); },
  'rescue-reload': () => location.reload(),
  'toggle-photos': async () => { await setSetting('backupPhotos', st.settings.backupPhotos === false); render(); },
  'toggle-demo': async () => {
    const q = new URLSearchParams(location.search);
    if (q.has('mock')) { q.delete('mock'); history.replaceState(null, '', `${location.pathname}${q.toString() ? `?${q}` : ''}${location.hash}`); }
    await setSetting('demoMode', mockMode() !== 'demo');
    render();
  },
  export: () => doExport(),
  import: () => { const i = $('#importInput'); i.value = ''; i.click(); },
  'import-merge': () => finishImport(st.dialog.parsed, 'merge'),
  'import-replace': () => {
    const parsed = st.dialog.parsed;
    confirmDialog(T.B07, '', T.B07yes, T.B07no, () => finishImport(parsed, 'replace'), { danger: true });
  },
  'cal-repeat': async (k) => { await setSetting('calendarRepeat', k); render(); },
  ics: () => doIcs(),
};
function regCandidate(i, specOf) {
  const c = st.find.outcome?.cards?.[i];
  if (!c) return;
  const doIt = () => register(specOf(c), { withPhoto: true });
  if (c.level === 'low') confirmDialog(T.P04t, T.P04s, T.P04yes, T.P04no, doIt);
  else doIt();
}

// ---------------------------------------------------------------- 시작
const SHELL = html`
  <main id="view" class="view" tabindex="-1"></main>
  <div class="dock" id="dock"></div>
  <div class="cta-dock" id="ctaDock"></div>
  <span class="demo-flag" id="demoFlag" hidden>${T.N03flag}</span>
  <nav class="tabbar" aria-label="하단 탭">
    <button class="tab" data-act="tab" data-arg="today" data-tab="today"><span class="tab-ic">${icon('i-today')}</span>${T.G01[0]}<span class="badge" id="badge" hidden>0</span></button>
    <button class="tab" data-act="tab" data-arg="plants" data-tab="plants"><span class="tab-ic">${icon('i-plants')}</span>${T.G01[1]}</button>
    <button class="tab" data-act="tab" data-arg="find" data-tab="find"><span class="tab-ic">${icon('i-find')}</span>${T.G01[2]}</button>
    <button class="tab" data-act="tab" data-arg="catalog" data-tab="catalog"><span class="tab-ic">${icon('i-book')}</span>${T.G01[3]}</button>
  </nav>
  <div class="toast" id="toast" role="status" aria-live="polite"><p id="toastMsg"></p><button data-act="undo" id="toastBtn">되돌리기</button></div>
  <div class="scrim" id="scrim" data-act="close-overlay"></div>
  <div class="sheet" id="sheet" role="dialog" aria-modal="true"></div>
  <div class="dialog" id="dialog" role="alertdialog" aria-modal="true"></div>
  <input type="file" id="picker" accept="image/*" multiple hidden>
  <input type="file" id="importInput" accept=".json,application/json" hidden>`;

export async function start({ preview = false } = {}) {
  st.preview = preview;
  document.body.insertAdjacentHTML('afterbegin', SPRITE);
  $('#app').innerHTML = String(SHELL);

  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const fn = A[el.dataset.act];
    if (!fn) return;
    if (el.tagName === 'A') ev.preventDefault();
    Promise.resolve(fn(el.dataset.arg, el, ev)).catch((e) => { console.error(e); toast('잠시 후 다시 시도해 주세요'); });
  });
  picker().addEventListener('change', (e) => onPicked([...e.target.files]));
  $('#importInput').addEventListener('change', (e) => onImportFile(e.target.files[0]));
  document.addEventListener('input', (e) => {
    if (e.target.id === 'catSearch') { st.catQ = e.target.value.slice(0, 60); $('#catList').innerHTML = String(catalogItems()); }
  });
  document.addEventListener('change', async (e) => {
    if (e.target.id === 'calTime' && /^\d{2}:\d{2}$/.test(e.target.value)) { await setSetting('calendarTime', e.target.value); render(); }
    if (e.target.id === 'recDate') $('#recWarn')?.classList.toggle('on', e.target.value > today());
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeOverlays(); });
  // 후보 카드 길게 누르기 → 일치 정도(%)
  let pressTimer = null;
  document.addEventListener('pointerdown', (e) => {
    const card = e.target.closest('.cand');
    if (!card || e.target.closest('button')) return;
    pressTimer = setTimeout(() => card.classList.toggle('show-pct'), 500);
  });
  for (const t of ['pointerup', 'pointercancel', 'pointerleave', 'scroll']) document.addEventListener(t, () => clearTimeout(pressTimer), true);
  document.addEventListener('contextmenu', (e) => { const card = e.target.closest('.cand'); if (card) { e.preventDefault(); card.classList.add('show-pct'); } });

  addEventListener('hashchange', () => { closeOverlays(); render(); scrollTo(0, 0); });
  addEventListener('resize', syncDockPadding);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
  // 저장소 열기·읽기가 실패해도 복구 화면(백업·설정)으로(보안 S2)
  try {
    st.db = await openDb();
    await loadAll();
  } catch (e) {
    showRecovery(e);
    return;
  }
  render();
}
