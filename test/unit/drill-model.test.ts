// 코드 전환 연습(4차 U1, 개발팀 H): 이벤트 생성·전환 통계·저장 형식(순수 함수)
import { describe, it, expect } from 'vitest';
import {
  DRILL_PAIRS, DRILL_BPM, DRILL_BEATS, DRILL_SECONDS, buildDrillPlan, drillStats, drillSongId, parseDrillSongId,
  toDrillSession, trimAtStop, drillChordOptions, remainingSec, playedSec, initialPair,
} from '../../src/practice/drill.ts';
import type { Judgment } from '../../src/dsp/eval/index.ts';

function j(p: Partial<Judgment> & { beat: number }): Judgment {
  return {
    index: p.beat, expected: 'C', expectedTime: 0, chord: 'match', chordScore: 0.9, chordAltScore: 0.5, bestAlt: null,
    strings: ['ok', 'ok', 'ok', 'ok'], stringConf: ['high', 'high', 'high', 'high'], pairWeak: [false, false, false, false],
    onsetTime: 0, onsetOffsetMs: 0, timing: 'ok', emittedAt: 0, latencyMs: 200, missedStreak: 0, latencyAdjustMs: 0, ...p,
  } as Judgment;
}

describe('설정값', () => {
  it('추천 짝 8개, BPM 40~120 기본 60, 박 수 4/2/1, 시간 30/60/120', () => {
    expect(DRILL_PAIRS).toEqual([['C', 'Am'], ['C', 'F'], ['Am', 'F'], ['C', 'G7'], ['F', 'G7'], ['Am', 'Dm'], ['G', 'D'], ['C', 'Em']]);
    expect(DRILL_BPM).toMatchObject({ min: 40, max: 120, def: 60 });
    expect([...DRILL_BEATS]).toEqual([4, 2, 1]);
    expect([...DRILL_SECONDS]).toEqual([30, 60, 120]);
  });
  it('직접 선택 목록: 사전 코드 중 운지가 있는 것, 기초 코드가 앞', () => {
    const o = drillChordOptions();
    expect(o.slice(0, 3)).toEqual(['C', 'Am', 'F']);
    expect(o).toContain('Bb');
    expect(new Set(o).size).toBe(o.length);
  });
});

describe('initialPair(진입 코드)', () => {
  it('없으면 첫 추천 짝, 코드 하나면 그 코드가 첫 코드이고 짝은 추천 짝에서(없으면 C, C면 Am)', () => {
    expect(initialPair()).toEqual(['C', 'Am']);
    expect(initialPair(['F'])).toEqual(['F', 'C']);
    expect(initialPair(['G7'])).toEqual(['G7', 'C']);
    expect(initialPair(['D'])).toEqual(['D', 'G']);
    expect(initialPair(['Bb'])).toEqual(['Bb', 'C']);
    expect(initialPair(['C'])).toEqual(['C', 'Am']);
    expect(initialPair(['Dm', 'G7'])).toEqual(['Dm', 'G7']);
    expect(initialPair(['Dm', 'Dm'])).toEqual(['Dm', 'Am']);
    expect(initialPair(['Xq'])).toEqual(['C', 'Am']);
    expect(initialPair(['Gadd11'])).toEqual(['C', 'Am']); // 운지 없는 코드
  });
});

describe('buildDrillPlan', () => {
  it('C↔Am 60 BPM 코드당 4박 30초 → 28박(코드 단위로 내림), 전환 6번, 운지 포함', () => {
    const p = buildDrillPlan({ chords: ['C', 'Am'], bpm: 60, beatsPerChord: 4, seconds: 30 });
    expect(p.totalBeats).toBe(28);
    expect(p.events.length).toBe(28);
    expect(p.events.slice(0, 9).map((e) => e.chord)).toEqual(['C', 'C', 'C', 'C', 'Am', 'Am', 'Am', 'Am', 'C']);
    expect(p.events[4]).toMatchObject({ beat: 4, chord: 'Am', frets: [2, 0, 0, 0], bar: 1 });
    expect(p.events[0]).toMatchObject({ frets: [0, 0, 0, 3] });
    expect(p.events.every((e) => e.judgeChord !== false)).toBe(true);
    expect(p.changeBeats).toEqual([4, 8, 12, 16, 20, 24]);
    expect(p.beatsPerBar).toBe(4);
  });
  it('코드당 1박이면 매 박이 전환, 120 BPM 120초 = 240박', () => {
    const p = buildDrillPlan({ chords: ['F', 'G7'], bpm: 120, beatsPerChord: 1, seconds: 120 });
    expect(p.totalBeats).toBe(240);
    expect(p.changeBeats.length).toBe(239);
    expect(p.events.slice(0, 3).map((e) => e.chord)).toEqual(['F', 'G7', 'F']);
  });
  it('BPM은 40~120으로 제한, 같은 코드 둘·운지 없는 코드는 거부, 이름은 정규화', () => {
    expect(buildDrillPlan({ chords: ['C', 'Am'], bpm: 200, beatsPerChord: 4, seconds: 30 }).bpm).toBe(120);
    expect(buildDrillPlan({ chords: ['C', 'Am'], bpm: 10, beatsPerChord: 4, seconds: 30 }).bpm).toBe(40);
    expect(() => buildDrillPlan({ chords: ['C', 'C'], bpm: 60, beatsPerChord: 4, seconds: 30 })).toThrow();
    expect(() => buildDrillPlan({ chords: ['C', 'Hx'], bpm: 60, beatsPerChord: 4, seconds: 30 })).toThrow();
    expect(() => buildDrillPlan({ chords: ['C', 'cm'], bpm: 60, beatsPerChord: 4, seconds: 30 })).toThrow();
    expect(buildDrillPlan({ chords: ['A#', 'Dm'], bpm: 60, beatsPerChord: 4, seconds: 30 }).events[0]).toMatchObject({ chord: 'A#', frets: [3, 2, 1, 1] });
  });
  it('남은 시간·연습한 시간', () => {
    const p = buildDrillPlan({ chords: ['C', 'Am'], bpm: 60, beatsPerChord: 4, seconds: 30 });
    expect(remainingSec(p, -2)).toBe(28);
    expect(remainingSec(p, 10.2)).toBe(18);
    expect(remainingSec(p, 40)).toBe(0);
    expect(playedSec(p, 10.4)).toBe(10);
    expect(playedSec(p, 99)).toBe(28);
    expect(playedSec(p, -1)).toBe(0);
  });
});

describe('drillStats', () => {
  const plan = buildDrillPlan({ chords: ['C', 'Am'], bpm: 60, beatsPerChord: 2, seconds: 30 }); // 30박, 전환 = 2,4,…,28 (14번)
  const ok = () => plan.events.map((e) => j({ beat: e.beat, expected: e.chord }));

  it('모두 맞으면 전환 14/14, 정확도 100%, 박자 100%, 코드별 100%', () => {
    const s = drillStats(ok(), plan);
    expect(s.transitions.total).toBe(14);
    expect(s.transitions.success).toBe(14);
    expect(s.transitions.rate).toBe(1);
    expect(s.timing.rate).toBe(1);
    expect(s.chords.map((c) => [c.chord, c.rate])).toEqual([['C', 1], ['Am', 1]]);
    expect(s.weak).toEqual([]);
  });

  it('전환 첫 박만 본다: 바뀐 첫 박 틀림 = 실패, 둘째 박 틀림은 전환에 영향 없음(코드별 %만)', () => {
    const l = ok();
    l[2] = j({ beat: 2, expected: 'Am', chord: 'mismatch' }); // 전환 실패
    l[5] = j({ beat: 5, expected: 'C', chord: 'mismatch' }); // 전환 아닌 박
    const s = drillStats(l, plan);
    expect(s.transitions.success).toBe(13);
    expect(s.transitions.failed).toBe(1);
    expect(s.transitions.list.find((t) => t.beat === 2)).toMatchObject({ from: 'C', to: 'Am', verdict: 'bad' });
    expect(s.transitions.list.find((t) => t.beat === 4)!.verdict).toBe('ok');
    const am = s.chords.find((c) => c.chord === 'Am')!;
    const c = s.chords.find((c) => c.chord === 'C')!;
    expect(am.match).toBe(13);
    expect(am.mismatch).toBe(1);
    expect(c.mismatch).toBe(1);
  });

  it('불확실은 실패로 세지 않고 정확도에서 뺌, 놓침은 실패, 늦음은 성공이지만 박자 %에 반영', () => {
    const l = ok();
    l[2] = j({ beat: 2, expected: 'Am', chord: 'uncertain' });
    l[4] = j({ beat: 4, expected: 'C', chord: null, timing: 'missed', strings: [], stringConf: [], onsetOffsetMs: null });
    l[6] = j({ beat: 6, expected: 'Am', timing: 'late', onsetOffsetMs: 80 });
    const s = drillStats(l, plan);
    expect(s.transitions).toMatchObject({ total: 14, success: 12, failed: 1, uncertain: 1 });
    expect(s.transitions.rate).toBeCloseTo(12 / 13, 9);
    expect(s.transitions.list.find((t) => t.beat === 6)).toMatchObject({ verdict: 'ok', timing: 'late' });
    expect(s.timing).toMatchObject({ ok: 28, late: 1, missed: 1 });
    expect(s.timing.rate).toBeCloseTo(28 / 30, 9);
  });

  it('안 울린 줄: 기존 요약(summarizeJudgments)과 같은 규칙, 코드별로도', () => {
    const l = ok();
    for (const b of [0, 1, 8]) l[b] = j({ beat: b, expected: 'C', strings: ['ok', 'ok', 'muted', 'ok'] });
    const s = drillStats(l, plan);
    expect(s.weak[0]).toMatchObject({ stringIdx: 2, count: 3 });
    expect(s.chords.find((c) => c.chord === 'C')!.weak[0]).toMatchObject({ stringIdx: 2, count: 3 });
    expect(s.chords.find((c) => c.chord === 'Am')!.weak).toEqual([]);
    expect(s.chords.find((c) => c.chord === 'C')!.muted).toEqual([0, 0, 3, 0]);
    expect(s.chords.find((c) => c.chord === 'Am')!.muted).toEqual([0, 0, 0, 0]);
  });

  it('판정이 없는 전환 박(중간에 그만둠)은 세지 않음', () => {
    const s = drillStats(ok().slice(0, 7), plan); // 0~6박
    expect(s.transitions.total).toBe(3); // 2, 4, 6
    expect(s.judged).toBe(7);
  });
});

describe('trimAtStop', () => {
  it('그만둔 뒤 엔진이 누락으로 정리한 박은 버리고, 친 박은 남김', () => {
    const l = [j({ beat: 0 }), j({ beat: 1 }), j({ beat: 2 }), j({ beat: 3, timing: 'missed', chord: null }), j({ beat: 4, timing: 'missed', chord: null })];
    expect(trimAtStop(l, 3.2).map((x) => x.beat)).toEqual([0, 1, 2]);
    expect(trimAtStop(l, 3.7).map((x) => x.beat)).toEqual([0, 1, 2, 3]);
    expect(trimAtStop(l, Infinity).length).toBe(5);
  });
});

describe('저장 형식', () => {
  it("songId 'drill:<코드1>|<코드2>', kind 'drill', durationSec, 기존 요약 필드", () => {
    expect(drillSongId(['C', 'Am'])).toBe('drill:C|Am');
    expect(parseDrillSongId('drill:C|Am')).toEqual(['C', 'Am']);
    expect(parseDrillSongId('song-1')).toBeNull();
    const plan = buildDrillPlan({ chords: ['C', 'Am'], bpm: 60, beatsPerChord: 4, seconds: 30 });
    const list = plan.events.map((e) => j({ beat: e.beat, expected: e.chord, bar: e.bar }));
    const s = toDrillSession({ id: 'x', startedAt: 5, bpm: 60, calibrationId: 'default', tuning: 'lowG', judgments: list, chords: plan.chords, durationSec: 28.4 });
    expect(s).toMatchObject({ id: 'x', songId: 'drill:C|Am', kind: 'drill', durationSec: 28, startedAt: 5, bpm: 60, tuning: 'lowG' });
    expect(s.range).toBeUndefined();
    expect(s.events.length).toBe(28);
    expect(s.events[4]).toMatchObject({ beat: 4, expected: 'Am', chord: 'match' });
    expect(s.summary.chordMatchRate).toBe(1);
  });
});
