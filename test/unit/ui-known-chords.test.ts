// 내 코드로 곡 찾기(개발팀 I, 4차 U3): 할 줄 아는 코드 정규화, 곡의 화면 코드 집합(조옮김·쉬운 코드 적용 후), 필터.
import { describe, it, expect } from 'vitest';
import {
  chordKey, normalizeKnown, toggleKnown, markAllKnown, songChordSet, songFit, filterByKnown, drillPartner,
} from '../../src/ui/known-chords.ts';
import { buildSheet } from '../../src/ui/song-view.ts';
import type { Song } from '../../src/store/types.ts';

function song(id: string, chordpro: string, view: Song['view'] = { transpose: 0, easy: false }): Song {
  return {
    id, title: id, origin: { kind: 'import' }, chordpro, meta: { timeSig: '4/4', bpm: 80, strumPatternId: 'd4' }, view, updatedAt: 0,
  };
}

describe('이름 정규화(chordKey)', () => {
  it('같은 소리 다른 표기 → 사전 표기(A# → Bb, Db → C#), 소문자 근음, ♭·♯, 별칭', () => {
    expect(chordKey('A#')).toBe('Bb');
    expect(chordKey('Bb')).toBe('Bb');
    expect(chordKey('B♭')).toBe('Bb');
    expect(chordKey('A#m7')).toBe('Bbm7');
    expect(chordKey('Db')).toBe('C#');
    expect(chordKey('am')).toBe('Am');
    expect(chordKey(' g7 ')).toBe('G7');
    expect(chordKey('CM7')).toBe('Cmaj7');
    expect(chordKey('Gsus')).toBe('Gsus4');
  });
  it('분수 코드는 베이스를 뺀 코드(앱의 운지 사전도 C/E = C 운지)', () => {
    expect(chordKey('C/E')).toBe('C');
  });
  it('코드가 아니면 null', () => {
    expect(chordKey('N.C.')).toBeNull();
    expect(chordKey('')).toBeNull();
    expect(chordKey('H7')).toBeNull();
  });
  it('저장값 읽기: 배열이 아니거나 이상한 값은 버리고 정규화·중복 제거', () => {
    expect(normalizeKnown(undefined)).toEqual([]);
    expect(normalizeKnown('C')).toEqual([]);
    expect(normalizeKnown(['C', 'am', 'A#', 'Bb', 3, null, 'x'])).toEqual(['C', 'Am', 'Bb']);
  });
  it('토글·단계 일괄 표시', () => {
    expect(toggleKnown(['C'], 'Am', true)).toEqual(['C', 'Am']);
    expect(toggleKnown(['C', 'Am'], 'am', false)).toEqual(['C']);
    expect(toggleKnown(['C'], 'C', true)).toEqual(['C']);
    expect(markAllKnown(['C'], ['C', 'Am', 'F', 'G7'])).toEqual(['C', 'Am', 'F', 'G7']);
  });
});

describe('곡의 코드 집합 = 화면에 보이는 코드', () => {
  const s = song('a', '[C]가 [Am]나 [F]다 [G7]라 [C]마');
  it('조옮김 없음', () => {
    expect(songChordSet(s)).toEqual(['C', 'Am', 'F', 'G7']);
  });
  it('조옮김 +1 → C#·Bbm·F#·Ab7(사전 표기)', () => {
    expect(songChordSet({ ...s, view: { transpose: 1, easy: false } })).toEqual(['C#', 'Bbm', 'F#', 'Ab7']);
  });
  it('곡 화면(buildSheet)이 보여 주는 코드와 같은 집합', () => {
    for (const view of [{ transpose: 0, easy: false }, { transpose: -2, easy: true }, { transpose: 3, easy: false }]) {
      const t = song('b', '[Cmaj7]가 [Am7]나 [Dm/F]다 [G9]라', view);
      expect(songChordSet(t)).toEqual([...new Set(buildSheet(t.chordpro, t.view).chords.map((c) => chordKey(c.name)))]);
    }
  });
  it('쉬운 코드 보기: Cmaj7 → C, G9 → G7', () => {
    const t = song('c', '[Cmaj7]가 [G9]나', { transpose: 0, easy: true });
    expect(songChordSet(t)).toEqual(['C', 'G7']);
    expect(songChordSet({ ...t, view: { transpose: 0, easy: false } })).toEqual(['Cmaj7', 'G9']);
  });
});

describe('필터', () => {
  const known = ['C', 'Am', 'F', 'G7'];
  const ready = song('ready', '[C]가 [Am]나 [F]다 [G7]라');
  const one = song('one', '[C]가 [Am]나 [Dm]다 [G7]라');
  const two = song('two', '[C]가 [Em]나 [Dm]다');
  const maj7 = song('maj7', '[Cmaj7]가 [Am]나 [F]다');
  const shifted = song('shifted', '[D]가 [Bm]나 [G]다 [A7]라', { transpose: -2, easy: false });
  const sharp = song('sharp', '[A#]가 [C]나');
  const none = song('none', '가사만 있는 곡');

  it('songFit: 모르는 코드 목록(화면 표기 이름 포함)', () => {
    expect(songFit(one, new Set(known))).toEqual({ total: 4, missing: [{ key: 'Dm', name: 'Dm', learnable: true }] });
    expect(songFit(sharp, new Set(['C', 'Bb'])).missing).toEqual([]);
    expect(songFit(sharp, new Set(['C'])).missing).toEqual([{ key: 'Bb', name: 'A#', learnable: true }]);
  });
  it('지금 칠 수 있는 곡: 모르는 코드 0개(코드 없는 곡 제외)', () => {
    const r = filterByKnown([ready, one, two, maj7, shifted, none], known, 'ready');
    expect(r.map((x) => x.song.id)).toEqual(['ready', 'shifted']);
  });
  it('1개만 더 배우면: 모르는 코드 정확히 1개, 그 코드 이름', () => {
    const r = filterByKnown([ready, one, two, maj7, shifted, none], known, 'one');
    expect(r.map((x) => [x.song.id, x.missing[0]!.name])).toEqual([['one', 'Dm'], ['maj7', 'Cmaj7']]);
  });
  it('쉬운 코드 보기를 켠 곡은 쉬운 코드로 판단(Cmaj7 → C)', () => {
    const r = filterByKnown([{ ...maj7, view: { transpose: 0, easy: true } }], known, 'ready');
    expect(r.map((x) => x.song.id)).toEqual(['maj7']);
  });
  it('전체: 그대로', () => {
    expect(filterByKnown([ready, none], known, 'all').map((x) => x.song.id)).toEqual(['ready', 'none']);
  });
  it('저장된 표기가 달라도(a#, bb) 같은 코드로', () => {
    expect(filterByKnown([sharp], ['c', 'a#'], 'ready').map((x) => x.song.id)).toEqual(['sharp']);
  });
});

describe('전환 연습 짝(코드 상세 → 이 코드로 전환 연습)', () => {
  it('추천 짝에 있으면 그 짝(누른 코드가 첫 코드)', () => {
    expect(drillPartner('Am')).toEqual(['Am', 'C']);
    expect(drillPartner('G7')).toEqual(['G7', 'C']);
    expect(drillPartner('D')).toEqual(['D', 'G']);
    expect(drillPartner('Em')).toEqual(['Em', 'C']);
  });
  it('없으면 C와(C면 Am)', () => {
    expect(drillPartner('Bb')).toEqual(['Bb', 'C']);
    expect(drillPartner('C')).toEqual(['C', 'Am']);
  });
});

describe('재작업 하3: 사전에 없는 코드(E7#9, C13, C7b9)', () => {
  const known = ['C', 'Am', 'F', 'G7'];
  const odd = song('odd', '[C]가 [E7#9]나');
  const odd2 = song('odd2', '[C]가 [Am]나 [C13]다 [Dm]라');
  const nc = song('nc', '[C]가 [N.C.]나 [Am]다');
  it('곡 코드 집합에 \'모르는 코드\'로 남음(배울 수 없음 표시)', () => {
    expect(songFit(odd, new Set(known)).missing).toEqual([{ key: '?E7#9', name: 'E7#9', learnable: false }]);
  });
  it('\'지금 칠 수 있는 곡\'에서 빠짐', () => {
    expect(filterByKnown([odd, odd2], known, 'ready')).toEqual([]);
  });
  it('\'1개만 더\'에서도 빠짐(남은 하나가 운지 사전에 없어 배울 수 없음). 모르는 코드 2개(C13+Dm)인 곡도 빠짐', () => {
    expect(filterByKnown([odd, odd2], known, 'one')).toEqual([]);
  });
  it('코드가 아닌 표기(N.C., x 등)는 집합에서 제외', () => {
    expect(songChordSet(nc)).toEqual(['C', 'Am']);
    expect(filterByKnown([nc], known, 'ready').map((x) => x.song.id)).toEqual(['nc']);
  });
});
