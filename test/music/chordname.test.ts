import { describe, expect, it } from 'vitest';
import {
  QUALITIES,
  EXTENDED_QUALITIES,
  ROOT_NAMES_DEFAULT,
  dictionaryChordNames,
  parseChord,
  formatChord,
  normalizeChordName,
  chordTones,
  isChordToken,
} from '../../src/music/chordname';

describe('chordname — 15종 성질 × 12근음 (+장3화음)', () => {
  it('11_plan 2.3의 15종 성질이 모두 정의되어 있다', () => {
    expect(EXTENDED_QUALITIES).toEqual([
      'm', '7', 'm7', 'maj7', '6', 'm6', '9', 'sus2', 'sus4', '7sus4', 'dim', 'dim7', 'aug', 'add9', 'm7b5',
    ]);
    expect(QUALITIES.length).toBe(16); // 장3화음('') 포함
  });

  it('15종 × 12근음 = 180개가 모두 파싱되고 같은 이름으로 다시 쓰인다', () => {
    let n = 0;
    for (const root of ROOT_NAMES_DEFAULT) {
      for (const q of EXTENDED_QUALITIES) {
        const name = root + q;
        const c = parseChord(name);
        expect(c, name).not.toBeNull();
        expect(c!.quality).toBe(q);
        expect(formatChord(c!)).toBe(name);
        n++;
      }
    }
    expect(n).toBe(180);
  });

  it('사전 전체(장3화음 포함 192개)가 파싱된다', () => {
    const names = dictionaryChordNames();
    expect(names.length).toBe(192);
    for (const name of names) expect(parseChord(name), name).not.toBeNull();
  });

  it('/베이스 분수 코드를 12근음 모두에서 파싱한다', () => {
    for (const root of ROOT_NAMES_DEFAULT) {
      for (const bass of ROOT_NAMES_DEFAULT) {
        const name = `${root}m7/${bass}`;
        const c = parseChord(name);
        expect(c, name).not.toBeNull();
        expect(c!.bassName).toBe(bass);
        expect(formatChord(c!)).toBe(name);
      }
    }
  });

  it('별칭을 표준 이름으로 정규화한다', () => {
    const cases: [string, string][] = [
      ['CM7', 'Cmaj7'], ['CΔ7', 'Cmaj7'], ['Cmaj', 'C'], ['Cmin', 'Cm'], ['C-7', 'Cm7'],
      ['Csus', 'Csus4'], ['C7sus', 'C7sus4'], ['C°', 'Cdim'], ['C°7', 'Cdim7'], ['C+', 'Caug'],
      ['Cø', 'Cm7b5'], ['Cm7-5', 'Cm7b5'], ['Cm7(b5)', 'Cm7b5'], ['Cadd2', 'Cadd9'],
      ['B♭', 'Bb'], ['F♯m', 'F#m'], ['E♭maj7/B♭', 'Ebmaj7/Bb'], [' Am ', 'Am'],
    ];
    for (const [input, want] of cases) expect(normalizeChordName(input), input).toBe(want);
  });

  it('코드가 아닌 것은 null — 특히 숫자 대괄호 [4]', () => {
    for (const s of ['4', '12', '', 'H', 'Chorus', 'Verse 1', '후렴', 'Cx', 'C/', 'C/H', 'Am7b9#11', 'ch', 'tab']) {
      expect(parseChord(s), s).toBeNull();
      expect(isChordToken(s), s).toBe(false);
    }
  });

  it('구성음(피치 클래스)이 맞다', () => {
    expect(chordTones(parseChord('C')!)).toEqual([0, 4, 7]);
    expect(chordTones(parseChord('Am')!)).toEqual([9, 0, 4]);
    expect(chordTones(parseChord('G7')!)).toEqual([7, 11, 2, 5]);
    expect(chordTones(parseChord('Bm7b5')!)).toEqual([11, 2, 5, 9]);
    expect(chordTones(parseChord('Cadd9')!)).toEqual([0, 4, 7, 2]);
    expect(chordTones(parseChord('D9')!)).toEqual([2, 6, 9, 0, 4]);
  });

  it('유니코드 기호 출력 옵션', () => {
    expect(formatChord(parseChord('Bbm7/Eb')!, { unicode: true })).toBe('B♭m7/E♭');
    expect(formatChord(parseChord('F#')!, { unicode: true })).toBe('F♯');
  });
});
