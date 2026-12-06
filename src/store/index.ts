/** 저장소 열기: IndexedDB → 실패하면 메모리(경고 표시용 kind='memory'). 첫 실행 때 영구 저장 요청 */
import { openIdbStore } from './idb-store.ts';
import { createMemoryStore } from './memory-store.ts';
import { migrateLegacySettings } from './settings.ts';
import type { Store } from './types.ts';

export * from './types.ts';
export * from './settings.ts';
export { createMemoryStore } from './memory-store.ts';
export { openIdbStore } from './idb-store.ts';

export async function openStore(): Promise<Store> {
  let store: Store;
  try {
    store = await openIdbStore();
  } catch {
    store = createMemoryStore();
  }
  try {
    await migrateLegacySettings(store, globalThis.localStorage);
  } catch { /* 설정 옮기기 실패는 기본값으로 진행 */ }
  return store;
}

export type PersistState = 'granted' | 'denied' | 'unsupported';

/** navigator.storage.persist()를 첫 실행 때 한 번 요청(화면 표시 없음). 결과는 settings 'persist'에 기록 */
export async function requestPersistOnce(store: Store, nav: Navigator | undefined = globalThis.navigator): Promise<PersistState> {
  const sm = nav?.storage;
  if (!sm || typeof sm.persist !== 'function') return 'unsupported';
  try {
    if (typeof sm.persisted === 'function' && (await sm.persisted())) {
      await store.setSetting('persist', 'granted');
      return 'granted';
    }
    const asked = await store.getSetting<PersistState>('persist');
    if (asked === 'denied') return 'denied';
    const ok = await sm.persist();
    const st: PersistState = ok ? 'granted' : 'denied';
    await store.setSetting('persist', st);
    return st;
  } catch {
    return 'unsupported';
  }
}
