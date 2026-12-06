// 연습 평가 화면용 순수 계산: 박 이벤트, 요약(일치율·박자·약한 줄·마디별), 저장 형식, 검증 지시 세트.
import { describe, it, expect } from 'vitest';
import {
  buildPracticeEvents, timingOnlyAt, summarizeJudgments, barVerdicts, toStoredSession, bpmRange, validationInstructions, instructionEvents,
} from '../../src/practice/model.ts';
import type { Judgment } from '../../src/dsp/eval/index.ts';

const CP = '{time: 4/4}\n[C:4]가나 [Am:2]다라 [F:2]마바\n[G7]사아\n[Gadd11:4]자차\n';

function j(p: Partial<Judgment> & { index: number }): Judgment {
  return {
    beat: p.index, expected: 'C', expectedTime: 0, chord: 'match', chordScore: 0.9, bestAlt: null,
    strings: ['ok', 'ok', 'ok', 'ok'], stringConf: ['high', 'high', 'high', 'high'], pairWeak: [false, false, false, false],
    onsetTime: 0, onsetOffsetMs: 0, timing: 'ok', emittedAt: 0, latencyMs: 200, missedStreak: 0, ...p,
  } as Judgment;
}

describe('buildPracticeEvents', () => {
  it('beat per quarter note, bars, chord frets, unknown chord → timing only', () => {
    const r = buildPracticeEvents(CP, '4/4');
    expect(r.beatsPerBar).toBe(4);
    expect(r.barCount).toBe(4);
    expect(r.events.length).toBe(16);
    expect(r.events.slice(0, 8).map((e) => e.chord)).toEqual(['C', 'C', 'C', 'C', 'Am', 'Am', 'F', 'F']);
    expect(r.events[4]).toMatchObject({ beat: 4, bar: 1, frets: [2, 0, 0, 0] });
    expect(r.events[12]).toMatchObject({ chord: 'Gadd11', judgeChord: false });
    expect(r.lineOf[8]).toBe(2);
  });
  it('over 120 BPM: timing only (judgeChord false for every beat)', () => {
    const r = buildPracticeEvents(CP, '4/4', 0, { timingOnly: true });
    expect(r.events.every((e) => e.judgeChord === false)).toBe(true);
    expect(r.events[0]).toMatchObject({ chord: 'C', frets: [0, 0, 0, 3] });
    expect(timingOnlyAt(120)).toBe(false);
    expect(timingOnlyAt(121)).toBe(true);
    expect(instructionEvents(validationInstructions()[4]!, { timingOnly: true })[0]!.judgeChord).toBe(false);
  });
  it('from bar 2: beats start at 0, bars keep absolute number', () => {
    const r = buildPracticeEvents(CP, '4/4', 2);
    expect(r.events.length).toBe(8);
    expect(r.events[0]).toMatchObject({ beat: 0, bar: 2, chord: 'G7' });
    expect(r.offsetBeats).toBe(8);
  });
});

describe('summaries', () => {
  const list = [
    j({ index: 0 }), j({ index: 1, chord: 'mismatch', strings: ['ok', 'muted', 'muted', 'ok'] }),
    j({ index: 2, chord: 'uncertain', timing: 'late', onsetOffsetMs: 70 }),
    j({ index: 3, timing: 'missed', chord: null, onsetTime: null, onsetOffsetMs: null, strings: [], stringConf: [] }),
    j({ index: 4, bar: 1, strings: ['ok', 'ok', 'muted', 'ok'] }),
    j({ index: 5, bar: 1, strings: ['ok', 'ok', 'muted', 'muted'], stringConf: ['high', 'medium', 'high', 'medium'] }),
    j({ index: 6, bar: 1, strings: ['undetermined', 'ok', 'ok', 'undetermined'], stringConf: ['low', 'high', 'high', 'low'] }),
  ].map((x) => ({ ...x, bar: x.bar ?? 0 }));
  it('rates exclude uncertain; weak strings count high confidence only and skip mismatched chords', () => {
    const s = summarizeJudgments(list);
    expect(s.chord).toEqual({ match: 4, mismatch: 1, uncertain: 1, rate: 0.8 });
    expect(s.timing).toEqual({ ok: 5, early: 0, late: 1, missed: 1, rate: 5 / 7 });
    expect(s.weak[0]).toEqual({ stringIdx: 2, count: 2, medium: 0 });
    expect(s.weak[1]).toEqual({ stringIdx: 3, count: 0, medium: 1 });
    expect(s.undetermined).toBe(2);
    expect(s.mutedByString).toEqual([0, 0, 2, 0]);
  });
  it('per bar: worst verdict wins', () => {
    expect(barVerdicts(list, 2)).toEqual(['bad', 'ok']);
    expect(barVerdicts([j({ index: 0, bar: 0, chord: 'uncertain' })], 1)).toEqual(['unsure']);
    expect(barVerdicts([], 1)).toEqual(['none']);
  });
  it('stored session format', () => {
    const s = toStoredSession({ id: 'x', songId: 'song', startedAt: 5, bpm: 90, calibrationId: 'c', tuning: 'standard', judgments: list });
    expect(s.events.length).toBe(7);
    expect(s.events[1]).toMatchObject({ bar: 0, beat: 1, expected: 'C', chord: 'mismatch', timing: 'ok' });
    expect(s.events[3]).toMatchObject({ chord: 'uncertain', timing: 'missed', onsetOffsetMs: null });
    expect(s.summary.chordMatchRate).toBeCloseTo(0.8);
    expect(s.summary.mutedByString).toEqual([0, 0, 2, 0]);
  });
  it('bpm range 50~100%', () => {
    expect(bpmRange(120)).toEqual({ min: 60, max: 120, def: 90 });
    expect(bpmRange(70)).toEqual({ min: 40, max: 70, def: 53 });
  });
});

describe('validation instructions', () => {
  it('open strings 4 × 3 plucks, 10 chords × (3 normal + 1 per sounding string muted)', () => {
    const list = validationInstructions('standard');
    const open = list.filter((i) => i.kind === 'open');
    expect(open.length).toBe(4);
    expect(open[0]!.text).toBe('G 줄(4번 줄) 개방현, 박에 맞춰 10번 튕기기');
    expect(open[0]!.strokes).toBe(10); // QA r2 신9: 줄마다 10회 → 4줄 40회
    const chords = list.filter((i) => i.kind === 'chord');
    expect(new Set(chords.map((c) => c.chord))).toEqual(new Set(['C', 'Am', 'F', 'G', 'G7', 'C7', 'Dm', 'Em', 'A7', 'E7']));
    expect(chords.filter((c) => c.chord === 'C').length).toBe(7);
    expect(chords.find((c) => c.chord === 'C' && c.mutedString === 2)!.text).toBe('C 코드, 2번 줄 막고 다운 4회');
    expect(new Set(list.map((i) => i.id)).size).toBe(list.length);
    const ev = instructionEvents(chords[0]!);
    expect(ev.length).toBe(4);
    expect(ev[0]).toMatchObject({ beat: 0, chord: 'C', frets: [0, 0, 0, 3] });
    expect(instructionEvents(open[0]!).length).toBe(10);
    expect(instructionEvents(open[0]!)[2]).toEqual({ beat: 2, chord: null, bar: 0 });
  });
});

import { pickCalibration, calibState, fromEval, toEval, fmtDateTime } from '../../src/practice/calibration-pick.ts';
import { defaultCalibration } from '../../src/dsp/eval/index.ts';
describe('calibration pick', () => {
  it('latest of same tuning (and sample rate), 30-day stale', () => {
    const base = fromEval(defaultCalibration(48000, 'standard'), 'a', 1000);
    const list = [base, { ...base, id: 'b', createdAt: 2000 }, { ...base, id: 'c', createdAt: 3000, tuning: 'lowG' as const }, { ...base, id: 'd', createdAt: 4000, sampleRate: 44100 }];
    expect(pickCalibration(list, 'standard')?.id).toBe('d');
    expect(pickCalibration(list, 'standard', 48000)?.id).toBe('b');
    expect(pickCalibration(list, 'lowG')?.id).toBe('c');
    expect(calibState(undefined)).toBe('none');
    expect(calibState(base, 1000 + 86_400_000)).toBe('ok');
    expect(calibState(base, 1000 + 31 * 86_400_000)).toBe('stale');
    expect(toEval(base).noiseFftSize).toBe(8192);
    expect(fmtDateTime(new Date(2026, 11, 5, 14, 20).getTime())).toBe('2026. 12. 5. 14:20');
  });
});

import { encodeWav16, recordJson, fileStem } from '../../src/practice/export.ts';
describe('validation export', () => {
  it('WAV 16-bit header and samples', () => {
    const w = encodeWav16(new Float32Array([0, 1, -1, 0.5]), 48000);
    const v = new DataView(w.buffer);
    expect(String.fromCharCode(...w.subarray(0, 4))).toBe('RIFF');
    expect(v.getUint32(24, true)).toBe(48000);
    expect(v.getUint32(40, true)).toBe(8);
    expect([v.getInt16(44, true), v.getInt16(46, true), v.getInt16(48, true), v.getInt16(50, true)]).toEqual([0, 32767, -32768, 16383]);
  });
  it('JSON has label and judgments', () => {
    const ins = validationInstructions().find((i) => i.id === 'C-mute-2')!;
    const cal = defaultCalibration(48000, 'standard');
    const rec = { sampleRate: 48000, firstBlockTime: 1, pcm: new Float32Array(4), judgments: [j({ index: 0 })], calibration: cal, latency: { calibratedMs: 40, adjustMs: 5, usedMs: 45, state: 'fixed' as const }, options: { bpm: 80, startTime: 3, events: [], tuning: 'standard' as const } };
    const out = recordJson(ins, rec, { appVersion: '0.1.0', now: new Date(0), wavFile: 'x.wav' });
    expect(out.label).toEqual({ kind: 'chord', chord: 'C', frets: [0, 0, 0, 3], mutedString: 2, stringIdx: null, strokes: 4 });
    expect(out.judgments.length).toBe(1);
    expect(out.latency).toEqual({ calibratedMs: 40, adjustMs: 5, usedMs: 45, state: 'fixed' }); // D 2차: 자동 지연 보정 상태도 기록
    expect(out.calibration.noiseFloorDb.length).toBe(4097);
    expect(JSON.parse(JSON.stringify(out)).instruction.text).toBe('C 코드, 2번 줄 막고 다운 4회');
    expect(fileStem(ins, new Date(2026, 11, 6, 9, 5, 7))).toBe('uke-C-mute-2-20261206-090507');
  });
});

import { NoiseMonitor } from '../../src/practice/noise-monitor.ts';
describe('noise monitor', () => {
  it('warns when count-in floor stays 20 dB above calibration; ignores playing', () => {
    const m = new NoiseMonitor(-60, 3);
    const out: (boolean | null)[] = [];
    for (let k = 0; k < 15; k++) out.push(m.push(-35, k * 0.1));
    expect(out.filter((x) => x !== null)).toEqual([true]);
    const q = new NoiseMonitor(-60, 3);
    for (let k = 0; k < 15; k++) expect(q.push(k % 3 ? -55 : -20, k * 0.1)).toBeNull(); // 잠깐 큰 소리는 경고 안 함
    const p = new NoiseMonitor(-60, 1);
    for (let k = 0; k < 40; k++) expect(p.push(-10, 1 + k * 0.1)).toBeNull(); // 연주 중(카운트인 뒤)은 재지 않음
  });
});
