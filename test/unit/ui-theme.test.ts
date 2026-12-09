// 7차 D2-0(개발팀 N): 화면 스타일(A·B·C)·밝기(시스템·라이트·다크) 설정 — 기본값, 저장, 적용, 첫 화면 깜빡임 방지 스크립트.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { DEFAULT_SETTINGS, loadAppSettings, normalizeSettings, saveAppSettings, styleOf, schemeOf } from '../../src/store/settings.ts';
import { createMemoryStore } from '../../src/store/memory-store.ts';
import { applyTheme, THEME_MIRROR_KEY, readMirror } from '../../src/ui/theme.ts';

function fakeRoot() {
  const attrs = new Map<string, string>();
  return {
    attrs,
    setAttribute(k: string, v: string) { attrs.set(k, v); },
    getAttribute(k: string) { return attrs.get(k) ?? null; },
  };
}
function fakeKV(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}

describe('화면 스타일 설정 기본값·정규화', () => {
  it('기본은 C · 시스템 따름', () => {
    expect(styleOf(DEFAULT_SETTINGS)).toBe('C');
    expect(schemeOf(DEFAULT_SETTINGS)).toBe('system');
  });
  it('기존 사용자 저장값(스타일 필드 없음)은 기본값, 다른 값은 그대로', () => {
    const s = normalizeSettings({ tuning: 'lowG', a4: 442, hand: 'left' });
    expect(styleOf(s)).toBe('C');
    expect(schemeOf(s)).toBe('system');
    expect(s).toMatchObject({ tuning: 'lowG', a4: 442, hand: 'left' });
  });
  it('허용 값만 받아들이고 손상값은 기본값', () => {
    for (const v of ['A', 'B', 'C'] as const) expect(styleOf(normalizeSettings({ style: v }))).toBe(v);
    for (const v of ['system', 'light', 'dark'] as const) expect(schemeOf(normalizeSettings({ scheme: v }))).toBe(v);
    for (const v of ['a', 'D', 1, null, {}]) expect(styleOf(normalizeSettings({ style: v }))).toBe('C');
    for (const v of ['Dark', 'auto', 0, null]) expect(schemeOf(normalizeSettings({ scheme: v }))).toBe('system');
  });
  it('저장 → 다시 읽기: 고른 값 유지', async () => {
    const store = createMemoryStore();
    await saveAppSettings(store, { ...DEFAULT_SETTINGS, style: 'B', scheme: 'dark' });
    const back = await loadAppSettings(store);
    expect(styleOf(back)).toBe('B');
    expect(schemeOf(back)).toBe('dark');
  });
});

describe('적용(applyTheme)', () => {
  it('html에 data-style·data-scheme을 즉시 쓰고 저장값 사본을 남김', () => {
    const root = fakeRoot();
    const kv = fakeKV();
    applyTheme({ style: 'A', scheme: 'light' }, root, kv);
    expect(root.attrs.get('data-style')).toBe('A');
    expect(root.attrs.get('data-scheme')).toBe('light');
    expect(readMirror(kv)).toEqual({ style: 'A', scheme: 'light' });
    applyTheme({ style: 'C', scheme: 'system' }, root, kv);
    expect(root.attrs.get('data-style')).toBe('C');
    expect(root.attrs.get('data-scheme')).toBe('system');
    expect(JSON.parse(kv.m.get(THEME_MIRROR_KEY)!)).toEqual({ style: 'C', scheme: 'system' });
  });
  it('localStorage가 막혀도 속성은 적용', () => {
    const root = fakeRoot();
    const kv = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); }, removeItem() {} };
    applyTheme({ style: 'B', scheme: 'dark' }, root, kv);
    expect(root.attrs.get('data-style')).toBe('B');
  });
});

describe('첫 화면 깜빡임 방지 스크립트(public/theme-boot.js)', () => {
  const src = readFileSync(new URL('../../public/theme-boot.js', import.meta.url), 'utf8');
  const run = (stored: string | null, throws = false) => {
    const root = fakeRoot();
    const localStorage = { getItem: () => { if (throws) throw new Error('blocked'); return stored; } };
    runInNewContext(src, { document: { documentElement: root }, localStorage });
    return root.attrs;
  };
  it('저장값 사본을 그리기 전에 적용', () => {
    const a = run(JSON.stringify({ style: 'A', scheme: 'dark' }));
    expect(a.get('data-style')).toBe('A');
    expect(a.get('data-scheme')).toBe('dark');
  });
  it('저장값 없음·손상·막힘이면 기본 C · 시스템', () => {
    for (const a of [run(null), run('{bad'), run(JSON.stringify({ style: 'Z', scheme: 'neon' })), run(null, true)]) {
      expect(a.get('data-style')).toBe('C');
      expect(a.get('data-scheme')).toBe('system');
    }
  });
  it('인라인 스크립트가 아닌 별도 파일(CSP script-src self)로 index.html 머리에서 먼저 읽음', () => {
    const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    const head = html.slice(0, html.indexOf('</head>'));
    expect(head).toMatch(/<script src="\.\/theme-boot\.js"><\/script>/);
    expect(head).not.toMatch(/<script>[^<]/);
    expect(head.indexOf('theme-boot.js')).toBeLessThan(html.indexOf('src/main.tsx'));
  });
});

describe('설정 화면 「화면 스타일」 묶음(정적 렌더)', async () => {
  const { h } = await import('preact');
  const { renderToString } = await import('preact-render-to-string');
  const { JSDOM } = await import('jsdom');
  const { SettingsScreen, styleKeyTarget } = await import('../../src/ui/SettingsScreen.tsx');
  const render = (settings: Record<string, unknown>) => new JSDOM(`<body>${renderToString(h(SettingsScreen, {
    settings: { tuning: 'standard', a4: 440, hand: 'right', ...settings } as never, onSettings() {}, storeKind: 'indexeddb', persist: null,
    calibration: undefined, calibrationCount: 0, onClearAll: async () => {}, onCalibrate() {}, onClearCalibrations: async () => {}, onRecordMode() {}, onLicenses() {},
  }))}</body>`).window.document;
  it('미리보기 카드 3장(라디오), 기본 C 선택, 선택된 카드만 탭 이동 대상', () => {
    const d = render({});
    const group = d.querySelector('[data-testid="set-style"]')!;
    expect(group.getAttribute('role')).toBe('radiogroup');
    const cards = [...group.querySelectorAll('[role="radio"]')];
    expect(cards.map((c) => c.getAttribute('data-testid'))).toEqual(['set-style-A', 'set-style-B', 'set-style-C']);
    expect(cards.map((c) => c.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true']);
    expect(cards.map((c) => c.getAttribute('tabindex'))).toEqual(['-1', '-1', '0']);
    for (const c of cards) expect(c.querySelector('svg[aria-hidden="true"]')).not.toBeNull(); // 작은 견본(장식)
  });
  it('밝기: 시스템 따름·라이트·다크, 저장값 반영', () => {
    const d = render({ style: 'B', scheme: 'dark' });
    expect(d.querySelector('[data-testid="set-style-B"]')!.getAttribute('aria-checked')).toBe('true');
    const seg = d.querySelector('[data-testid="set-scheme"]')!;
    expect([...seg.querySelectorAll('[role="radio"]')].map((b) => b.textContent)).toEqual(['시스템 따름', '라이트', '다크']);
    expect(seg.querySelector('[aria-checked="true"]')!.textContent).toBe('다크');
  });
  it('화살표 키: 다음·이전으로 이동, 끝에서 돌아감, 다른 키는 무시', () => {
    expect(styleKeyTarget('A', 'ArrowRight')).toBe('B');
    expect(styleKeyTarget('A', 'ArrowDown')).toBe('B');
    expect(styleKeyTarget('C', 'ArrowRight')).toBe('A');
    expect(styleKeyTarget('A', 'ArrowLeft')).toBe('C');
    expect(styleKeyTarget('B', 'ArrowUp')).toBe('A');
    expect(styleKeyTarget('B', 'Enter')).toBeNull();
  });
});

// 7차 재작업(46, 검토 지적 7·8)
describe('상태 표시줄 색(theme-color)을 고른 스타일·밝기의 바탕색으로', async () => {
  const { THEME_BG, applyThemeColor } = await import('../../src/ui/theme.ts');
  const tokens = readFileSync(new URL('../../src/ui/tokens.css', import.meta.url), 'utf8');
  const fakeMetas = () => {
    const mk = (media: string) => { const a = new Map<string, string>([['name', 'theme-color'], ['media', media], ['content', '#000000']]); return { a, getAttribute: (k: string) => a.get(k) ?? null, setAttribute: (k: string, v: string) => void a.set(k, v) }; };
    const metas = [mk('(prefers-color-scheme: light)'), mk('(prefers-color-scheme: dark)')];
    return { metas, doc: { querySelectorAll: (s: string) => (s === 'meta[name="theme-color"]' ? metas : []) } };
  };
  it('표는 tokens.css의 --c-bg(라이트 블록 첫 값·강제 다크 블록 값)와 같음', () => {
    const sel = { A: ':root[data-style="A"]', B: ':root[data-style="B"]', C: ':root:not([data-style="A"]):not([data-style="B"])' } as const;
    for (const s of ['A', 'B', 'C'] as const) {
      const light = new RegExp(`${sel[s].replace(/[[\]().:"=]/g, '\\$&')} \\{[^}]*?--c-bg: (#[0-9A-F]{6})`).exec(tokens)![1];
      const dark = new RegExp(`${sel[s].replace(/[[\]().:"=]/g, '\\$&')}\\[data-scheme="dark"\\][^{]*\\{[^}]*?--c-bg: (#[0-9A-F]{6})`).exec(tokens)![1];
      expect(THEME_BG[s], s).toEqual({ light, dark });
    }
  });
  it('시스템 따름: 라이트·다크 meta 각각 그 스타일의 바탕, 강제 지정: 두 meta 모두 그 밝기 바탕', () => {
    for (const s of ['A', 'B', 'C'] as const) {
      const { metas, doc } = fakeMetas();
      applyThemeColor({ style: s, scheme: 'system' }, doc);
      expect(metas.map((m) => m.a.get('content'))).toEqual([THEME_BG[s].light, THEME_BG[s].dark]);
      applyThemeColor({ style: s, scheme: 'dark' }, doc);
      expect(metas.map((m) => m.a.get('content'))).toEqual([THEME_BG[s].dark, THEME_BG[s].dark]);
      applyThemeColor({ style: s, scheme: 'light' }, doc);
      expect(metas.map((m) => m.a.get('content'))).toEqual([THEME_BG[s].light, THEME_BG[s].light]);
    }
  });
  it('applyTheme(설정 변경)도 theme-color를 바꿈', () => {
    const { metas, doc } = fakeMetas();
    applyTheme({ style: 'B', scheme: 'dark' }, fakeRoot(), fakeKV(), doc);
    expect(metas.map((m) => m.a.get('content'))).toEqual([THEME_BG.B.dark, THEME_BG.B.dark]);
  });
  it('theme-boot.js도 첫 그리기 전에 같은 표로 theme-color를 바꿈(9조합)', () => {
    const src = readFileSync(new URL('../../public/theme-boot.js', import.meta.url), 'utf8');
    for (const s of ['A', 'B', 'C'] as const) for (const sc of ['system', 'light', 'dark'] as const) {
      const { metas, doc } = fakeMetas();
      runInNewContext(src, { document: { documentElement: fakeRoot(), querySelectorAll: doc.querySelectorAll }, localStorage: { getItem: () => JSON.stringify({ style: s, scheme: sc }) } });
      const exp = sc === 'system' ? [THEME_BG[s].light, THEME_BG[s].dark] : [THEME_BG[s][sc], THEME_BG[s][sc]];
      expect(metas.map((m) => m.a.get('content')), `${s}/${sc}`).toEqual(exp);
    }
  });
});

describe('저장소를 못 열 때 고른 스타일 사본을 지키기', async () => {
  const { keepBootTheme } = await import('../../src/ui/theme.ts');
  it('저장값에 스타일·밝기가 없으면 첫 화면 사본(boot) 값을 씀 → applyTheme가 사본을 C로 덮지 않음', () => {
    const s = keepBootTheme(DEFAULT_SETTINGS, { style: 'A', scheme: 'dark' });
    expect(styleOf(s)).toBe('A');
    expect(schemeOf(s)).toBe('dark');
    expect(s).toMatchObject({ tuning: DEFAULT_SETTINGS.tuning, a4: DEFAULT_SETTINGS.a4 });
  });
  it('저장값에 스타일·밝기가 있으면 저장값 우선', () => {
    const s = keepBootTheme({ ...DEFAULT_SETTINGS, style: 'B', scheme: 'light' }, { style: 'A', scheme: 'dark' });
    expect([styleOf(s), schemeOf(s)]).toEqual(['B', 'light']);
  });
});
