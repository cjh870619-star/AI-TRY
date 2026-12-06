import { describe, expect, it } from 'vitest';
import { dictionaryChordNames, parseChord, chordTones, hasThird } from '../../src/music/chordname';
import { getShapes, bestShape, shapeMidi, validateShape, overlapMap, TUNINGS, type Tuning } from '../../src/music/shapes';

const TUNING_LIST: Tuning[] = ['standard', 'lowG'];

describe('운지 사전 — 192코드 자동 검증', () => {
  const names = dictionaryChordNames();

  it('모든 코드에 운지가 1~3개 있다', () => {
    for (const n of names) {
      const s = getShapes(n);
      expect(s.length, n).toBeGreaterThanOrEqual(1);
      expect(s.length, n).toBeLessThanOrEqual(3);
    }
  });

  it('모든 운지의 실제 음이 구성음 부분집합이고 근음 또는 3음을 포함한다(표준·로우G, 독립 계산)', () => {
    let checked = 0;
    for (const n of names) {
      const c = parseChord(n)!;
      const tones = new Set(chordTones(c));
      const root = c.root;
      const third = hasThird(c.quality) ? (c.root + (['m', 'm7', 'm6', 'm7b5', 'dim', 'dim7'].includes(c.quality) ? 3 : 4)) % 12 : -1;
      for (const shape of getShapes(n)) {
        for (const t of TUNING_LIST) {
          const open = TUNINGS[t];
          const pcs = shape.frets.filter((f) => f >= 0).map((f, i) => (open[i]! + f) % 12);
          for (const pc of pcs) expect(tones.has(pc), `${n} ${shape.frets.join('')} ${t}`).toBe(true);
          expect(pcs.includes(root) || pcs.includes(third), `${n} 근음/3음`).toBe(true);
          expect(validateShape(shape, n, t).ok).toBe(true);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThanOrEqual(192 * 2);
  });

  it('운지 구조가 일관된다(손가락 번호·바레·난이도·프렛 폭)', () => {
    for (const n of names) {
      for (const s of getShapes(n)) {
        const fretted = s.frets.filter((f) => f > 0);
        s.frets.forEach((f, i) => {
          if (f <= 0) expect(s.fingers[i], n).toBe(0);
          else expect(s.fingers[i]! >= 1 && s.fingers[i]! <= 4, n).toBe(true);
        });
        if (fretted.length) expect(Math.max(...fretted) - Math.min(...fretted)).toBeLessThanOrEqual(3);
        if (s.barre) {
          for (let i = s.barre.from; i <= s.barre.to; i++) {
            expect(s.frets[i]! >= s.barre.fret, n).toBe(true);
            if (s.frets[i] === s.barre.fret) expect(s.fingers[i]).toBe(1);
          }
        }
        expect([1, 2, 3, 4, 5]).toContain(s.difficulty);
        expect(s.baseFret).toBeGreaterThanOrEqual(1);
        expect(s.name).toBe(n);
      }
    }
  });

  it('표준 15코드의 첫 운지는 널리 쓰는 기본 운지다', () => {
    const want: Record<string, string> = {
      Am: '2000', F: '2010', Dm: '2210', D: '2220', A: '2100', Bb: '3211', Bm: '4222', G: '0232', Em: '0432',
      C: '0003', Fm: '1013', G7: '0212', E7: '1202', C7: '0001', A7: '0100',
    };
    for (const [n, frets] of Object.entries(want)) expect(bestShape(n)!.frets.join(''), n).toBe(frets);
    expect(bestShape('C')!.difficulty).toBe(1);
    expect(bestShape('Bb')!.barre).toEqual({ fret: 1, from: 2, to: 3 });
    expect(bestShape('Bb')!.fingers).toEqual([3, 2, 1, 1]);
  });

  it('별칭·분수 코드·이명 표기', () => {
    expect(getShapes('A#')).toEqual(getShapes('Bb').map((s) => ({ ...s, name: 'A#' })));
    expect(getShapes('C/E').map((s) => s.frets)).toEqual(getShapes('C').map((s) => s.frets));
    expect(getShapes('Hm')).toEqual([]);
    expect(bestShape('없는코드')).toBeUndefined();
  });

  it('shapeMidi: 로우G는 4번 줄만 한 옥타브 낮다', () => {
    const s = bestShape('C')!;
    expect(shapeMidi(s, 'standard')).toEqual([67, 60, 64, 72]);
    expect(shapeMidi(s, 'lowG')).toEqual([55, 60, 64, 72]);
  });
});

describe('겹침 지도(11_plan 3.1) — 표준 15코드', () => {
  const unison = ['Am', 'F', 'Dm', 'D', 'A', 'Bb', 'Bm', 'G', 'Em'];
  const octave = ['C', 'Fm'];
  const none = ['G7', 'E7', 'C7', 'A7'];

  it('표준 튜닝: 유니즌 9 / 옥타브 2 / 없음 4', () => {
    const cat = (n: string) => overlapMap(bestShape(n)!, 'standard').category;
    expect(unison.map(cat)).toEqual(unison.map(() => 'unison'));
    expect(octave.map(cat)).toEqual(octave.map(() => 'octave'));
    expect(none.map(cat)).toEqual(none.map(() => 'none'));
  });

  it('유니즌 줄 쌍: Am·F·Dm·D·A·Bb·Bm = 4·1번 줄, G·Em = 4·2번 줄', () => {
    // 줄 인덱스 0=4번 줄(G) … 3=1번 줄(A)
    for (const n of ['Am', 'F', 'Dm', 'D', 'A', 'Bb', 'Bm']) {
      expect(overlapMap(bestShape(n)!, 'standard').pairs.filter((p) => p.kind === 'unison').map((p) => [p.a, p.b]), n).toEqual([[0, 3]]);
    }
    for (const n of ['G', 'Em']) {
      expect(overlapMap(bestShape(n)!, 'standard').pairs.filter((p) => p.kind === 'unison').map((p) => [p.a, p.b]), n).toEqual([[0, 2]]);
    }
    expect(overlapMap(bestShape('C')!, 'standard').pairs).toEqual([{ a: 1, b: 3, kind: 'octave', cents: 1200 }]);
  });

  it('로우G: 옥타브 11 / 없음 4 (유니즌 0)', () => {
    const all = [...unison, ...octave, ...none];
    const cats = all.map((n) => overlapMap(bestShape(n)!, 'lowG').category);
    expect(cats.filter((c) => c === 'octave').length).toBe(11);
    expect(cats.filter((c) => c === 'none').length).toBe(4);
    expect(cats.filter((c) => c === 'unison').length).toBe(0);
  });
});

describe('svguitar 변환', () => {
  it('Bb: 바레는 barres로, 줄 번호는 1 = A줄', async () => {
    const { toSvguitar } = await import('../../src/music/shapes');
    expect(toSvguitar(bestShape('Bb')!)).toEqual({
      fingers: [[4, 3, '3'], [3, 2, '2']],
      barres: [{ fromString: 2, toString: 1, fret: 1 }],
    });
    expect(toSvguitar(bestShape('C')!)).toEqual({ fingers: [[4, 0], [3, 0], [2, 0], [1, 3, '3']], barres: [] });
  });
});
