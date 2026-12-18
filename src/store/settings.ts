/** 앱 설정(튜닝·기준음·손잡이·개인 가져오기) 읽기/쓰기, 1단계 localStorage 임시 저장값 옮기기 */
import type { AppSettings, SheetSize, Store, ThemeScheme, ThemeStyle } from './types.ts';

export const SETTINGS_KEY = 'app';
/** 개발팀 A가 쓰던 임시 저장 키(src/ui/settings.ts) */
export const LEGACY_TUNER_KEY = 'uke.tuner.settings.v1';
export const A4_MIN = 430;
export const A4_MAX = 450;
export const DEFAULT_SETTINGS: AppSettings = { tuning: 'standard', a4: 440, hand: 'right' };

export const DEFAULT_STYLE: ThemeStyle = 'C';
export const DEFAULT_SCHEME: ThemeScheme = 'system';
export const isThemeStyle = (v: unknown): v is ThemeStyle => v === 'A' || v === 'B' || v === 'C';
export const isThemeScheme = (v: unknown): v is ThemeScheme => v === 'system' || v === 'light' || v === 'dark';
/** 7차: 화면 스타일(필드 없음·손상값 = 기본 C) */
export function styleOf(s: Pick<AppSettings, 'style'> | undefined | null): ThemeStyle {
  const v = s?.style;
  return isThemeStyle(v) ? v : DEFAULT_STYLE;
}
/** 7차: 밝기(필드 없음·손상값 = 시스템 따름) */
export function schemeOf(s: Pick<AppSettings, 'scheme'> | undefined | null): ThemeScheme {
  const v = s?.scheme;
  return isThemeScheme(v) ? v : DEFAULT_SCHEME;
}

/** 무료판 D5: 악보 글자 크기(필드 없음·손상값 = 보통) */
export const SHEET_SIZES: { value: SheetSize; label: string }[] = [
  { value: 'normal', label: '보통' }, { value: 'large', label: '크게' }, { value: 'xlarge', label: '아주 크게' },
];
export const isSheetSize = (v: unknown): v is SheetSize => v === 'normal' || v === 'large' || v === 'xlarge';
export function sheetSizeOf(s: Pick<AppSettings, 'sheetSize'> | undefined | null): SheetSize {
  const v = s?.sheetSize;
  return isSheetSize(v) ? v : 'normal';
}
/** 곡 화면 악보 영역에 거는 CSS 변수(보통은 tokens.css 기본값 그대로 → undefined). 가사 20px·코드 18px 기준 */
export function sheetSizeStyle(size: SheetSize): Record<string, string> | undefined {
  if (size === 'large') return { '--fs-lyric': '26px', '--fs-chord': '23px' };
  if (size === 'xlarge') return { '--fs-lyric': '32px', '--fs-chord': '28px' };
  return undefined;
}

/** 개인 가져오기가 켜져 있는가(true일 때만). 기본·기존 사용자·손상값은 꺼짐 */
export function personalImportOn(s: Pick<AppSettings, 'personalImport'> | undefined | null): boolean {
  return s?.personalImport === true;
}

/**
 * 저장값 → 설정. 개인 가져오기는 기본 false: 켠 경우에만 personalImport: true를 담고, 꺼짐이면 필드를 두지 않는다
 * (필드 없음 = false. 4차 이전 저장값과 같은 모양이라 기존 사용자도 그대로 꺼짐).
 */
export function normalizeSettings(x: unknown): AppSettings {
  const o = (typeof x === 'object' && x !== null ? x : {}) as Record<string, unknown>;
  const a4 = typeof o.a4 === 'number' && Number.isFinite(o.a4) && o.a4 >= A4_MIN && o.a4 <= A4_MAX ? Math.round(o.a4) : DEFAULT_SETTINGS.a4;
  const s: AppSettings = {
    tuning: o.tuning === 'lowG' || o.tuning === 'standard' ? o.tuning : DEFAULT_SETTINGS.tuning,
    a4,
    hand: o.hand === 'left' || o.hand === 'right' ? o.hand : DEFAULT_SETTINGS.hand,
  };
  if (o.personalImport === true) s.personalImport = true;
  // 7차: 고른 적이 있을 때만 담는다(필드 없음 = 기본값, 6차 이전 저장값과 같은 모양)
  if (isThemeStyle(o.style)) s.style = o.style;
  if (isThemeScheme(o.scheme)) s.scheme = o.scheme;
  if (isSheetSize(o.sheetSize)) s.sheetSize = o.sheetSize;
  return s;
}

export async function loadAppSettings(store: Store): Promise<AppSettings> {
  return normalizeSettings(await store.getSetting(SETTINGS_KEY));
}

export async function saveAppSettings(store: Store, s: AppSettings): Promise<void> {
  await store.setSetting(SETTINGS_KEY, normalizeSettings(s));
}

interface KV { getItem(k: string): string | null; removeItem(k: string): void }

/** localStorage의 튜너 설정을 저장소로 옮기고 키를 지운다. 이미 저장소에 설정이 있으면 그것을 유지. 옮겼으면 true */
export async function migrateLegacySettings(store: Store, ls: KV | undefined): Promise<boolean> {
  if (!ls) return false;
  let raw: string | null = null;
  try { raw = ls.getItem(LEGACY_TUNER_KEY); } catch { return false; }
  if (raw === null) return false;
  const existing = await store.getSetting(SETTINGS_KEY);
  let moved = false;
  if (existing === undefined) {
    let v: unknown = null;
    try { v = JSON.parse(raw); } catch { /* 손상값은 버림 */ }
    // 1단계 임시 저장값에는 개인 가져오기가 없었다: 옮길 때는 늘 꺼짐
    const { personalImport: _drop, ...rest } = normalizeSettings(v);
    await saveAppSettings(store, { ...rest, hand: 'right' });
    moved = true;
  }
  try { ls.removeItem(LEGACY_TUNER_KEY); } catch { /* ignore */ }
  return moved;
}
