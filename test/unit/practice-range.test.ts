// 4차 U4 구간 연습: 평가 엔진에 넘길 박 이벤트를 구간·반복으로 만든다(엔진은 그대로)
import { describe, it, expect } from 'vitest';
import { buildPracticeEvents } from '../../src/practice/model.ts';
import { buildRangePracticeEvents, clampRepeats, lapOf, normalizeRange, REPEAT_DEFAULT, songRecord, barOfLinear, rangeLabel, segmentPlayedSec } from '../../src/practice/range.ts';
import type { PracticeSession } from '../../src/store/types.ts';

const CP = '{title: 구간}\n[C:4]가 [Am:4]나\n[F:4]다 [G7:4]라\n[Dm:2]마 [G:2]바 [C]사\n';

describe('U4 구간 연습 이벤트', () => {
  it('2~3마디 3회: 박은 0부터 이어지고(반복 사이 빈틈 없음), 마디 번호·코드·줄은 곡 그대로', () => {
    const p = buildRangePracticeEvents(CP, '4/4', [2, 3], 3);
    expect(p.events).toHaveLength(24);
    expect(p.events.map((e) => e.beat)).toEqual(Array.from({ length: 24 }, (_, i) => i));
    expect(p.events.map((e) => e.bar)).toEqual([...[1, 1, 1, 1, 2, 2, 2, 2], ...[1, 1, 1, 1, 2, 2, 2, 2], ...[1, 1, 1, 1, 2, 2, 2, 2]]);
    expect(p.events.slice(0, 8).map((e) => e.chord)).toEqual(['Am', 'Am', 'Am', 'Am', 'F', 'F', 'F', 'F']);
    expect(p.lineOf.slice(0, 8)).toEqual([1, 1, 1, 1, 2, 2, 2, 2]);
    expect(p.offsetBeats).toBe(0);
    expect(p.beatsPerBar).toBe(4);
    expect(p.barCount).toBe(6);
    expect(p.range).toEqual([2, 3]);
    expect(p.repeats).toBe(3);
    expect(p.loopBeats).toBe(8);
    expect(lapOf(p, 0)).toBe(1);
    expect(lapOf(p, 8)).toBe(2);
    expect(lapOf(p, 23)).toBe(3);
  });

  it('구간 이벤트는 곡 전체 이벤트의 그 마디 것과 같다(운지·judgeChord 포함)', () => {
    const full = buildPracticeEvents(CP, '4/4', 0, { timingOnly: true });
    const p = buildRangePracticeEvents(CP, '4/4', [5, 6], 2, 0, { timingOnly: true });
    const want = full.events.filter((e) => e.bar === 4 || e.bar === 5);
    expect(p.events).toHaveLength(want.length * 2);
    p.events.forEach((e, i) => {
      const w = want[i % want.length]!;
      expect({ ...e, beat: 0 }).toEqual({ ...w, beat: 0 });
    });
    // 한 마디 안 두 코드(Dm 2박 + G 2박)
    expect(p.events.slice(0, 4).map((e) => e.chord)).toEqual(['Dm', 'Dm', 'G', 'G']);
  });

  it('이어서 하기(fromBar = 펼친 마디): 앞 박을 잘라 0부터 다시 세고 offsetBeats로 절대 박을 돌려준다', () => {
    const p = buildRangePracticeEvents(CP, '4/4', [2, 3], 2, 3);
    expect(p.offsetBeats).toBe(12);
    expect(p.events.map((e) => e.beat)).toEqual([0, 1, 2, 3]);
    expect(p.events.map((e) => e.bar)).toEqual([2, 2, 2, 2]);
    expect(lapOf(p, p.offsetBeats)).toBe(2);
  });

  it('반복 횟수 1~5(기본 2), 구간은 곡 안으로 맞추고 거꾸로면 바꿈', () => {
    expect(REPEAT_DEFAULT).toBe(2);
    expect(clampRepeats(0)).toBe(1);
    expect(clampRepeats(9)).toBe(5);
    expect(clampRepeats(Number.NaN)).toBe(2);
    expect(normalizeRange([3, 2], 6)).toEqual([2, 3]);
    expect(normalizeRange([0, 99], 6)).toEqual([1, 6]);
    expect(normalizeRange(undefined, 6)).toBeNull();
    expect(normalizeRange(['a', 2], 6)).toBeNull();
    expect(normalizeRange([1, 2], 0)).toBeNull();
    const p = buildRangePracticeEvents(CP, '4/4', [9, 9], 1);
    expect(p.range).toEqual([6, 6]);
  });


  it('기록 저장 형식: kind song·실제 연주 시간(초, 내림 — 전환 연습 playedSec와 같은 기준)·구간일 때만 range', () => {
    const base = { id: 'x', songId: 's', startedAt: 0, bpm: 60, calibrationId: 'default', tuning: 'standard', events: [], summary: { chordMatchRate: 0, timingOkRate: 0, mutedByString: [0, 0, 0, 0] } } as PracticeSession;
    expect(songRecord(base, 61.9, null)).toEqual({ ...base, kind: 'song', durationSec: 61 });
    expect('range' in songRecord(base, 61.9, null)).toBe(false);
    expect(songRecord(base, 4, [2, 3])).toEqual({ ...base, kind: 'song', durationSec: 4, range: [2, 3] });
    expect(songRecord(base, -3, null).durationSec).toBe(0);
  });

  it('품질검수 하10: 한 번 진행한 연주 시간 = 첫 박부터 멈춘 박까지(카운트인·자동 멈춤 전 무음 박 제외)', () => {
    // 120 BPM, 계획 8박
    expect(segmentPlayedSec({ stopBeat: Infinity, totalBeats: 8, bpm: 120 })).toBe(4); // 끝까지: 카운트인 2초는 빠짐
    expect(segmentPlayedSec({ stopBeat: -2.5, totalBeats: 8, bpm: 120 })).toBe(0); // 카운트인 중 그만
    expect(segmentPlayedSec({ stopBeat: 5.2, totalBeats: 8, bpm: 120 })).toBeCloseTo(2.6, 9); // 중간에 그만
    // 자동 멈춤: 무음이 시작된 박(firstMissed)에서 끊음 → 8박 무음은 빠짐
    expect(segmentPlayedSec({ stopBeat: 3, totalBeats: 40, bpm: 60 })).toBe(3);
  });

  it('구간 표기: 한 마디면 범위 대신 그 마디', () => {
    expect(rangeLabel([2, 3])).toBe('2~3마디');
    expect(rangeLabel([3, 3])).toBe('3마디');
  });

  it('펼친 마디(이어서 하기 위치) → 곡 마디 번호·반복 차례', () => {
    const p = buildRangePracticeEvents(CP, '4/4', [2, 3], 3);
    expect(barOfLinear(p, 0)).toEqual({ bar: 2, lap: 1 });
    expect(barOfLinear(p, 3)).toEqual({ bar: 3, lap: 2 });
    expect(barOfLinear(p, 9)).toEqual({ bar: 3, lap: 3 });
  });
});
