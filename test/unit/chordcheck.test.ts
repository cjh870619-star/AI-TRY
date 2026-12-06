// U3 한 번 치기 코드 확인 엔진 시험: 스트리밍(임의 길이 블록) → 스트럼 감지 → 판정·줄 결과.
import { describe, it, expect } from 'vitest';
import { createChordCheck, pickLikely, type ChordCheckResult } from '../../src/dsp/eval/chordcheck.ts';
import { defaultCalibration, measureStringPlucks, nominalOpenHz } from '../../src/dsp/eval/calibration.ts';
import { bestShape } from '../../src/music/shapes.ts';
import type { EvalCalibration, Tuning } from '../../src/dsp/eval/types.ts';
import { karplusStrong, whiteNoise, mulberry32 } from '../gen/index.ts';
import { strumNotes, renderNotes, augment, type MuteKind, type NoteEvent } from '../gen/strum.ts';
import { renderGhost } from '../bench/ghost-set.ts';

const SR = 48000;

const calCache = new Map<Tuning, EvalCalibration>();
function calibrated(tuning: Tuning): EvalCalibration {
  const hit = calCache.get(tuning);
  if (hit) return hit;
  const cal = defaultCalibration(SR, tuning);
  cal.isDefault = false;
  cal.strings = nominalOpenHz(tuning).map((f0, s) => {
    const lead = Math.round(0.3 * SR);
    const a = karplusStrong({ f0, sampleRate: SR, duration: 1.2, seed: 70 + s, pickPos: 0.2 });
    const x = new Float32Array(lead + a.length); x.set(a, lead);
    return measureStringPlucks(x, SR, f0, 1).string;
  });
  calCache.set(tuning, cal);
  return cal;
}

interface Strum { chord: string; at: number; mute?: MuteKind[]; dir?: 'down' | 'up' }
function audio(strums: Strum[], tuning: Tuning = 'standard', total = 1.5, seed = 3): Float32Array {
  const notes: NoteEvent[] = [];
  strums.forEach((s, k) => notes.push(...strumNotes({
    frets: [...bestShape(s.chord)!.frets], tuning, direction: s.dir ?? 'down', gapMs: 15, levelsDb: [1, -2, 0, -1], mute: s.mute,
  }, s.at, seed * 10 + k)));
  const x = renderNotes(notes, SR, total, seed);
  return augment(x, SR, { snrDb: 30, noiseKind: 'pink', rt60: null, mic: true, seed: seed + 1 }, [Math.round(strums[0]!.at * SR), x.length]);
}

function feed(check: ReturnType<typeof createChordCheck>, x: Float32Array, block: number | number[] = 128): ChordCheckResult[] {
  const out: ChordCheckResult[] = [];
  const sizes = Array.isArray(block) ? block : [block];
  let k = 0;
  for (let i = 0; i < x.length;) {
    const n = sizes[k++ % sizes.length]!;
    out.push(...check.push(x.subarray(i, Math.min(x.length, i + n))));
    i += n;
  }
  return out;
}

describe('코드 확인(chordcheck) 스트리밍 엔진', () => {
  it('C를 정상으로 한 번 침 → 결과 1개, 맞음, 뮤트 표시 없음', () => {
    const check = createChordCheck({ sampleRate: SR, calibration: calibrated('standard'), chord: 'C' });
    const res = feed(check, audio([{ chord: 'C', at: 0.4 }]));
    expect(res.length).toBe(1);
    expect(res[0]!.verdict).toBe('match');
    expect(res[0]!.strings).toHaveLength(4);
    expect(res[0]!.strings.includes('muted')).toBe(false);
    expect(res[0]!.chord).toBe('C');
    expect(res[0]!.calibrated).toBe(true);
    // 판정은 온셋 후 분석 창(30ms + 0.5초)이 찬 직후(0.6초 안)
    expect((res[0]!.emittedSample - res[0]!.onsetSample) / SR).toBeLessThan(0.6);
    expect(Math.abs(res[0]!.onsetSample / SR - 0.4)).toBeLessThan(0.02);
  });

  it('블록 길이가 달라도(1·100·333·임의) 같은 판정', () => {
    const x = audio([{ chord: 'Am', at: 0.35 }]);
    const verdicts = [128, 100, 333, [7, 1000, 64, 3]].map((b) => {
      const r = feed(createChordCheck({ sampleRate: SR, calibration: calibrated('standard'), chord: 'Am' }), x, b);
      expect(r.length).toBe(1);
      return r[0]!.verdict;
    });
    expect(new Set(verdicts)).toEqual(new Set(['match']));
  });

  it('다른 코드(G7)를 치면 C 기대 → 불일치 + 비슷한 코드 이름', () => {
    const check = createChordCheck({ sampleRate: SR, calibration: calibrated('standard'), chord: 'C' });
    const res = feed(check, audio([{ chord: 'G7', at: 0.4 }]));
    expect(res.length).toBe(1);
    expect(res[0]!.verdict).toBe('mismatch');
    expect(res[0]!.likely).toBeTruthy();
    expect(res[0]!.likely).not.toBe('C');
    expect(res[0]!.reason).toBe('other-chord');
  });

  it('C(0003)에서 E줄이 안 울림 → E줄 muted 표시, 불일치 아님', () => {
    const check = createChordCheck({ sampleRate: SR, calibration: calibrated('standard'), chord: 'C' });
    const res = feed(check, audio([{ chord: 'C', at: 0.4, mute: ['none', 'none', 'absent', 'none'] }]));
    expect(res.length).toBe(1);
    expect(res[0]!.strings[2]).toBe('muted');
    expect(res[0]!.verdict).not.toBe('mismatch');
  });

  it('F(2010)의 G줄(A4)·A줄(A4)은 유니즌 → 구분 불가(unknown)', () => {
    const check = createChordCheck({ sampleRate: SR, calibration: calibrated('standard'), chord: 'F' });
    const res = feed(check, audio([{ chord: 'F', at: 0.4 }]));
    expect(res.length).toBe(1);
    expect(res[0]!.strings[0]).toBe('unknown');
    expect(res[0]!.strings[3]).toBe('unknown');
    expect(res[0]!.stringConfidence[0]).toBe('low');
  });

  it('로우G: C를 로우G 보정으로 → 맞음', () => {
    const check = createChordCheck({ sampleRate: SR, calibration: calibrated('lowG'), chord: 'C' });
    const res = feed(check, audio([{ chord: 'C', at: 0.4 }], 'lowG'));
    expect(res.length).toBe(1);
    expect(res[0]!.verdict).toBe('match');
  });

  it('잡음만(보정 잡음 바닥보다 시끄러운 방 포함) → 결과 없음(가짜 판정 없음)', () => {
    for (const amp of [1e-4, 1e-3, 1e-2]) {
      const x = whiteNoise(4 * SR, mulberry32(9));
      for (let i = 0; i < x.length; i++) x[i] *= amp;
      expect(feed(createChordCheck({ sampleRate: SR, calibration: calibrated('standard'), chord: 'C' }), x).length, `보정 ${amp}`).toBe(0);
      expect(feed(createChordCheck({ sampleRate: SR, tuning: 'standard', chord: 'C' }), x).length, `기본 보정 ${amp}`).toBe(0);
    }
  });

  it('한 번 친 뒤 1.5초 울림 동안 추가 결과 없음', () => {
    const check = createChordCheck({ sampleRate: SR, calibration: calibrated('standard'), chord: 'G' });
    expect(feed(check, audio([{ chord: 'G', at: 0.4 }], 'standard', 2.5)).length).toBe(1);
  });

  it('반복: 1.2초 간격 두 번 → 결과 2개, setTarget으로 기대 코드 바꿈', () => {
    const check = createChordCheck({ sampleRate: SR, calibration: calibrated('standard'), chord: 'C' });
    const x = audio([{ chord: 'C', at: 0.4 }, { chord: 'Am', at: 1.6 }], 'standard', 2.6);
    const first = feed(check, x.subarray(0, Math.round(1.4 * SR)));
    expect(first.map((r) => r.verdict)).toEqual(['match']);
    check.setTarget('Am');
    const second = feed(check, x.subarray(Math.round(1.4 * SR)));
    expect(second.length).toBe(1);
    expect(second[0]!.chord).toBe('Am');
    expect(second[0]!.verdict).toBe('match');
  });

  it('보정 없이(기본 보정)도 동작, calibrated=false', () => {
    const check = createChordCheck({ sampleRate: SR, tuning: 'standard', chord: 'C' });
    const res = feed(check, audio([{ chord: 'C', at: 0.4 }]));
    expect(res.length).toBe(1);
    expect(res[0]!.calibrated).toBe(false);
    expect(res[0]!.verdict).not.toBe('mismatch');
  });

  it('보정 표본 속도가 다르면 기본 보정으로 대신(잘못된 보정으로 판정하지 않음)', () => {
    const check = createChordCheck({ sampleRate: 44100, calibration: calibrated('standard'), chord: 'C' });
    expect(check.calibrated).toBe(false);
  });

  it('사전에 없는 코드 이름은 오류', () => {
    expect(() => createChordCheck({ sampleRate: SR, chord: 'Hmaj13' })).toThrow();
  });
});

// 재작업 1(PM 지적): 소리가 끊기거나 잦아드는 순간을 스트럼으로 잡아 '유령 결과'를 내면 안 된다.
describe('코드 확인 — 유령 결과 없음(끊김·감쇠·잔향)', () => {
  const near = (r: ChordCheckResult, t: number) => Math.abs(r.onsetSample / SR - t) < 0.1;

  for (const tuning of ['standard', 'lowG'] as const)
    it(`PM 재현 사례(${tuning}): C 1.5초 정상·4.5초 줄 막힘, renderNotes 2.0초 끊김 → 결과는 두 스트럼에서만`, () => {
      const f = [...bestShape('C')!.frets];
      const notes = [...strumNotes({ frets: f, tuning, direction: 'down', gapMs: 15 }, 1.5, 51),
        ...strumNotes({ frets: f, tuning, direction: 'down', gapMs: 15, mute: ['none', 'none', 'absent', 'none'] }, 4.5, 52)];
      const x0 = renderNotes(notes, SR, 7.5, 51);
      const x = augment(x0, SR, { snrDb: 30, noiseKind: 'pink', rt60: 0.3, mic: true, seed: 52 }, [Math.round(1.5 * SR), x0.length]);
      const res = feed(createChordCheck({ sampleRate: SR, calibration: null, tuning, chord: 'C' }), x);
      expect(res.map((r) => (r.onsetSample / SR).toFixed(1))).toEqual(['1.5', '4.5']);
      expect(res[0]!.verdict).toBe('match');
    });

  for (const fadeMs of [0, 5, 20]) for (const rt60 of [null, 0.6])
    it(`갑자기 끊김(페이드 ${fadeMs}ms, 잔향 ${rt60 ?? '없음'}) → 추가 결과 0, 다음 스트럼은 맞음`, () => {
      const frets = [...bestShape('G')!.frets];
      const dry = renderGhost({ sr: SR, tuning: 'standard', total: 6, seed: 11 + fadeMs, first: { at: 0.4, frets, gapMs: 15 }, ending: { kind: 'cut', at: 2.0, fadeMs }, second: { at: 4.0, frets, gapMs: 15 } });
      const x = augment(dry, SR, { snrDb: 30, noiseKind: 'pink', rt60, mic: true, seed: 3 }, [Math.round(0.4 * SR), Math.round(1.0 * SR)]);
      const res = feed(createChordCheck({ sampleRate: SR, calibration: calibrated('standard'), chord: 'G' }), x);
      expect(res.length, res.map((r) => (r.onsetSample / SR).toFixed(2)).join(',')).toBe(2);
      expect(near(res[0]!, 0.4) && near(res[1]!, 4.0)).toBe(true);
      expect(res[1]!.verdict).toBe('match');
    });

  it('자연 감쇠 6초 → 추가 결과 0, 그 뒤 스트럼은 맞음', () => {
    const frets = [...bestShape('C')!.frets];
    const dry = renderGhost({ sr: SR, tuning: 'lowG', total: 8, seed: 21, decay: 0.999, first: { at: 0.4, frets, gapMs: 20 }, ending: { kind: 'decay' }, second: { at: 6.6, frets, gapMs: 20 } });
    const x = augment(dry, SR, { snrDb: 30, noiseKind: 'white', rt60: 0.3, mic: true, seed: 4 }, [Math.round(0.4 * SR), Math.round(1.0 * SR)]);
    const res = feed(createChordCheck({ sampleRate: SR, calibration: calibrated('lowG'), chord: 'C' }), x);
    expect(res.length, res.map((r) => (r.onsetSample / SR).toFixed(2)).join(',')).toBe(2);
    expect(near(res[1]!, 6.6)).toBe(true);
    expect(res[1]!.verdict).toBe('match');
  });

  it('울리는 중 다시 치기(1.2초 뒤)는 놓치지 않음 → 결과 2개, 둘 다 맞음', () => {
    const frets = [...bestShape('Am')!.frets];
    const dry = renderGhost({ sr: SR, tuning: 'standard', total: 3.5, seed: 31, first: { at: 0.4, frets, gapMs: 15 }, ending: { kind: 'decay' }, second: { at: 1.6, frets, gapMs: 15, velocityDb: -4 } });
    const x = augment(dry, SR, { snrDb: 30, noiseKind: 'pink', rt60: 0.3, mic: true, seed: 5 }, [Math.round(0.4 * SR), Math.round(1.0 * SR)]);
    const res = feed(createChordCheck({ sampleRate: SR, calibration: calibrated('standard'), chord: 'Am' }), x);
    expect(res.length).toBe(2);
    expect(res.map((r) => r.verdict)).toEqual(['match', 'match']);
  });
});

// 재작업 2(검수 중1·중4·하11, PM API)
describe('코드 확인 — 빠른 다시 치기·듣는 중 신호·튜닝 의심·비슷한 코드', () => {
  const near = (r: ChordCheckResult, t: number) => Math.abs(r.onsetSample / SR - t) < 0.1;
  function feedTrack(check: ReturnType<typeof createChordCheck>, x: Float32Array) {
    const res: ChordCheckResult[] = [];
    const changes: { at: number; state: string }[] = [];
    let last = check.listening;
    for (let i = 0; i < x.length; i += 128) {
      res.push(...check.push(x.subarray(i, Math.min(x.length, i + 128))));
      if (check.listening !== last) { last = check.listening; changes.push({ at: (i + 128) / SR, state: last }); }
    }
    return { res, changes };
  }

  for (const gap of [0.05, 0.1, 0.2])
    it(`다른 코드(G7) → 손바닥으로 끊고 ${gap}초 뒤 바른 코드(C) → 마지막 결과는 C 스트럼, 맞음`, () => {
      const g7 = [...bestShape('G7')!.frets], c = [...bestShape('C')!.frets];
      // 검수 D-short: 첫 스트럼 0.25초 뒤 끊고 곧바로 다시 침(예전 엔진은 첫 스트럼 뒤 0.685초 동안 무시)
      const t2 = 0.65 + gap;
      const dry = renderGhost({ sr: SR, tuning: 'standard', total: t2 + 1.2, seed: 41, first: { at: 0.4, frets: g7, gapMs: 15 }, ending: { kind: 'cut', at: 0.65, fadeMs: 10 }, second: { at: t2, frets: c, gapMs: 15 } });
      const x = augment(dry, SR, { snrDb: 30, noiseKind: 'pink', rt60: 0.3, mic: true, seed: 6 }, [Math.round(0.4 * SR), Math.round(1.0 * SR)]);
      const res = feed(createChordCheck({ sampleRate: SR, calibration: calibrated('standard'), chord: 'C' }), x);
      const last = res[res.length - 1]!;
      expect(near(last, t2), res.map((r) => (r.onsetSample / SR).toFixed(2)).join(',')).toBe(true);
      expect(last.verdict).toBe('match');
      expect(res.every((r) => near(r, 0.4) || near(r, t2))).toBe(true);
    });

  it('같은 코드를 0.3초 뒤 다시 침(울리는 중) → 두 번째 스트럼도 결과, 맞음', () => {
    const am = [...bestShape('Am')!.frets];
    const dry = renderGhost({ sr: SR, tuning: 'standard', total: 2.2, seed: 42, first: { at: 0.4, frets: am, gapMs: 15 }, ending: { kind: 'decay' }, second: { at: 0.7, frets: am, gapMs: 15 } });
    const x = augment(dry, SR, { snrDb: 30, noiseKind: 'pink', rt60: 0.3, mic: true, seed: 7 }, [Math.round(0.4 * SR), Math.round(1.0 * SR)]);
    const res = feed(createChordCheck({ sampleRate: SR, calibration: calibrated('standard'), chord: 'Am' }), x);
    const last = res[res.length - 1]!;
    expect(near(last, 0.7)).toBe(true);
    expect(last.verdict).toBe('match');
  });

  it('listening: 스트럼 감지 후 \'strum\', 결과를 내면 \'idle\' / 끊김(유령 후보)에서는 \'strum\'이 되지 않음', () => {
    const f = [...bestShape('C')!.frets];
    const notes = [...strumNotes({ frets: f, tuning: 'standard', direction: 'down', gapMs: 15 }, 1.5, 51)];
    const x0 = renderNotes(notes, SR, 4.5, 51);
    const x = augment(x0, SR, { snrDb: 30, noiseKind: 'pink', rt60: 0.3, mic: true, seed: 52 }, [Math.round(1.5 * SR), x0.length]);
    const check = createChordCheck({ sampleRate: SR, calibration: null, tuning: 'standard', chord: 'C' });
    expect(check.listening).toBe('idle');
    const { res, changes } = feedTrack(check, x);
    expect(res.length).toBe(1);
    expect(changes.map((c) => c.state)).toEqual(['strum', 'idle']);
    expect(changes[0]!.at).toBeGreaterThan(1.5);
    expect(changes[0]!.at).toBeLessThan(1.62); // 온셋 후 40ms 확인 + 검출 지연
    expect(Math.abs(changes[1]!.at - res[0]!.emittedSample / SR)).toBeLessThan(0.01);
  });

  for (const [setting, actual] of [['lowG', 'standard'], ['standard', 'lowG']] as const)
    it(`튜닝 의심: 설정 ${setting} · 악기 ${actual}(보정 없음) → G줄 '안 울림' 아님, tuningSuspect = ${actual}`, () => {
      let bad = 0, n = 0;
      const suspect: string[] = [];
      for (const ch of ['C', 'Am', 'F', 'G7', 'C7', 'Dm', 'A7', 'Em']) {
        const res = feed(createChordCheck({ sampleRate: SR, calibration: null, tuning: setting, chord: ch }), audio([{ chord: ch, at: 0.4 }], actual, 1.5, 3 + n));
        n++;
        expect(res.length).toBe(1);
        if (res[0]!.strings[0] === 'muted' && res[0]!.stringConfidence[0] !== 'low') bad++;
        if (res[0]!.tuningSuspect === actual) suspect.push(ch);
        expect(res[0]!.verdict).not.toBe('mismatch');
      }
      expect(bad).toBe(0);
      // 다른 튜닝에서 G줄이 다른 줄과 유니즌이 아닌 운지는 튜닝 의심을 알림(유니즌이면 '구분 불가'만)
      if (setting === 'lowG') expect(suspect).toEqual(['C', 'G7', 'C7', 'A7']);
    });

  it('튜닝이 맞으면 tuningSuspect 없음, 진짜 G줄 뮤트는 그대로 muted', () => {
    for (const tuning of ['standard', 'lowG'] as const) {
      const ok = feed(createChordCheck({ sampleRate: SR, calibration: calibrated(tuning), chord: 'C' }), audio([{ chord: 'C', at: 0.4 }], tuning));
      expect(ok[0]!.tuningSuspect).toBeUndefined();
      // G줄 뮤트: 다른 튜닝 옥타브에 다른 줄 음이 없는 운지(표준 C7 0001 / 로우G G7 0212)
      const ch = tuning === 'standard' ? 'C7' : 'G7';
      const m = feed(createChordCheck({ sampleRate: SR, calibration: calibrated(tuning), chord: ch }), audio([{ chord: ch, at: 0.4, mute: ['absent', 'none', 'none', 'none'] }], tuning));
      expect(m[0]!.strings[0], tuning).toBe('muted');
      expect(m[0]!.tuningSuspect).toBeUndefined();
    }
  });

  it('pickLikely: 점수 차 delta 안이면 기본 3화음·7화음을 먼저', () => {
    const raw = { base: { sExp: 0.8, sAlt: 0.9, bestAlt: 'Cadd9' }, alts: [{ name: 'Cadd9', s: 0.9 }, { name: 'C', s: 0.895 }, { name: 'Am7', s: 0.85 }] };
    expect(pickLikely(raw, 0)).toBe('Cadd9');
    expect(pickLikely(raw, 0.01)).toBe('C');
    expect(pickLikely({ ...raw, alts: [{ name: 'Cadd9', s: 0.9 }, { name: 'C6', s: 0.899 }] }, 0.01)).toBe('Cadd9');
  });
});

