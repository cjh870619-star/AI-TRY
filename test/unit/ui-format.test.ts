import { describe, it, expect } from 'vitest';
import { tunerView, noteName, formatCents } from '../../src/ui/format.ts';
import { stateFromError } from '../../src/audio/source.ts';
import type { TunerResult } from '../../src/dsp/tuner.ts';

const base: TunerResult = {
  time: 1, status: 'high', held: false, frequency: 441.78,
  string: { number: 1, name: 'A', label: 'A4', frequency: 440 }, cents: 7.02, semitones: null, inTune: false, unsure: null, locked: null,
  raw: { frequency: 441.78, aperiodicity: 0.01, rmsDb: -20, voiced: true, guarded: false },
};

describe('tuner view formatting', () => {
  it('note names and cents text', () => {
    expect(noteName(440)).toEqual({ name: 'A', octave: 4 });
    expect(noteName(196)).toEqual({ name: 'G', octave: 3 });
    expect(noteName(293.66)).toEqual({ name: 'D', octave: 4 });
    expect(formatCents(7.02)).toBe('+7');
    expect(formatCents(-3.4)).toBe('−3');
    expect(formatCents(0.3)).toBe('0');
  });
  it('high / low / ok / in tune / far / none', () => {
    expect(tunerView(base)).toMatchObject({ note: 'A', octave: '4', status: 'high', cents: '+7', guide: '줄을 풀어 음을 내리세요' });
    expect(tunerView({ ...base, status: 'low', cents: -12 })).toMatchObject({ status: 'low', guide: '줄을 조여 음을 올리세요' });
    expect(tunerView({ ...base, status: 'ok', cents: 1 })).toMatchObject({ status: 'ok', statusText: '거의 맞음' });
    expect(tunerView({ ...base, status: 'ok', cents: 1, inTune: true })).toMatchObject({ status: 'intune', statusText: '맞음' });
    const far = tunerView({ ...base, status: 'far', frequency: 293.66, cents: -200, semitones: -2,
      string: { number: 3, name: 'C', label: 'C4', frequency: 261.63 } });
    expect(far.note).toBe('D?');
    expect(far.status).toBe('far');
    expect(tunerView(null)).toMatchObject({ status: 'none', guide: '소리가 들리지 않습니다', cents: '–' });
    expect(tunerView({ ...base, status: 'none', frequency: null, string: null, cents: null })).toMatchObject({ status: 'none' });
  });
  it('maps getUserMedia errors to states', () => {
    expect(stateFromError({ name: 'NotAllowedError' })).toBe('denied');
    expect(stateFromError({ name: 'NotReadableError' })).toBe('busy');
    expect(stateFromError({ name: 'NotFoundError' })).toBe('nodevice');
    expect(stateFromError(new Error('x'))).toBe('error');
  });
});
