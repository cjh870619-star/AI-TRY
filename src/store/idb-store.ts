/** IndexedDB 구현(외부 래퍼 없이 직접). DB 'uke', 단계별 마이그레이션 */
import { toStoreError, type Calibration, type PracticeSession, type Song, type Store } from './types.ts';

export const DB_NAME = 'uke';
export const DB_VERSION = 1;

/** MIGRATIONS[i] = 버전 i+1로 올리는 단계. 앞 단계는 절대 고치지 말고 새 단계를 뒤에 추가한다 */
export type Migration = (db: IDBDatabase, tx: IDBTransaction) => void;
export const MIGRATIONS: Migration[] = [
  // v1
  (db) => {
    const songs = db.createObjectStore('songs', { keyPath: 'id' });
    songs.createIndex('byUrl', 'origin.url', { unique: false });
    songs.createIndex('byUpdated', 'updatedAt', { unique: false });
    const sessions = db.createObjectStore('sessions', { keyPath: 'id' });
    sessions.createIndex('bySong', 'songId', { unique: false });
    db.createObjectStore('calibrations', { keyPath: 'id' });
    db.createObjectStore('settings', { keyPath: 'key' });
  },
];

export function openDatabase(factory: IDBFactory, name: string, version: number, migrations: Migration[]): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let req: IDBOpenDBRequest;
    try {
      req = factory.open(name, version);
    } catch (e) {
      reject(toStoreError(e));
      return;
    }
    req.onupgradeneeded = (ev) => {
      const db = req.result;
      const tx = req.transaction!;
      for (let v = ev.oldVersion; v < version; v++) {
        const m = migrations[v];
        if (!m) throw new Error(`마이그레이션 없음: v${v + 1}`);
        m(db, tx);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      // 다른 탭이 새 버전을 열면 이 연결을 닫아 막지 않는다
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(toStoreError(req.error));
    req.onblocked = () => reject(toStoreError(new DOMException('다른 탭이 저장소를 쓰고 있습니다', 'InvalidStateError')));
  });
}

function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => {
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(toStoreError(req.error));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(toStoreError(tx.error));
    tx.onabort = () => rej(toStoreError(tx.error ?? new DOMException('aborted', 'AbortError')));
  });
}

export async function openIdbStore(opts: { factory?: IDBFactory; name?: string } = {}): Promise<Store> {
  const factory = opts.factory ?? globalThis.indexedDB;
  if (!factory) throw toStoreError(new DOMException('IndexedDB 없음', 'InvalidStateError'));
  const db = await openDatabase(factory, opts.name ?? DB_NAME, DB_VERSION, MIGRATIONS);

  const ro = (s: string) => db.transaction(s, 'readonly').objectStore(s);
  async function write(stores: string[], fn: (tx: IDBTransaction) => void): Promise<void> {
    let tx: IDBTransaction;
    try {
      tx = db.transaction(stores, 'readwrite');
    } catch (e) {
      throw toStoreError(e);
    }
    const p = txDone(tx);
    try {
      fn(tx);
    } catch (e) {
      tx.abort();
      throw toStoreError(e);
    }
    return p;
  }

  return {
    kind: 'indexeddb',
    listSongs: () => done(ro('songs').getAll() as IDBRequest<Song[]>),
    getSong: (id) => done(ro('songs').get(id) as IDBRequest<Song | undefined>),
    putSong: (song) => write(['songs'], (tx) => { tx.objectStore('songs').put(song); }),
    deleteSong: (id) =>
      write(['songs', 'sessions'], (tx) => {
        tx.objectStore('songs').delete(id);
        const idx = tx.objectStore('sessions').index('bySong');
        const r = idx.openKeyCursor(IDBKeyRange.only(id));
        r.onsuccess = () => {
          const c = r.result;
          if (!c) return;
          tx.objectStore('sessions').delete(c.primaryKey);
          c.continue();
        };
      }),
    findSongsByUrl: async (url) => {
      if (!url) return [];
      return done(ro('songs').index('byUrl').getAll(IDBKeyRange.only(url)) as IDBRequest<Song[]>);
    },
    listSessions: (songId) =>
      songId === undefined
        ? done(ro('sessions').getAll() as IDBRequest<PracticeSession[]>)
        : done(ro('sessions').index('bySong').getAll(IDBKeyRange.only(songId)) as IDBRequest<PracticeSession[]>),
    putSession: (s) => write(['sessions'], (tx) => { tx.objectStore('sessions').put(s); }),
    deleteSession: (id) => write(['sessions'], (tx) => { tx.objectStore('sessions').delete(id); }),
    listCalibrations: () => done(ro('calibrations').getAll() as IDBRequest<Calibration[]>),
    putCalibration: (c) => write(['calibrations'], (tx) => { tx.objectStore('calibrations').put(c); }),
    deleteCalibration: (id) => write(['calibrations'], (tx) => { tx.objectStore('calibrations').delete(id); }),
    getSetting: async <T,>(key: string) => {
      const r = (await done(ro('settings').get(key))) as { key: string; value: T } | undefined;
      return r?.value;
    },
    setSetting: (key, value) => write(['settings'], (tx) => { tx.objectStore('settings').put({ key, value }); }),
    clearAll: () =>
      write(['songs', 'sessions', 'calibrations', 'settings'], (tx) => {
        for (const s of ['songs', 'sessions', 'calibrations', 'settings']) tx.objectStore(s).clear();
      }),
    close: () => db.close(),
  };
}
