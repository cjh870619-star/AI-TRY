// E1 저장소 계층: IndexedDB 래퍼 (plants · records · photos · settings)
export const DB_NAME = 'plant-note';
export const DB_VERSION = 1;
export const STORES = ['plants', 'records', 'photos', 'settings'];

const reqP = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

export function openDb({ name = DB_NAME, idb = globalThis.indexedDB, now = () => new Date() } = {}) {
  return new Promise((resolve, reject) => {
    const open = idb.open(name, DB_VERSION);
    open.onupgradeneeded = () => {
      const d = open.result;
      if (!d.objectStoreNames.contains('plants')) d.createObjectStore('plants', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('records')) d.createObjectStore('records', { keyPath: 'id' }).createIndex('plantId', 'plantId');
      if (!d.objectStoreNames.contains('photos')) d.createObjectStore('photos', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('settings')) d.createObjectStore('settings', { keyPath: 'key' });
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(wrap(open.result, now));
  });
}

function wrap(d, now) {
  const iso = () => now().toISOString();

  /**
   * 한 트랜잭션. fn(stores)는 동기적으로 요청만 넣는다(await 금지: IndexedDB 트랜잭션 자동 커밋 규칙).
   * fn이 throw 하거나 요청 하나라도 실패하면 전부 취소(롤백).
   */
  function tx(names, fn, mode = 'readwrite') {
    return new Promise((resolve, reject) => {
      const t = d.transaction(names, mode);
      const stores = {};
      const results = [];
      for (const n of names) {
        const s = t.objectStore(n);
        stores[n] = {
          put: (v) => { const r = s.put(v); results.push(r); return r; },
          add: (v) => { const r = s.add(v); results.push(r); return r; },
          delete: (k) => s.delete(k),
          clear: () => s.clear(),
          raw: s,
        };
      }
      let out;
      let failed = null;
      t.oncomplete = () => resolve(out);
      t.onabort = () => reject(failed || t.error || new Error('transaction aborted'));
      t.onerror = (e) => { failed = failed || e.target.error; };
      try {
        out = fn(stores);
      } catch (e) {
        failed = e;
        try { t.abort(); } catch { /* 이미 끝남 */ }
      }
    });
  }

  const one = (store, mode, op) => new Promise((resolve, reject) => {
    const t = d.transaction([store], mode);
    let result;
    const r = op(t.objectStore(store));
    if (r) r.onsuccess = () => { result = r.result; };
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });

  const api = {
    raw: d,
    tx,
    get: (store, key) => one(store, 'readonly', (s) => s.get(key)),
    getAll: (store) => one(store, 'readonly', (s) => s.getAll()),
    put: (store, value) => one(store, 'readwrite', (s) => s.put(value)),
    delete: (store, key) => one(store, 'readwrite', (s) => s.delete(key)),
    recordsFor: (plantId) => one('records', 'readonly', (s) => s.index('plantId').getAll(plantId)),
    async getSetting(key, fallback = undefined) {
      const r = await api.get('settings', key);
      return r === undefined ? fallback : r.value;
    },
    setSetting: (key, value) => api.put('settings', { key, value }),
    /** 식물 저장: createdAt 처음 한 번, updatedAt 매번 + 변경 시각 기록 */
    savePlant(plant) {
      const t = iso();
      const p = { ...plant, createdAt: plant.createdAt || t, updatedAt: t };
      return tx(['plants', 'settings'], (s) => {
        s.plants.put(p);
        s.settings.put({ key: 'lastChangeAt', value: t });
        return p;
      });
    },
    /** 기록 추가(식물 상태를 함께 바꿀 때는 plant도 같은 트랜잭션에) */
    addRecord(record, plant = null) {
      const t = iso();
      const r = { note: '', ...record, createdAt: record.createdAt || t };
      return tx(plant ? ['records', 'plants', 'settings'] : ['records', 'settings'], (s) => {
        s.records.put(r);
        if (plant) s.plants.put({ ...plant, updatedAt: t });
        s.settings.put({ key: 'lastChangeAt', value: t });
        return r;
      });
    },
    deleteRecord(id, plant = null) {
      const t = iso();
      return tx(plant ? ['records', 'plants', 'settings'] : ['records', 'settings'], (s) => {
        s.records.delete(id);
        if (plant) s.plants.put({ ...plant, updatedAt: t });
        s.settings.put({ key: 'lastChangeAt', value: t });
      });
    },
    clearAll: () => tx(STORES, (s) => { for (const n of STORES) s[n].clear(); }),
  };
  return api;
}

/** 저장 공간 유지 요청(첫 식물 등록 시). 실패해도 무시. */
export async function requestPersist() {
  try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
}
export async function storageEstimate() {
  try { return (await navigator.storage?.estimate?.()) ?? null; } catch { return null; }
}
