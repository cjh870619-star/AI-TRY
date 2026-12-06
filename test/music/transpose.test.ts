import { describe, expect, it } from 'vitest';
import { dictionaryChordNames } from '../../src/music/chordname';
import { transposeChord, transposeKey, keySpelling, transposeChordPro, guessKey } from '../../src/music/transpose';

describe('transpose — 조옮김', () => {
  it('사전 192개 모두 +12 = 원본, -12 = 원본, 0 = 원본', () => {
    for (const name of dictionaryChordNames()) {
      expect(transposeChord(name, 12)).toBe(name);
      expect(transposeChord(name, -12)).toBe(name);
      expect(transposeChord(name, 0)).toBe(name);
    }
  });

  it('키 정보가 없을 때 +n 후 -n이면 원본(기본 표기 사전 기준), ±6 전 범위', () => {
    for (const name of dictionaryChordNames()) {
      for (let n = -6; n <= 6; n++) {
        expect(transposeChord(transposeChord(name, n), -n), `${name} ${n}`).toBe(name);
      }
    }
  });

  it('분수 코드는 베이스도 함께 옮긴다', () => {
    expect(transposeChord('C/E', 2)).toBe('D/F#');
    expect(transposeChord('C/E', 2, { key: 'E' })).toBe('D/F#');
    expect(transposeChord('C/E', 1, { key: 'Eb' })).toBe('Db/F');
  });

  it('키 이름 표 — ±6 반음, ♭ 조는 ♭, ♯ 조는 ♯', () => {
    const fromC = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6].map((n) => transposeKey('C', n));
    expect(fromC).toEqual(['F#', 'G', 'Ab', 'A', 'Bb', 'B', 'C', 'Db', 'D', 'Eb', 'E', 'F', 'F#']);
    const fromAm = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6].map((n) => transposeKey('Am', n));
    expect(fromAm).toEqual(['Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm', 'Cm', 'C#m', 'Dm', 'Ebm']);
    expect(keySpelling('F')).toBe('flat');
    expect(keySpelling('Dm')).toBe('flat');
    expect(keySpelling('A')).toBe('sharp');
    expect(keySpelling('F#m')).toBe('sharp');
    expect(keySpelling('C')).toBe('default');
    expect(keySpelling('A#')).toBe('sharp');
  });

  it('표기 규칙 표 — C조 진행(C F G Am Bb E7)을 각 조로 옮긴 결과', () => {
    const prog = ['C', 'F', 'G', 'Am', 'Bb', 'E7'];
    const table: [number, string, string[]][] = [
      [1, 'Db', ['Db', 'Gb', 'Ab', 'Bbm', 'B', 'F7']],
      [2, 'D', ['D', 'G', 'A', 'Bm', 'C', 'F#7']],
      [3, 'Eb', ['Eb', 'Ab', 'Bb', 'Cm', 'Db', 'G7']],
      [4, 'E', ['E', 'A', 'B', 'C#m', 'D', 'G#7']],
      [5, 'F', ['F', 'Bb', 'C', 'Dm', 'Eb', 'A7']],
      [6, 'F#', ['F#', 'B', 'C#', 'D#m', 'E', 'A#7']],
      [-1, 'B', ['B', 'E', 'F#', 'G#m', 'A', 'D#7']],
      [-2, 'Bb', ['Bb', 'Eb', 'F', 'Gm', 'Ab', 'D7']],
      [-3, 'A', ['A', 'D', 'E', 'F#m', 'G', 'C#7']],
      [-4, 'Ab', ['Ab', 'Db', 'Eb', 'Fm', 'Gb', 'C7']],
      [-5, 'G', ['G', 'C', 'D', 'Em', 'F', 'B7']],
    ];
    for (const [n, key, want] of table) {
      expect(transposeKey('C', n)).toBe(key);
      expect(prog.map((c) => transposeChord(c, n, { key }))).toEqual(want);
    }
  });

  it('ChordPro 문서를 옮기면 {key}와 모든 코드가 바뀌고 가사는 그대로', () => {
    const src = '{title: 가짜 노래}\n{key: C}\n[C:4]가나다 [Bb]라마 [F/A]바사\n';
    const out = transposeChordPro(src, 3);
    expect(out).toBe('{title: 가짜 노래}\n{key: Eb}\n[Eb:4]가나다 [Db]라마 [Ab/C]바사\n');
    expect(transposeChordPro(out, -3)).toBe(src);
  });

  it('{key}가 없으면 첫 코드로 조를 추정한다', () => {
    expect(guessKey(['Dm', 'Bb', 'C'])).toBe('Dm');
    expect(transposeChordPro('[F]가 [Bb]나\n', 2)).toBe('[G]가 [C]나\n');
  });

  it('사전에 없는 코드는 그대로 둔다', () => {
    expect(transposeChord('N.C.', 3)).toBe('N.C.');
  });
});
