// 리텐션 1차 ⑤: 반주 따라 치기 기록이 기록 화면·비교·주 연속·기록 파일에서 바르게 쓰이는지
import { describe, it, expect } from 'vitest';
import { fixedOffsetClock, isReturnAfter7d, recentItems, totalDays, weekStreak } from '../../src/ui/history-model.ts';
import { previousOf, songRecordOf, finishedSongs } from '../../src/practice/song-history.ts';
import { parseBackup } from '../../src/store/backup.ts';
import type { PracticeSession } from '../../src/store/types.ts';

const ck = fixedOffsetClock(540);
const KST = (s: string) => Date.parse(`${s}+09:00`);
const play: PracticeSession = {
  id: 'play-1', songId: 'a', kind: 'play', startedAt: KST('2026-12-18T09:00:00'), durationSec: 250, bpm: 90, calibrationId: 'none', tuning: 'standard',
  events: [], summary: { chordMatchRate: 0, timingOkRate: 0, mutedByString: [0, 0, 0, 0] },
};
const song: PracticeSession = { ...play, id: 's-1', kind: 'song', startedAt: KST('2026-12-10T09:00:00'), summary: { chordMatchRate: 0.8, timingOkRate: 0.7, mutedByString: [0, 0, 0, 0] }, completed: true };

describe('반주 따라 치기 기록', () => {
  it('기록 목록: 따라 치기 시간, 코드·박자는 없음', () => {
    const [it0] = recentItems([play], [{ id: 'a', title: '아리랑' }], ck);
    expect(it0).toMatchObject({ title: '아리랑', playSec: 250, chordPct: null, timingPct: null, songId: 'a' });
  });
  it('주 연속·함께한 날에는 들어감', () => {
    const now = KST('2026-12-19T10:00:00');
    expect(weekStreak([play, song], now, ck)).toBe(2);
    expect(totalDays([play], now, ck).days).toBe(1);
  });
  it('지난번 비교·몇 번째·끝까지 쳐 본 곡에서는 빠짐', () => {
    const at = KST('2026-12-19T10:00:00');
    expect(previousOf([play, song], 'a', at)?.id).toBe('s-1');
    expect(songRecordOf([play, song], 'a', at).nth).toBe(2);
    expect(finishedSongs([{ ...play, completed: true, summary: { ...play.summary, chordMatchRate: 1 } }])).toEqual([]);
  });
  it('7일 이상 쉬었다 돌아옴', () => {
    expect(isReturnAfter7d([song], play)).toBe(true);
    expect(isReturnAfter7d([song, play], play)).toBe(false); // 같은 id 덮어쓰기
    expect(isReturnAfter7d([], play)).toBe(false);
    expect(isReturnAfter7d([{ ...song, startedAt: KST('2026-12-15T09:00:00') }], play)).toBe(false);
  });
  it('기록 파일에 담겨 그대로 되살아남(형식 검사 통과)', () => {
    const text = JSON.stringify({ format: 'wassup-ukulele-backup', v: 1, exportedAt: 1, songs: [], sessions: [play, song], settings: {} });
    const r = parseBackup(text);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.backup.sessions.map((s) => [s.id, s.kind, s.completed])).toEqual([['play-1', 'play', undefined], ['s-1', 'song', true]]);
  });
});
