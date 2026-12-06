import { describe, it, expect } from 'vitest';
import { analyzeStrings, stringGroups } from '../../src/dsp/eval/strings.ts';
import { observedChroma } from '../../src/dsp/eval/chroma.ts';
import { defaultCalibration, measureStringPlucks, nominalOpenHz } from '../../src/dsp/eval/calibration.ts';
import type { EvalCalibration } from '../../src/dsp/eval/types.ts';
import { karplusStrong } from '../gen/index.ts';
import { strumNotes, renderNotes, augment, type MuteKind } from '../gen/strum.ts';

const SR = 48000, ONSET = 0.3;
function calibrated(): EvalCalibration {
  const cal = defaultCalibration(SR, 'standard');
  cal.strings = nominalOpenHz('standard').map((f0, s) => {
    const lead = Math.round(0.3 * SR);
    const a = karplusStrong({ f0, sampleRate: SR, duration: 1.2, seed: 50 + s, pickPos: 0.18 });
    const x = new Float32Array(lead + a.length); x.set(a, lead);
    return measureStringPlucks(x, SR, f0, 1).string;
  });
  return cal;
}
function strum(frets: number[], mute: MuteKind[], seed: number) {
  const x = renderNotes(strumNotes({ frets, tuning: 'standard', direction: 'down', gapMs: 18, levelsDb: [3, -2, 1, -4], detuneCents: [2, -3, 4, -1], mute }, ONSET, seed), SR, 0.8, seed);
  return augment(x, SR, { snrDb: 25, noiseKind: 'pink', rt60: null, mic: true, seed }, [Math.round(ONSET * SR), x.length]);
}
const run = (cal: EvalCalibration, frets: number[], mute: MuteKind[], seed: number) =>
  analyzeStrings(observedChroma(strum(frets, mute, seed), Math.round(ONSET * SR), cal), frets, cal);

describe('P3-4 안 울린 줄', () => {
  it('겹침 지도: Am=유니즌(4·1번), C=옥타브(3·1번), G7=없음', () => {
    expect(stringGroups([2, 0, 0, 0], 'standard').map((g) => g.kind)).toEqual(['unison', 'single', 'single']);
    const c = stringGroups([0, 0, 0, 3], 'standard');
    expect(c.find((g) => g.strings.includes(3))!.kind).toBe('single');
    expect(stringGroups([0, 2, 1, 2], 'standard').every((g) => g.kind === 'single')).toBe(true);
  });
  it('G7(겹침 없음): 정상 → 모두 ok, 3번 줄 뮤트(absent/damped) → 그 줄만 muted, 신뢰도 high', () => {
    const cal = calibrated();
    const n = run(cal, [0, 2, 1, 2], ['none', 'none', 'none', 'none'], 1);
    expect(n.verdicts).toEqual(['ok', 'ok', 'ok', 'ok']);
    for (const k of ['absent', 'damped'] as MuteKind[]) {
      const r = run(cal, [0, 2, 1, 2], ['none', k, 'none', 'none'], 2);
      expect(r.verdicts).toEqual(['ok', 'muted', 'ok', 'ok']);
      expect(r.confidence[1]).toBe('high');
    }
  });
  it('Am(유니즌 4·1번): 두 줄은 판정 불가, 3·2번은 판정', () => {
    const cal = calibrated();
    const r = run(cal, [2, 0, 0, 0], ['none', 'none', 'muted' as never, 'none'].map((v) => (v === 'muted' ? 'absent' : v)) as MuteKind[], 3);
    expect(r.verdicts[0]).toBe('undetermined');
    expect(r.verdicts[3]).toBe('undetermined');
    expect(r.verdicts[1]).toBe('ok');
    expect(r.verdicts[2]).toBe('muted');
  });
  it('C(옥타브 3·1번): 1번 줄(C5) 뮤트 → muted, 신뢰도 medium (옥타브 아래 줄 C4의 오판 가능성은 벤치 수치로 보고)', () => {
    const cal = calibrated();
    const r = run(cal, [0, 0, 0, 3], ['none', 'none', 'none', 'absent'], 4);
    expect(r.verdicts[3]).toBe('muted');
    expect(r.verdicts[0]).toBe('ok');
    expect(r.verdicts[2]).toBe('ok');
    expect(r.confidence[3]).toBe('medium');
    expect(r.confidence[1]).toBe('medium');
  });
});
