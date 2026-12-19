// 리텐션 1차 ③⑤: 같은 곡 지난 기록 기준(전환·구간·따라 치기 제외)
import { describe, it, expect } from 'vitest';
import { previousOf, songRecordOf } from '../../src/practice/song-history.ts';
import type { PracticeSession } from '../../src/store/types.ts';

const s = (id: string, at: number, extra: Partial<PracticeSession> = {}, cr = 0.5): PracticeSession => ({
  id, songId: 'a', startedAt: at, bpm: 80, calibrationId: 'c', tuning: 'standard', events: [],
  summary: { chordMatchRate: cr, timingOkRate: 0.7, mutedByString: [0, 0, 0, 0] }, ...extra,
});
const list = [
  s('1', 100, {}, 0.88), s('2', 200, {}, 0.6),
  s('p', 250, { kind: 'play' }, 0), s('d', 260, { kind: 'drill' }, 1), s('r', 270, { range: [1, 2] }, 1),
  s('other', 280, { songId: 'b' }, 1), s('later', 999, {}, 1),
];

describe('같은 곡 지난 기록', () => {
  it('직전 연습은 따라 치기·전환·구간을 건너뜀', () => expect(previousOf(list, 'a', 300)?.id).toBe('2'));
  it('몇 번째(이번 포함)와 가장 좋았던 기록', () => {
    expect(songRecordOf(list, 'a', 300)).toEqual({ nth: 3, best: { label: '코드', pct: 88, at: 100 } });
  });
  it('박자만 판정이면 박자 기준', () => expect(songRecordOf(list, 'a', 300, true).best).toMatchObject({ label: '박자', pct: 70 }));
  it('첫 연습', () => expect(songRecordOf([], 'a', 300)).toEqual({ nth: 1, best: null }));
});
