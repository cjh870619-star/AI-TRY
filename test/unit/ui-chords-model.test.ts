// 코드 탭 순수 계산(개발팀 F, U5): 검색 정규화, 기초 코드 단계, 종류 이름, 잡는 순서 배지, 다른 운지 이름, 조사.
import { describe, it, expect } from 'vitest';
import {
  searchChords, SEARCH_MAX, shortQuery, visibleTips, BASIC_STAGES, chordKind, stepBadge, shapeOptions, josa, displayName, namesForRoot, ROOT_CHIPS, stringNotesView, lowGNote,
} from '../../src/ui/chords-model.ts';
import { BASIC_CHORDS, chordHowTo } from '../../src/music/howto.ts';
import { getShapes, bestShape } from '../../src/music/index.ts';

const list = (q: string) => {
  const r = searchChords(q);
  if (r.kind !== 'list') throw new Error(`list 아님: ${q} → ${r.kind}`);
  return r;
};

describe('검색 정규화(searchChords)', () => {
  it('빈 입력·공백만 → empty', () => {
    expect(searchChords('').kind).toBe('empty');
    expect(searchChords('   ').kind).toBe('empty');
  });

  it('소문자 근음: cm7 → Cm7(찾은 코드 맨 위), 같은 근음 16개', () => {
    const r = list('cm7');
    expect(r.hit).toBe('Cm7');
    expect(r.root).toBe('C');
    expect(r.names[0]).toBe('Cm7');
    expect(r.names).toHaveLength(16);
    expect(new Set(r.names).size).toBe(16);
    expect(r.label).toBe('‘cm7’ → C 코드 16개');
  });

  it('대소문자 구분 별칭: CM7 = Cmaj7, Cmin = Cm, A- = Am, am7 = Am7', () => {
    expect(list('CM7').hit).toBe('Cmaj7');
    expect(list('Cmin').hit).toBe('Cm');
    expect(list('A-').hit).toBe('Am');
    expect(list('am7').hit).toBe('Am7');
    expect(list('g7').hit).toBe('G7');
  });

  it('bb·Bb·B♭ → B♭ 16개, 첫 줄 Bb', () => {
    for (const q of ['bb', 'Bb', 'B♭']) {
      const r = list(q);
      expect(r.hit, q).toBe('Bb');
      expect(r.root).toBe('Bb');
      expect(r.names).toHaveLength(16);
    }
    expect(list('bb').label).toBe('‘bb’ → B♭ 코드 16개');
  });

  it('다른 표기 근음은 사전 표기로: Db/C#/db → C#, A# → Bb, Gb → F#, D# → Eb, G# → Ab', () => {
    for (const q of ['db', 'Db', 'C#', 'c#', 'C♯', 'D♭']) expect(list(q).root, q).toBe('C#');
    expect(list('db').label).toBe('‘db’ → C♯ 코드 16개');
    expect(list('db').hit).toBe('C#');
    expect(list('a#m7').hit).toBe('Bbm7');
    expect(list('gb').root).toBe('F#');
    expect(list('d#m').hit).toBe('Ebm');
    expect(list('g#7').hit).toBe('Ab7');
  });

  it('공백 정규화: " c m7 " → Cm7, "F # m" → F#m', () => {
    expect(list(' c m7 ').hit).toBe('Cm7');
    expect(list('F # m').hit).toBe('F#m');
  });

  it('근음만: c → C 16개(C가 찾은 코드), f# → F# 16개', () => {
    const r = list('c');
    expect(r.hit).toBe('C');
    expect(r.names).toEqual(namesForRoot('C'));
    expect(list('f#').names).toEqual(namesForRoot('F#'));
  });

  it('앞부분만(정확한 코드 없음): cma → Cmaj7만, csu → Csus2·Csus4', () => {
    const a = list('cma');
    expect(a.hit).toBeNull();
    expect(a.names).toEqual(['Cmaj7']);
    expect(list('csu').names).toEqual(['Csus2', 'Csus4']);
    expect(list('cm7b').names).toEqual(['Cm7b5']);
  });

  it('맞는 코드 없음: h7, xyz, c%', () => {
    for (const q of ['h7', 'xyz', 'c%', 'cmaj9']) expect(searchChords(q).kind, q).toBe('none');
  });

  it('192개 사전 이름은 모두 자기 자신으로 찾아진다', () => {
    for (const root of ROOT_CHIPS) for (const n of namesForRoot(root)) expect(list(n).hit, n).toBe(n);
  });
});

describe('기초 코드 단계(BASIC_STAGES)', () => {
  it('G의 BASIC_CHORDS를 4개씩 5단계로 자른다(순서 동일)', () => {
    expect(BASIC_STAGES).toHaveLength(5);
    expect(BASIC_STAGES.every((s) => s.names.length === 4)).toBe(true);
    expect(BASIC_STAGES.flatMap((s) => s.names)).toEqual([...BASIC_CHORDS]);
    expect(BASIC_STAGES.map((s) => s.sub)).toEqual(['첫 네 코드', '손가락 하나 더', '마이너와 메이저 세븐스', 'D 계열과 E7', '바레·넓은 운지']);
  });
});

describe('표시 이름·종류', () => {
  it('근음 칩 12개(사전 표기), ♯♭ 글자로 표시', () => {
    expect(ROOT_CHIPS).toEqual(['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']);
    expect(displayName('Bbm7')).toBe('B♭m7');
    expect(displayName('C#')).toBe('C♯');
    expect(displayName('Cm7b5')).toBe('Cm7b5');
  });
  it('종류 이름(한국어)', () => {
    expect(chordKind('C')).toBe('C 메이저');
    expect(chordKind('Bb')).toBe('B♭ 메이저');
    expect(chordKind('Am')).toBe('A 마이너');
    expect(chordKind('Cmaj7')).toBe('C 메이저 세븐스');
    expect(chordKind('Cm7b5')).toBe('C 하프 디미니시');
    expect(chordKind('G7sus4')).toBe('G 세븐 서스포');
  });
});

describe('잡는 순서 배지(stepBadge): G의 문장에서 손가락·개방·뮤트·치기를 읽는다', () => {
  it('C: 약지(3) → 배지 3, 개방현 → ○, 마무리 → 치기', () => {
    const steps = chordHowTo('C', bestShape('C')!, 'lowG').steps;
    expect(steps.map(stepBadge)).toEqual([
      { kind: 'finger', label: '3' }, { kind: 'open', label: '○' }, { kind: 'strum', label: '↓' },
    ]);
  });
  it('Bb 바레: 검지(1) 바레 → 1, 중지 → 2, 약지 → 3', () => {
    const steps = chordHowTo('Bb', bestShape('Bb')!, 'standard').steps;
    expect(steps.slice(0, 3).map(stepBadge).map((b) => b.label)).toEqual(['1', '2', '3']);
  });
  it('뮤트 문장 → ×', () => {
    const steps = chordHowTo('C', { frets: [-1, 0, 0, 3], fingers: [0, 0, 0, 3], baseFret: 1, difficulty: 1 }, 'standard').steps;
    expect(steps.map(stepBadge).map((b) => b.kind)).toContain('mute');
  });
});

describe('다른 운지 이름(shapeOptions)', () => {
  it('C: 기본 · 7프렛 위치 · 9프렛 위치', () => {
    expect(shapeOptions(getShapes('C')).map((o) => o.label)).toEqual(['기본', '7프렛 위치', '9프렛 위치']);
  });
  it('같은 위치가 겹치면 운지 번호(C7: 두 번째도 1프렛)', () => {
    const labels = shapeOptions(getShapes('C7')).map((o) => o.label);
    expect(labels[0]).toBe('기본');
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels[1]).toBe('운지 2');
  });
});

describe('줄별 소리·로우G 안내', () => {
  it('C 로우G: G 5음, C 근음, E 3음, C 근음(근음 표시)', () => {
    const h = chordHowTo('C', bestShape('C')!, 'lowG');
    expect(stringNotesView(h)).toEqual([
      { name: 'G', role: '5음', root: false }, { name: 'C', role: '근음', root: true }, { name: 'E', role: '3음', root: false }, { name: 'C', role: '근음', root: true },
    ]);
    expect(lowGNote(h)).toBe('로우G: G줄(4번) G는 한 옥타브 낮은 소리입니다.');
    expect(lowGNote(chordHowTo('C', bestShape('C')!, 'standard'))).toBeNull();
    expect(lowGNote(chordHowTo('Bb', bestShape('Bb')!, 'lowG'))).toBe('로우G: G줄(4번) B♭은 한 옥타브 낮은 소리입니다.');
  });
});

describe('조사(josa)', () => {
  it('받침 판단: 한글·줄 표기·코드 이름', () => {
    expect(josa('G줄(4번)', '이/가')).toBe('G줄(4번)이');
    expect(josa('C', '와/과')).toBe('C와');
    expect(josa('G7', '와/과')).toBe('G7과');
    expect(josa('F', '을/를')).toBe('F를');
    expect(josa('B♭', '은/는')).toBe('B♭은');
    expect(josa('중지', '이/가')).toBe('중지가');
  });
});

describe('소리 듣기 순서(playPlan): 4번 줄 → 1번 줄, 뮤트 줄 건너뜀', () => {
  it('한 줄씩 0.6초, 스트럼 25ms', async () => {
    const { playPlan, STRING_GAP_S, STRUM_GAP_S } = await import('../../src/ui/chord-sound.ts');
    expect(STRING_GAP_S).toBe(0.6);
    const plan = playPlan([0, 0, 0, 3], 'strings');
    expect(plan.map((p) => p.string)).toEqual([0, 1, 2, 3]);
    plan.forEach((p, k) => expect(p.at).toBeCloseTo(k * 0.6));
    expect(playPlan([-1, 2, 3, 2], 'strum').map((p) => p.string)).toEqual([1, 2, 3]);
    expect(playPlan([-1, 2, 3, 2], 'strum')[2]!.at).toBeCloseTo(2 * STRUM_GAP_S);
  });
});

describe('재작업 하8·하9', () => {
  it('검색어 최대 20자, 빈 결과 표시는 12자+…', () => {
    expect(SEARCH_MAX).toBe(20);
    expect(shortQuery('abcdefghijkl')).toBe('abcdefghijkl');
    expect(shortQuery('abcdefghijklmnop')).toBe('abcdefghijkl…');
    const r = searchChords('x'.repeat(2000));
    expect(r.kind).toBe('none');
    if (r.kind === 'none') expect(r.query.length).toBeLessThanOrEqual(13);
  });
  it('자리 옮김 문장 배지 = "{n}fr"', () => {
    expect(stepBadge('손을 7프렛 위치로 옮깁니다(그림 왼쪽 ‘7fr’이 맨 위 칸).')).toEqual({ kind: 'move', label: '7fr' });
  });
  it('시작 프렛 > 1 운지는 보이는 문장(잡는 순서 + 팁 3개)에 자리 안내가 반드시 있다', () => {
    for (const n of BASIC_CHORDS) for (const sh of getShapes(n).slice(0, 3)) {
      if (sh.baseFret <= 1) continue;
      const h = chordHowTo(n, sh, 'lowG');
      const shown = [...h.steps, ...visibleTips(h.steps, h.tips)];
      expect(shown.some((t) => new RegExp(`${sh.baseFret}프렛 (위치|근처)`).test(t)), `${n} ${sh.frets.join(',')}`).toBe(true);
      expect(visibleTips(h.steps, h.tips).length).toBeLessThanOrEqual(3);
    }
  });
  it('잡는 순서에 자리 옮김이 이미 있으면 같은 뜻의 팁은 빼고, 없으면 팁 맨 앞으로', () => {
    const tips = ['프렛 철사 바로 뒤…', 'A', 'B', '이 운지는 7프렛 근처에서 잡습니다(운지 그림 옆 숫자 = 시작 프렛).'];
    expect(visibleTips(['검지(1)로 …'], tips)[0]).toContain('7프렛 근처');
    expect(visibleTips(['손을 7프렛 위치로 옮깁니다.', '검지(1)로 …'], tips)).toEqual(['프렛 철사 바로 뒤…', 'A', 'B']);
  });
});
