/** 메모리 구현: IndexedDB를 못 여는 환경(개인 정보 보호 모드 등)의 대체, 시험용 */
import type { Calibration, PracticeSession, Song, Store } from './types.ts';

const clone = <T,>(v: T): T => structuredClone(v);

export function createMemoryStore(): Store {
  const songs = new Map<string, Song>();
  const sessions = new Map<string, PracticeSession>();
  const cals = new Map<string, Calibration>();
  const settings = new Map<string, unknown>();
  return {
    kind: 'memory',
    listSongs: async () => [...songs.values()].map(clone),
    getSong: async (id) => (songs.has(id) ? clone(songs.get(id)!) : undefined),
    putSong: async (s) => void songs.set(s.id, clone(s)),
    deleteSong: async (id) => {
      songs.delete(id);
      for (const [k, v] of sessions) if (v.songId === id) sessions.delete(k);
    },
    findSongsByUrl: async (url) => (url ? [...songs.values()].filter((s) => s.origin.url === url).map(clone) : []),
    listSessions: async (songId) => [...sessions.values()].filter((s) => songId === undefined || s.songId === songId).map(clone),
    putSession: async (s) => void sessions.set(s.id, clone(s)),
    deleteSession: async (id) => void sessions.delete(id),
    listCalibrations: async () => [...cals.values()].map(clone),
    putCalibration: async (c) => void cals.set(c.id, clone(c)),
    deleteCalibration: async (id) => void cals.delete(id),
    getSetting: async <T,>(key: string) => (settings.has(key) ? (clone(settings.get(key)) as T) : undefined),
    setSetting: async (key, value) => void settings.set(key, clone(value)),
    clearAll: async () => { songs.clear(); sessions.clear(); cals.clear(); settings.clear(); },
    close: () => undefined,
  };
}
