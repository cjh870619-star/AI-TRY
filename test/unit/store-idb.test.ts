// 저장소(P2-4) 단위 시험: fake-indexeddb(Apache-2.0)로 IndexedDB를 흉내 낸다.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, it, expect, beforeEach } from 'vitest';
import { openIdbStore, DB_NAME, DB_VERSION, MIGRATIONS, openDatabase } from '../../src/store/idb-store.ts';
import { createMemoryStore } from '../../src/store/memory-store.ts';
import { migrateLegacySettings, LEGACY_TUNER_KEY, loadAppSettings, saveAppSettings, DEFAULT_SETTINGS, normalizeSettings } from '../../src/store/settings.ts';
import type { Song, Store, PracticeSession, Calibration } from '../../src/store/types.ts';

function song(id: string, over: Partial<Song> = {}): Song {
  return {
    id, title: `가짜 곡 ${id}`,
    origin: { kind: 'import', site: 'generic', url: `https://example.invalid/${id}`, importedAt: 1, license: 'private-use' },
    chordpro: '{title: 가짜}\n[C]가나다 [G7]라마바\n',
    meta: { key: 'C', timeSig: '4/4', bpm: 90, strumPatternId: 'basic44' },
    view: { transpose: 0, easy: false },
    updatedAt: 1,
    ...over,
  };
}

function memLocalStorage(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    has: (k: string) => m.has(k),
  };
}

const makers: [string, () => Promise<Store>][] = [
  ['indexeddb', () => openIdbStore({ factory: new IDBFactory() })],
  ['memory', async () => createMemoryStore()],
];

for (const [name, make] of makers) {
  describe(`Store CRUD (${name})`, () => {
    let store: Store;
    beforeEach(async () => { store = await make(); });

    it('songs: put/get/list/rename/delete', async () => {
      expect(await store.listSongs()).toEqual([]);
      await store.putSong(song('a'));
      await store.putSong(song('b', { updatedAt: 5 }));
      expect((await store.getSong('a'))?.title).toBe('가짜 곡 a');
      expect((await store.listSongs()).map((s) => s.id).sort()).toEqual(['a', 'b']);
      await store.putSong({ ...(await store.getSong('a'))!, title: '새 이름' });
      expect((await store.getSong('a'))?.title).toBe('새 이름');
      await store.deleteSong('a');
      expect(await store.getSong('a')).toBeUndefined();
      expect((await store.listSongs()).length).toBe(1);
    });

    it('songs: find by url', async () => {
      await store.putSong(song('a'));
      await store.putSong(song('b', { origin: { kind: 'import', url: 'https://example.invalid/a' } }));
      await store.putSong(song('c'));
      expect((await store.findSongsByUrl('https://example.invalid/a')).map((s) => s.id).sort()).toEqual(['a', 'b']);
      expect(await store.findSongsByUrl('')).toEqual([]);
    });

    it('sessions: CRUD, deleting a song deletes its sessions', async () => {
      const ses = (id: string, songId: string): PracticeSession => ({
        id, songId, startedAt: 1, bpm: 80, calibrationId: 'c1', tuning: 'standard', events: [],
        summary: { chordMatchRate: 0.9, timingOkRate: 0.8, mutedByString: [0, 0, 0, 0] },
      });
      await store.putSong(song('a'));
      await store.putSession(ses('s1', 'a'));
      await store.putSession(ses('s2', 'a'));
      await store.putSession(ses('s3', 'z'));
      expect((await store.listSessions('a')).length).toBe(2);
      expect((await store.listSessions()).length).toBe(3);
      await store.deleteSession('s2');
      expect((await store.listSessions('a')).map((s) => s.id)).toEqual(['s1']);
      await store.deleteSong('a');
      expect((await store.listSessions()).map((s) => s.id)).toEqual(['s3']);
    });

    it('calibrations: CRUD with typed arrays', async () => {
      const cal: Calibration = {
        id: 'c1', createdAt: 2, sampleRate: 48000, tuning: 'standard', a4: 440, noiseFloorDb: new Float32Array([-70, -65]), noiseFftSize: 8192, noiseRmsDb: -70,
        strings: [{ f0: 392, levelDb: -20, harmonicRatios: [1, 0.5] }], latencyMs: 118, latencyMethod: 'tap',
      };
      await store.putCalibration(cal);
      const got = (await store.listCalibrations())[0]!;
      expect(got.latencyMs).toBe(118);
      expect(Array.from(got.noiseFloorDb)).toEqual([-70, -65]);
      await store.deleteCalibration('c1');
      expect(await store.listCalibrations()).toEqual([]);
    });

    it('settings: get/set and clearAll', async () => {
      expect(await store.getSetting('app')).toBeUndefined();
      await store.setSetting('app', { tuning: 'lowG', a4: 442, hand: 'left' });
      expect(await store.getSetting('app')).toEqual({ tuning: 'lowG', a4: 442, hand: 'left' });
      await store.putSong(song('a'));
      await store.clearAll();
      expect(await store.listSongs()).toEqual([]);
      expect(await store.getSetting('app')).toBeUndefined();
    });
  });
}

describe('IndexedDB schema and migration', () => {
  it('v1 creates 4 object stores and indexes', async () => {
    const factory = new IDBFactory();
    const db = await openDatabase(factory, DB_NAME, DB_VERSION, MIGRATIONS);
    expect(db.version).toBe(1);
    expect(Array.from(db.objectStoreNames).sort()).toEqual(['calibrations', 'sessions', 'settings', 'songs']);
    const tx = db.transaction(['songs', 'sessions'], 'readonly');
    expect(Array.from(tx.objectStore('songs').indexNames).sort()).toEqual(['byUpdated', 'byUrl']);
    expect(Array.from(tx.objectStore('sessions').indexNames)).toEqual(['bySong']);
    db.close();
  });

  it('upgrading to a later version keeps v1 data (stepwise migrations)', async () => {
    const factory = new IDBFactory();
    const s1 = await openIdbStore({ factory });
    await s1.putSong(song('keep'));
    s1.close();
    const ran: number[] = [];
    const v2 = [
      ...MIGRATIONS,
      (db: IDBDatabase, tx: IDBTransaction) => {
        ran.push(2);
        tx.objectStore('songs').createIndex('byTitle', 'title');
        db.createObjectStore('extra', { keyPath: 'id' });
      },
    ];
    const db = await openDatabase(factory, DB_NAME, 2, v2);
    expect(ran).toEqual([2]);
    expect(Array.from(db.objectStoreNames)).toContain('extra');
    const got = await new Promise<Song>((res, rej) => {
      const r = db.transaction('songs').objectStore('songs').get('keep');
      r.onsuccess = () => res(r.result as Song);
      r.onerror = () => rej(r.error);
    });
    expect(got.title).toBe('가짜 곡 keep');
    db.close();
  });

  it('fresh open at v2 runs v1 then v2 migrations in order', async () => {
    const ran: number[] = [];
    const migs = [
      (db: IDBDatabase, tx: IDBTransaction) => { ran.push(1); MIGRATIONS[0]!(db, tx); },
      () => { ran.push(2); },
    ];
    const db = await openDatabase(new IDBFactory(), 'uke-test', 2, migs);
    expect(ran).toEqual([1, 2]);
    db.close();
  });
});

describe('settings: legacy localStorage migration and validation', () => {
  it('moves tuner settings from localStorage into the store once', async () => {
    const store = await openIdbStore({ factory: new IDBFactory() });
    const ls = memLocalStorage({ [LEGACY_TUNER_KEY]: JSON.stringify({ tuning: 'lowG', a4: 442 }) });
    expect(await migrateLegacySettings(store, ls)).toBe(true);
    expect(ls.has(LEGACY_TUNER_KEY)).toBe(false);
    expect(await loadAppSettings(store)).toEqual({ tuning: 'lowG', a4: 442, hand: 'right' });
    // second run: nothing to move
    expect(await migrateLegacySettings(store, ls)).toBe(false);
  });

  it('does not overwrite existing store settings with legacy values', async () => {
    const store = createMemoryStore();
    await saveAppSettings(store, { tuning: 'standard', a4: 441, hand: 'left' });
    const ls = memLocalStorage({ [LEGACY_TUNER_KEY]: JSON.stringify({ tuning: 'lowG', a4: 442 }) });
    await migrateLegacySettings(store, ls);
    expect(await loadAppSettings(store)).toEqual({ tuning: 'standard', a4: 441, hand: 'left' });
    expect(ls.has(LEGACY_TUNER_KEY)).toBe(false);
  });

  it('rejects bad values', () => {
    expect(normalizeSettings({ tuning: 'x', a4: 9999, hand: 'up' })).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings({ tuning: 'lowG', a4: 445, hand: 'left' })).toEqual({ tuning: 'lowG', a4: 445, hand: 'left' });
  });
});

import { requestPersistOnce } from '../../src/store/index.ts';
describe('navigator.storage.persist()', () => {
  it('asks once, records the answer, does not ask again after denial', async () => {
    const store = createMemoryStore();
    let calls = 0;
    const nav = { storage: { persisted: async () => false, persist: async () => { calls++; return false; } } } as unknown as Navigator;
    expect(await requestPersistOnce(store, nav)).toBe('denied');
    expect(await requestPersistOnce(store, nav)).toBe('denied');
    expect(calls).toBe(1);
    expect(await store.getSetting('persist')).toBe('denied');
    const nav2 = { storage: { persisted: async () => false, persist: async () => true } } as unknown as Navigator;
    expect(await requestPersistOnce(createMemoryStore(), nav2)).toBe('granted');
    expect(await requestPersistOnce(createMemoryStore(), {} as Navigator)).toBe('unsupported');
  });
});
