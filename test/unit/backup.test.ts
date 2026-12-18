// 연습 기록 파일 내보내기·불러오기(추천안 1차)
import { describe, it, expect } from 'vitest';
import { createMemoryStore } from '../../src/store/memory-store.ts';
import { BACKUP_FORMAT, backupFileName, makeBackup, parseBackup, restoreBackup } from '../../src/store/backup.ts';
import type { PracticeSession, Song } from '../../src/store/types.ts';

const song = (id: string): Song => ({
  id, title: '가져온 곡', origin: { kind: 'import', site: 'paste', importedAt: 1 }, chordpro: '[C]가나',
  meta: { timeSig: '4/4', bpm: 90, strumPatternId: 'd4' }, view: { transpose: 0, easy: false }, updatedAt: 1,
});
const sess = (id: string, songId = 'original-hello-ukulele'): PracticeSession => ({
  id, songId, startedAt: 1000, bpm: 80, calibrationId: 'default', tuning: 'standard', events: [],
  summary: { chordMatchRate: 0.8, timingOkRate: 0.7, mutedByString: [0, 0, 0, 0] },
});

describe('기록 파일', () => {
  it('내보내기 → 새 기기에 불러오기: 곡·기록·설정이 옮겨짐, 보정·통계 동의는 안 옮김', async () => {
    const a = createMemoryStore();
    await a.putSong(song('imp-1'));
    await a.putSession(sess('s1'));
    await a.putSession(sess('s2', 'imp-1'));
    await a.setSetting('app', { tuning: 'lowG', a4: 440, hand: 'left' });
    await a.setSetting('knownChords', ['C', 'G7']);
    await a.setSetting('view:original-hello-ukulele', { transpose: 2, easy: false });
    await a.setSetting('analytics', { v: 1, choice: 'on' });
    await a.putCalibration({ id: 'c1' } as never);
    const b = await makeBackup(a, ['view:original-hello-ukulele'], 5);
    expect(b.format).toBe(BACKUP_FORMAT);
    expect(Object.keys(b.settings).sort()).toEqual(['app', 'knownChords', 'view:original-hello-ukulele']);
    const text = JSON.stringify(b);
    expect(text).not.toContain('analytics');

    const fresh = createMemoryStore();
    await fresh.setSetting('knownChords', ['Am']);
    await fresh.putSession(sess('s0'));
    const p = parseBackup(text);
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    const r = await restoreBackup(fresh, p.backup);
    expect(r).toEqual({ songs: 1, sessions: 2, newSessions: 2 });
    expect((await fresh.listSessions()).map((s) => s.id).sort()).toEqual(['s0', 's1', 's2']); // 기존 기록 유지
    expect(await fresh.getSetting('knownChords')).toEqual(['Am', 'C', 'G7']);
    expect(await fresh.getSetting('app')).toEqual({ tuning: 'lowG', a4: 440, hand: 'left' });
    expect(await fresh.listCalibrations()).toEqual([]);
    // 같은 파일을 두 번 불러와도 늘어나지 않음
    const r2 = await restoreBackup(fresh, p.backup);
    expect(r2.newSessions).toBe(0);
    expect(await fresh.listSessions()).toHaveLength(3);
  });
  it('잘못된 파일: JSON 아님·다른 파일·새 버전·너무 큼', () => {
    expect(parseBackup('hello')).toEqual({ ok: false, reason: 'not-json' });
    expect(parseBackup('{"a":1}')).toEqual({ ok: false, reason: 'not-backup' });
    expect(parseBackup(JSON.stringify({ format: BACKUP_FORMAT, v: 2 }))).toEqual({ ok: false, reason: 'newer' });
    expect(parseBackup('x'.repeat(21 * 1024 * 1024))).toEqual({ ok: false, reason: 'too-big' });
  });
  it('모양이 틀린 곡·기록, 모르는 설정 키, 기본곡은 건너뜀', () => {
    const p = parseBackup(JSON.stringify({
      format: BACKUP_FORMAT, v: 1, exportedAt: 1,
      songs: [song('ok'), { id: 'bad' }, { ...song('b'), origin: { kind: 'builtin' } }],
      sessions: [sess('s'), { id: 'x' }],
      settings: { app: {}, analytics: { choice: 'on' }, onboarding: {}, 'view:x': {} },
    }));
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.backup.songs.map((s) => s.id)).toEqual(['ok']);
    expect(p.backup.sessions.map((s) => s.id)).toEqual(['s']);
    expect(Object.keys(p.backup.settings).sort()).toEqual(['app', 'view:x']);
    expect(p.skipped).toBe(2);
  });
  it('파일 이름', () => {
    expect(backupFileName(new Date(2026, 11, 18))).toBe('wassup-ukulele-기록-2026-12-18.json');
  });
});
