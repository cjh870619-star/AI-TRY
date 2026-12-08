// 5차 U4(개발팀 K): 개인 가져오기 설정 — 기본 꺼짐, 기존 사용자 설정도 꺼짐, 켠 값만 유지.
import { describe, it, expect } from 'vitest';
import {
  DEFAULT_SETTINGS, LEGACY_TUNER_KEY, loadAppSettings, migrateLegacySettings, normalizeSettings, personalImportOn, saveAppSettings, SETTINGS_KEY,
} from '../../src/store/settings.ts';
import { createMemoryStore } from '../../src/store/memory-store.ts';

describe('개인 가져오기 설정(personalImport)', () => {
  it('기본값은 꺼짐', () => {
    expect(personalImportOn(DEFAULT_SETTINGS)).toBe(false);
    expect(personalImportOn(normalizeSettings(undefined))).toBe(false);
    expect(personalImportOn(normalizeSettings({}))).toBe(false);
  });
  it('기존 사용자(필드가 없던 4차 이전 설정)도 꺼짐, 다른 값은 그대로', () => {
    const s = normalizeSettings({ tuning: 'lowG', a4: 442, hand: 'left' });
    expect(personalImportOn(s)).toBe(false);
    expect(s).toMatchObject({ tuning: 'lowG', a4: 442, hand: 'left' });
  });
  it('true만 켬으로 인정(문자열·숫자·객체는 꺼짐)', () => {
    expect(personalImportOn(normalizeSettings({ personalImport: true }))).toBe(true);
    for (const v of ['true', 1, {}, null, false]) expect(personalImportOn(normalizeSettings({ personalImport: v }))).toBe(false);
  });
  it('저장 → 다시 읽기: 켬 유지, 끄면 꺼짐', async () => {
    const store = createMemoryStore();
    expect(personalImportOn(await loadAppSettings(store))).toBe(false);
    await saveAppSettings(store, { ...DEFAULT_SETTINGS, personalImport: true });
    expect(personalImportOn(await loadAppSettings(store))).toBe(true);
    await saveAppSettings(store, { ...(await loadAppSettings(store)), personalImport: false });
    expect(personalImportOn(await loadAppSettings(store))).toBe(false);
  });
  it('1단계 localStorage 설정 옮기기 후에도 꺼짐', async () => {
    const store = createMemoryStore();
    const kv = new Map([[LEGACY_TUNER_KEY, JSON.stringify({ tuning: 'lowG', a4: 441, personalImport: true })]]);
    const ls = { getItem: (k: string) => kv.get(k) ?? null, removeItem: (k: string) => void kv.delete(k) };
    expect(await migrateLegacySettings(store, ls)).toBe(true);
    // 예전 키에는 개인 가져오기가 없었다: 옛 값에 무엇이 있든 옮길 때는 꺼짐
    expect(personalImportOn(await loadAppSettings(store))).toBe(false);
    expect(await store.getSetting(SETTINGS_KEY)).toMatchObject({ tuning: 'lowG', a4: 441 });
  });
});
