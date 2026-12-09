/**
 * 7차 D2-0: 화면 스타일·밝기 적용.
 * - <html data-style="A|B|C" data-scheme="system|light|dark">를 쓰면 tokens.css가 색·글꼴·모양 토큰을 바꾼다(새로 고침 없음).
 * - 설정의 원본은 저장소(IndexedDB 'app')이고, 첫 화면 깜빡임을 막으려고 localStorage에 사본(THEME_MIRROR_KEY)을 남긴다.
 *   public/theme-boot.js가 앱 번들보다 먼저 이 사본을 읽어 속성을 적용한다(CSP script-src 'self' — 인라인 스크립트 없음).
 * - 화면 코드에서 스타일별로 마크업이 달라야 하면 useStyle()을 쓴다(색·모양 차이는 CSS [data-style] 선택자로 충분).
 */
import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import { DEFAULT_SCHEME, DEFAULT_STYLE, isThemeScheme, isThemeStyle } from '../store/settings.ts';
import type { AppSettings, ThemeScheme, ThemeStyle } from '../store/types.ts';

export type { ThemeScheme, ThemeStyle };
export interface Theme { style: ThemeStyle; scheme: ThemeScheme }

/** theme-boot.js와 같은 키(바꾸면 두 곳 모두) */
export const THEME_MIRROR_KEY = 'uke.theme.v1';

interface Root { setAttribute(k: string, v: string): void }
interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void }
interface MetaEl { getAttribute(k: string): string | null; setAttribute(k: string, v: string): void }
interface MetaDoc { querySelectorAll(sel: string): Iterable<MetaEl> | ArrayLike<MetaEl> }

/**
 * 7차 재작업: 스타일별 화면 바탕(--c-bg) — 상태 표시줄 색(meta theme-color)에 씀.
 * tokens.css(42_tools/tokens_v7.mjs)와 같은 값(단위 시험이 대조), public/theme-boot.js에도 같은 표가 있음(바꾸면 세 곳 모두).
 */
export const THEME_BG: Record<ThemeStyle, { light: string; dark: string }> = {
  A: { light: '#FFFFFF', dark: '#131316' },
  B: { light: '#EFE8DA', dark: '#1B140F' },
  C: { light: '#F2F2F8', dark: '#0C0D1C' },
};

/** meta theme-color 두 개(라이트·다크 media)를 고른 스타일·밝기의 바탕으로. 시스템 따름이면 각 media에 맞는 값, 강제 지정이면 둘 다 그 밝기 */
export function applyThemeColor(t: Theme, doc: MetaDoc | undefined = globalThis.document): void {
  if (!doc || typeof doc.querySelectorAll !== 'function') return;
  const bg = THEME_BG[t.style] ?? THEME_BG.C;
  for (const m of Array.from(doc.querySelectorAll('meta[name="theme-color"]'))) {
    const dark = t.scheme === 'dark' || (t.scheme === 'system' && /dark/.test(m.getAttribute('media') ?? ''));
    m.setAttribute('content', dark ? bg.dark : bg.light);
  }
}

/** html 속성을 바꾸고 사본을 저장한다. localStorage가 막혀 있어도 속성 적용은 계속 */
export function applyTheme(t: Theme, root: Root | undefined = globalThis.document?.documentElement, kv: KV | undefined = safeLocalStorage(), doc: MetaDoc | undefined = globalThis.document): void {
  root?.setAttribute('data-style', t.style);
  root?.setAttribute('data-scheme', t.scheme);
  applyThemeColor(t, doc);
  try { kv?.setItem(THEME_MIRROR_KEY, JSON.stringify({ style: t.style, scheme: t.scheme })); } catch { /* 저장 불가: 다음 실행에 깜빡일 수 있을 뿐 */ }
}

/**
 * 7차 재작업: 저장소를 못 열었거나(메모리 저장소로 시작) 설정을 읽지 못했을 때, 저장값에 스타일·밝기가 없으면
 * 첫 화면 사본(theme-boot.js가 적용한 값)을 그대로 쓴다 — 기본값 C로 applyTheme가 사본을 덮어 고른 스타일을 잃지 않게.
 */
export function keepBootTheme(s: AppSettings, boot: Theme): AppSettings {
  return { ...s, style: s.style ?? boot.style, scheme: s.scheme ?? boot.scheme };
}

/** 사본 읽기(손상·없음 = 기본값) */
export function readMirror(kv: Pick<KV, 'getItem'> | undefined = safeLocalStorage()): Theme {
  let o: Record<string, unknown> = {};
  try { const raw = kv?.getItem(THEME_MIRROR_KEY); if (raw) o = JSON.parse(raw) ?? {}; } catch { /* 기본값 */ }
  return { style: isThemeStyle(o.style) ? o.style : DEFAULT_STYLE, scheme: isThemeScheme(o.scheme) ? o.scheme : DEFAULT_SCHEME };
}

function safeLocalStorage(): KV | undefined {
  try { return globalThis.localStorage; } catch { return undefined; }
}

/** 지금 화면 스타일(App이 설정값으로 공급). 마크업 변형이 꼭 필요할 때만 쓴다 */
export const StyleContext = createContext<ThemeStyle>(DEFAULT_STYLE);
export function useStyle(): ThemeStyle {
  return useContext(StyleContext);
}
