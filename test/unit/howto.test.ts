// U2 손가락 설명 생성기 시험: 설명 문장을 '글자 그대로' 해석해 운지 데이터(frets·fingers·barre)를 다시 만들고 원본과 대조한다.
import { describe, it, expect } from 'vitest';
import { chordHowTo, BASIC_CHORDS, STRING_LABELS, FINGER_NAMES } from '../../src/music/howto.ts';
import { getShapes, bestShape, type ChordShape, type Tuning } from '../../src/music/shapes.ts';
import { dictionaryChordNames } from '../../src/music/chordname.ts';
import { chordDifficulty } from '../../src/music/easy.ts';

const BASIC20 = ['C', 'Am', 'F', 'G', 'G7', 'C7', 'Dm', 'Em', 'D', 'A', 'A7', 'E7', 'Bb', 'Bm', 'E', 'Fm', 'Cmaj7', 'Am7', 'Dm7', 'D7'];
const STR = { G: 0, C: 1, E: 2, A: 3 } as const;
const FINGER = { 검지: 1, 중지: 2, 약지: 3, 새끼: 4 } as const;

interface Parsed { frets: (number | null)[]; fingers: number[]; barre?: { fret: number; from: number; to: number } }

/** 문장만 보고 운지를 복원한다. 모르는 문장은 오류 */
function parseSteps(steps: string[], baseFret = 1): Parsed {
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
  let moved: number | null = null;
  steps.forEach((s, k) => {
    const m0 = s.match(/^손을 (\d+)프렛 위치로 옮깁니다\(그림 왼쪽 ‘(\d+)fr’이 맨 위 칸\)\.$/);
    if (m0) { expect(k, '자리 옮김은 첫 문장').toBe(0); expect(m0[1]).toBe(m0[2]); moved = Number(m0[1]); }
  });
  expect(moved, '자리 옮김 문장 = baseFret > 1').toBe(baseFret > 1 ? baseFret : null);
  for (const s of steps) {
    let m: RegExpMatchArray | null;
    if (/^손을 \d+프렛 위치로/.test(s)) continue;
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
  const p = parseSteps(h.steps, shape.baseFret);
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

  it('높은 포지션 운지는 잡는 순서 첫 문장이 자리 옮김(설계 6.2)', () => {
    const s = getShapes('C')[1]!; // 0007
    expect(s.baseFret).toBe(7);
    const h = chordHowTo('C', s, 'standard');
    expect(h.steps[0]).toBe('손을 7프렛 위치로 옮깁니다(그림 왼쪽 ‘7fr’이 맨 위 칸).');
    expect(chordHowTo('C', bestShape('C')!, 'standard').steps[0]!.startsWith('손을')).toBe(false);
  });

  it('Em 기본 운지는 검지·중지·약지(1·2·3) — 교재 운지', () => {
    const s = bestShape('Em')!;
    expect([...s.frets]).toEqual([0, 4, 3, 2]);
    expect([...s.fingers]).toEqual([0, 3, 2, 1]);
    const h = chordHowTo('Em', s, 'standard');
    expect(h.steps.slice(0, 3)).toEqual(['검지(1)로 A줄(1번) 2프렛을 누릅니다.', '중지(2)로 E줄(2번) 3프렛을 누릅니다.', '약지(3)로 C줄(3번) 4프렛을 누릅니다.']);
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

// 재작업 2(검수 중5): 같은 프렛 '나란히' 팁은 인접한 줄끼리만, 사이에 개방현이 있으면 그 줄을 막지 말라는 팁
describe('팁의 줄 관계 = 운지(사전 전체 운지)', () => {
  const nameToFinger: Record<string, number> = { 검지: 1, 중지: 2, 약지: 3, 새끼: 4 };
  const labelIdx = (t: string) => [...t.matchAll(/([GCEA])줄\((\d)번\)/g)].map((x) => ({ G: 0, C: 1, E: 2, A: 3 } as Record<string, number>)[x[1]!]!);
  function checkTips(name: string, shape: ChordShape) {
    const h = chordHowTo(name, shape, 'standard');
    const { frets, fingers, barre } = shape;
    const inBarre = (i: number) => !!barre && i >= barre.from && i <= barre.to && frets[i] === barre.fret;
    const strOfFinger = (f: number) => [0, 1, 2, 3].filter((i) => fingers[i] === f && frets[i]! > 0 && !inBarre(i));
    for (const t of h.tips) {
      let m: RegExpMatchArray | null;
      if ((m = t.match(/^((?:검지|중지|약지|새끼)(?:·(?:검지|중지|약지|새끼))+)가 같은 (\d+)프렛에 나란히 놓입니다\./))) {
        const strs = m[1]!.split('·').map((n) => { const ss = strOfFinger(nameToFinger[n]!); expect(ss.length, `${name} ${t}`).toBe(1); return ss[0]!; }).sort();
        for (const i of strs) expect(frets[i], `${name} ${t}`).toBe(Number(m[2]));
        for (let k = 1; k < strs.length; k++) expect(strs[k]! - strs[k - 1]!, `${name} ${frets.join('')} 나란히는 이웃 줄만: ${t}`).toBe(1);
      } else if ((m = t.match(/^((?:검지|중지|약지|새끼)(?:·(?:검지|중지|약지|새끼))+)가 같은 (\d+)프렛을 누르지만 사이의 (.+)은 울려야 하니 손가락 끝을 세워 닿지 않게 합니다\./))) {
        const strs = m[1]!.split('·').map((n) => strOfFinger(nameToFinger[n]!)[0]!).sort();
        for (const i of strs) expect(frets[i]).toBe(Number(m[2]));
        const between = labelIdx(m[3]!);
        const expectBetween = [0, 1, 2, 3].filter((i) => i > strs[0]! && i < strs[strs.length - 1]! && frets[i] === 0);
        expect(between, `${name} ${frets.join('')} ${t}`).toEqual(expectBetween);
        expect(between.length).toBeGreaterThan(0);
      } else if ((m = t.match(/^(.+)이 손가락에 닿아 막히지 않도록 손가락 끝을 세워 누릅니다\.$/))) {
        for (const i of labelIdx(m[1]!)) {
          expect(frets[i], `${name} ${t}`).toBe(0);
          expect([i - 1, i + 1].some((j) => j >= 0 && j < 4 && frets[j]! > 0), `${name} ${t}`).toBe(true);
        }
      }
    }
    // 같은 프렛에 이웃한 두 줄 이상(바레 아님)이 있으면 '나란히' 팁이 있어야 함
    for (let i = 0; i < 3; i++)
      if (frets[i]! > 0 && frets[i] === frets[i + 1] && !inBarre(i) && !inBarre(i + 1))
        expect(h.tips.some((t) => t.includes(`같은 ${frets[i]}프렛에 나란히`)), `${name} ${frets.join('')}`).toBe(true);
    return h;
  }

  it('사전 192코드의 모든 운지', () => {
    let n = 0;
    for (const name of dictionaryChordNames()) for (const s of getShapes(name)) { checkTips(name, s); n++; }
    expect(n).toBe(575);
  });

  it('E7(1202)·Fm(1013): 나란히 없음, 사이 개방현 팁', () => {
    const e7 = checkTips('E7', bestShape('E7')!);
    expect(e7.tips.some((t) => t.includes('나란히'))).toBe(false);
    expect(e7.tips).toContain('중지·약지가 같은 2프렛을 누르지만 사이의 E줄(2번)은 울려야 하니 손가락 끝을 세워 닿지 않게 합니다.');
    const fm = checkTips('Fm', bestShape('Fm')!);
    expect(fm.tips.some((t) => t.includes('나란히'))).toBe(false);
    expect(fm.tips).toContain('검지·중지가 같은 1프렛을 누르지만 사이의 C줄(3번)은 울려야 하니 손가락 끝을 세워 닿지 않게 합니다.');
  });

  it('G(0232)·G7(0212): 사이에 다른 프렛 손가락 → 나란히 없음 / D(2220): 나란히 있음', () => {
    expect(checkTips('G', bestShape('G')!).tips.some((t) => t.includes('같은 2프렛'))).toBe(false);
    expect(checkTips('G7', bestShape('G7')!).tips.some((t) => t.includes('같은 2프렛'))).toBe(false);
    expect(checkTips('D', bestShape('D')!).tips).toContain('검지·중지·약지가 같은 2프렛에 나란히 놓입니다. 손가락을 비스듬히 모아 서로 부딪치지 않게 합니다.');
  });
});

