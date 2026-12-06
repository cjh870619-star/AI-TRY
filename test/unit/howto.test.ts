// U2 손가락 설명 생성기 시험: 설명 문장을 '글자 그대로' 해석해 운지 데이터(frets·fingers·barre)를 다시 만들고 원본과 대조한다.
import { describe, it, expect } from 'vitest';
import { chordHowTo, BASIC_CHORDS, STRING_LABELS, FINGER_NAMES } from '../../src/music/howto.ts';
import { getShapes, bestShape, type ChordShape, type Tuning } from '../../src/music/shapes.ts';
import { chordDifficulty } from '../../src/music/easy.ts';

const BASIC20 = ['C', 'Am', 'F', 'G', 'G7', 'C7', 'Dm', 'Em', 'D', 'A', 'A7', 'E7', 'Bb', 'Bm', 'E', 'Fm', 'Cmaj7', 'Am7', 'Dm7', 'D7'];
const STR = { G: 0, C: 1, E: 2, A: 3 } as const;
const FINGER = { 검지: 1, 중지: 2, 약지: 3, 새끼: 4 } as const;

interface Parsed { frets: (number | null)[]; fingers: number[]; barre?: { fret: number; from: number; to: number } }

/** 문장만 보고 운지를 복원한다. 모르는 문장은 오류 */
function parseSteps(steps: string[]): Parsed {
  const frets: (number | null)[] = [null, null, null, null];
  const fingers = [0, 0, 0, 0];
  let barre: Parsed['barre'];
  const strOf = (letter: string, num: string) => {
    const i = STR[letter as keyof typeof STR];
    expect(4 - i).toBe(Number(num)); // 'G줄(4번)' 줄 이름과 번호가 맞는지
    return i;
  };
  const set = (i: number, f: number) => {
    expect(frets[i], `줄 ${i}가 두 번 설명됨`).toBeNull();
    frets[i] = f;
  };
  const strList = /([GCEA])줄\((\d)번\)/g;
  for (const s of steps) {
    let m: RegExpMatchArray | null;
    if ((m = s.match(/^검지\(1\)를 (\d+)프렛에 눕혀 ([GCEA])줄\((\d)번\)부터 ([GCEA])줄\((\d)번\)까지 한꺼번에 누릅니다\(바레\)\./))) {
      const fret = Number(m[1]);
      barre = { fret, from: strOf(m[2]!, m[3]!), to: strOf(m[4]!, m[5]!) };
    } else if ((m = s.match(/^(검지|중지|약지|새끼)\((\d)\)로 ([GCEA])줄\((\d)번\) (\d+)프렛을 누릅니다\./))) {
      const f = FINGER[m[1] as keyof typeof FINGER];
      expect(f).toBe(Number(m[2]));
      const i = strOf(m[3]!, m[4]!);
      set(i, Number(m[5]));
      fingers[i] = f;
    } else if (/은 누르지 않고 그대로 울립니다\.$/.test(s) || /^네 줄 모두 누르지 않고 그대로 울립니다\.$/.test(s)) {
      const all = s.startsWith('네 줄 모두');
      const list = all ? [0, 1, 2, 3] : [...s.matchAll(strList)].map((x) => strOf(x[1]!, x[2]!));
      for (const i of list) set(i, 0);
    } else if (/은 치지 않거나 손가락으로 살짝 닿아 소리를 막습니다\(뮤트\)\.$/.test(s)) {
      for (const x of s.matchAll(strList)) set(strOf(x[1]!, x[2]!), -1);
    } else if (/^네 줄을 위에서 아래로|^울리는 줄만 위에서 아래로/.test(s)) {
      // 마무리 문장
    } else {
      throw new Error(`해석할 수 없는 문장: ${s}`);
    }
  }
  // 바레가 덮는 줄 중 아직 설명 안 된 줄 = 바레 프렛(검지)
  if (barre) for (let i = barre.from; i <= barre.to; i++) if (frets[i] === null) { frets[i] = barre.fret; fingers[i] = 1; }
  return barre ? { frets, fingers, barre } : { frets, fingers };
}

function checkShape(name: string, shape: ChordShape, tuning: Tuning) {
  const h = chordHowTo(name, shape, tuning);
  const p = parseSteps(h.steps);
  expect(p.frets, `${name} ${shape.frets.join('')} 프렛`).toEqual([...shape.frets]);
  expect(p.fingers, `${name} ${shape.frets.join('')} 손가락`).toEqual([...shape.fingers]);
  expect(p.barre, `${name} 바레`).toEqual(shape.barre);
  // 바레가 있으면 팁에 바레 주의가 있어야 함
  if (shape.barre) expect(h.tips.some((t) => t.includes('바레'))).toBe(true);
  return h;
}

describe('손가락 설명(howto) — 기초 코드 20개', () => {
  it('기초 코드 목록: 20개, 배우는 순서, 모두 사전에 있음', () => {
    expect(BASIC_CHORDS.length).toBe(20);
    expect([...BASIC_CHORDS].sort()).toEqual([...BASIC20].sort());
    expect(BASIC_CHORDS[0]).toBe('C');
    for (const n of BASIC_CHORDS) expect(bestShape(n), n).toBeTruthy();
  });

  it('줄·손가락 이름 표기', () => {
    expect(STRING_LABELS).toEqual(['G줄(4번)', 'C줄(3번)', 'E줄(2번)', 'A줄(1번)']);
    expect(FINGER_NAMES).toEqual(['', '검지', '중지', '약지', '새끼']);
  });

  for (const tuning of ['standard', 'lowG'] as const)
    for (const name of BASIC20)
      it(`${name} (${tuning}): 문장이 모든 운지(최대 3개)의 frets·fingers·barre와 일치`, () => {
        const shapes = getShapes(name);
        expect(shapes.length).toBeGreaterThan(0);
        for (const s of shapes) checkShape(name, s, tuning);
      });

  it('문장은 튜닝과 무관(로우G에서도 같음), 구성음 설명만 다름', () => {
    for (const name of BASIC20) {
      const s = bestShape(name)!;
      const a = chordHowTo(name, s, 'standard');
      const b = chordHowTo(name, s, 'lowG');
      expect(b.steps).toEqual(a.steps);
    }
  });

  it('C 예시 문장', () => {
    const h = chordHowTo('C', bestShape('C')!, 'standard');
    expect(h.steps).toContain('약지(3)로 A줄(1번) 3프렛을 누릅니다.');
    expect(h.steps).toContain('G줄(4번)·C줄(3번)·E줄(2번)은 누르지 않고 그대로 울립니다.');
  });

  it('Bb 바레 문장', () => {
    const h = chordHowTo('Bb', bestShape('Bb')!, 'standard');
    expect(h.steps[0]).toBe('검지(1)를 1프렛에 눕혀 E줄(2번)부터 A줄(1번)까지 한꺼번에 누릅니다(바레).');
  });

  it('Am7(개방현만)', () => {
    const h = chordHowTo('Am7', bestShape('Am7')!, 'standard');
    expect(h.steps[0]).toBe('네 줄 모두 누르지 않고 그대로 울립니다.');
  });

  it('뮤트 줄이 있는 운지', () => {
    const shape: ChordShape = { name: 'C', frets: [-1, 0, 0, 3], fingers: [0, 0, 0, 3], baseFret: 1, difficulty: 1 };
    const h = checkShape('C', shape, 'standard');
    expect(h.steps).toContain('G줄(4번)은 치지 않거나 손가락으로 살짝 닿아 소리를 막습니다(뮤트).');
    expect(h.notes[0]).toBeNull();
  });

  it('높은 포지션 운지는 시작 프렛 팁', () => {
    const s = getShapes('C')[1]!; // 0007
    expect(s.baseFret).toBeGreaterThan(1);
    const h = chordHowTo('C', s, 'standard');
    expect(h.tips.some((t) => t.includes(`${s.baseFret}프렛`))).toBe(true);
  });

  it('난이도 = chordDifficulty(첫 운지)', () => {
    for (const name of BASIC20) expect(chordHowTo(name, bestShape(name)!, 'standard').difficulty).toBe(chordDifficulty(name));
  });
});

describe('구성음(근음 표시) — 표준·로우G', () => {
  it('C 구성음: C(근음)·E(3음)·G(5음)', () => {
    const h = chordHowTo('C', bestShape('C')!, 'standard');
    expect(h.tones.map((t) => t.name)).toEqual(['C', 'E', 'G']);
    expect(h.tones.map((t) => t.isRoot)).toEqual([true, false, false]);
    expect(h.tones[0]!.role).toBe('근음');
  });

  it('C 줄별 음: 표준은 G4, 로우G는 G3(옥타브만 다름), 가장 낮은 음이 달라짐', () => {
    const s = bestShape('C')!;
    const std = chordHowTo('C', s, 'standard');
    const low = chordHowTo('C', s, 'lowG');
    expect(std.notes.map((n) => n?.note)).toEqual(['G4', 'C4', 'E4', 'C5']);
    expect(low.notes.map((n) => n?.note)).toEqual(['G3', 'C4', 'E4', 'C5']);
    expect(std.notes[3]!.isRoot).toBe(true);
    expect(std.lowest).toEqual({ string: 1, note: 'C4', role: '근음', isRoot: true });
    expect(low.lowest).toEqual({ string: 0, note: 'G3', role: '5음', isRoot: false });
    expect(low.toneSummary).toContain('G3');
    expect(std.toneSummary).toContain('C4');
  });

  it('G7 0212: 근음 G가 G줄(개방)에서 나옴, 빠진 구성음 없음', () => {
    const h = chordHowTo('G7', bestShape('G7')!, 'lowG');
    expect(h.notes.map((n) => n?.name)).toEqual(['G', 'D', 'F', 'B']);
    expect(h.notes.map((n) => n?.role)).toEqual(['근음', '5음', '7음', '3음']);
    expect(h.missing).toEqual([]);
  });

  it('빠진 구성음 표시: C7 0001 은 구성음 4개 중 모두 있음, Cmaj7 0002 도 모두 있음, Dm7 2213 모두', () => {
    for (const n of ['C7', 'Cmaj7', 'Dm7']) expect(chordHowTo(n, bestShape(n)!, 'standard').missing, n).toEqual([]);
  });

  it('뮤트 운지는 빠진 구성음을 알려줌', () => {
    const shape: ChordShape = { name: 'C', frets: [0, -1, 0, -1], fingers: [0, 0, 0, 0], baseFret: 1, difficulty: 1 };
    const h = chordHowTo('C', shape, 'standard');
    expect(h.missing.map((t) => t.name)).toEqual(['C']);
  });

  it('20개 모두: 줄별 음이 구성음 안, 근음 표시가 구성음과 일치', () => {
    for (const tuning of ['standard', 'lowG'] as const)
      for (const name of BASIC20) {
        const h = chordHowTo(name, bestShape(name)!, tuning);
        const toneNames = new Set(h.tones.map((t) => t.name));
        for (const n of h.notes) if (n) expect(toneNames.has(n.name), `${name} ${n.name}`).toBe(true);
        const root = h.tones.find((t) => t.isRoot)!;
        expect(h.notes.filter((n) => n?.isRoot).every((n) => n!.name === root.name)).toBe(true);
      }
  });
});
