// 리텐션 1차 ③⑤: 같은 곡 지난 기록 기준(전환·구간·따라 치기 제외)
import { describe, it, expect } from 'vitest';
import { comparableSummary, finishedSongs, isFirstFinish, previousOf, songRecordOf } from '../../src/practice/song-history.ts';
import { songRecord } from '../../src/practice/range.ts';
import type { PracticeSession } from '../../src/store/types.ts';

const s = (id: string, at: number, extra: Partial<PracticeSession> = {}, cr = 0.5): PracticeSession => ({
  id, songId: 'a', startedAt: at, bpm: 80, calibrationId: 'c', tuning: 'standard',
  events: [{ bar: 0, beat: 0, expected: 'C', chord: 'match', chordScore: 1, strings: [], stringConf: [], onsetOffsetMs: 0, timing: 'ok' }],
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

describe('끝까지 쳐 본 곡(⑥)', () => {
  const f = (id: string, at: number, extra: Partial<PracticeSession> = {}, cr = 0.8) => s(id, at, { completed: true, ...extra }, cr);
  it('끝까지 + 코드 70% 이상만, 곡마다 처음 날', () => {
    const l = [f('1', 300), f('2', 100), f('low', 50, {}, 0.69), s('notEnd', 40, {}, 0.9), f('rng', 30, { range: [1, 2] }), f('play', 20, { kind: 'play' }), f('b', 200, { songId: 'b' })];
    expect(finishedSongs(l)).toEqual([{ songId: 'a', firstAt: 100 }, { songId: 'b', firstAt: 200 }]);
  });
  it('첫 완주 판단: 같은 id 재저장은 무시, 다른 완주가 있으면 아님', () => {
    const rec = f('n', 500);
    expect(isFirstFinish(rec, [rec])).toBe(true);
    expect(isFirstFinish(rec, [rec, f('old', 100)])).toBe(false);
    expect(isFirstFinish(rec, [f('old', 100, { songId: 'b' })])).toBe(true);
    expect(isFirstFinish(s('x', 1, {}, 0.9), [])).toBe(false);
  });
  it('songRecord: 끝까지 간 곡 전체 연습만 completed, 구간 반복은 아님', () => {
    expect(songRecord(s('a', 1), 30, null, true).completed).toBe(true);
    expect(songRecord(s('a', 1), 30, [1, 2], true).completed).toBeUndefined();
    expect(songRecord(s('a', 1), 30, null, false).completed).toBeUndefined();
  });
});

describe('검토 중1: 박자만 판정한 기록과 코드 비교 안 함', () => {
  const ev = (chord: 'match' | 'mismatch' | 'uncertain') => ({ bar: 0, beat: 0, expected: 'C', chord, chordScore: 1, strings: [], stringConf: [], onsetOffsetMs: 0, timing: 'ok' as const });
  const fast = s('fast', 100, { events: [ev('uncertain')] }, 0);
  const slow = s('slow', 50, { events: [ev('match')] }, 0.6);
  it('직전이 박자만 판정이면 코드 비교값은 NaN(비교 안 함)', () => {
    expect(Number.isNaN(comparableSummary(fast)!.chordMatchRate)).toBe(true);
    expect(comparableSummary(slow)!.chordMatchRate).toBe(0.6);
  });
  it('가장 좋았던 코드 기록 후보에서도 뺌(코드 0% 방지)', () => {
    expect(songRecordOf([fast, slow], 'a', 300)).toEqual({ nth: 3, best: { label: '코드', pct: 60, at: 50 } });
    expect(songRecordOf([fast], 'a', 300).best).toBeNull();
  });
});
