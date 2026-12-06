// U3 한 번 치기 코드 확인 엔진 시험: 스트리밍(임의 길이 블록) → 스트럼 감지 → 판정·줄 결과.
import { describe, it, expect } from 'vitest';
import { createChordCheck, type ChordCheckResult } from '../../src/dsp/eval/chordcheck.ts';
import { defaultCalibration, measureStringPlucks, nominalOpenHz } from '../../src/dsp/eval/calibration.ts';
import { bestShape } from '../../src/music/shapes.ts';
import type { EvalCalibration, Tuning } from '../../src/dsp/eval/types.ts';
import { karplusStrong, whiteNoise, mulberry32 } from '../gen/index.ts';
import { strumNotes, renderNotes, augment, type MuteKind, type NoteEvent } from '../gen/strum.ts';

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
