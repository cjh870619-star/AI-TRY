// 4차 U4 구간 선택(악보 화면): 마디 번호 계산, 시작·끝 마디 탭, 보기 설정 저장 형식
import { describe, it, expect } from 'vitest';
import { sheetBars, tapBar, viewRange, withRange } from '../../src/ui/song-view.ts';

const CP = [
  '{title: 가짜}',
  '[C:4]가나 [Am:2]다 [F:2]라',
  '{start_of_chorus}',
  '[G7:8]마바사',
  '{end_of_chorus}',
  '[C]아자',
  '{chorus}',
].join('\n');

describe('sheetBars', () => {
  it('마디별 코드(그 마디에서 시작하는 코드, 없으면 울리는 코드)와 부분별 마디 번호(후렴 반복 포함)', () => {
    const b = sheetBars(CP, '4/4');
    // 1 C | 2 Am F | 3-4 G7 | 5 C | 6-7 G7(후렴 반복)
    expect(b.barCount).toBe(7);
    expect(b.bars.map((x) => `${x.n}:${x.chords.join('·')}`)).toEqual(['1:C', '2:Am·F', '3:G7', '4:G7', '5:C', '6:G7', '7:G7']);
    expect(b.parts.get('1:0')).toEqual({ starts: [1], covers: [1] });
    expect(b.parts.get('1:2')).toEqual({ starts: [2], covers: [2] });
    expect(b.parts.get('3:0')).toEqual({ starts: [3, 6], covers: [3, 4, 6, 7] });
    expect(b.parts.get('5:0')).toEqual({ starts: [5], covers: [5] });
  });
  it('조옮김·쉬운 코드 뒤 이름으로 표시(♭·♯ 기호)', () => {
    const b = sheetBars('[Bb:4]가 [F#m:4]나', '4/4');
    expect(b.bars.map((x) => x.chords[0])).toEqual(['B♭', 'F♯m']);
  });
  it('3/4 박자: 한 마디 3박', () => {
    expect(sheetBars('[C:3]가 [G:6]나', '3/4').barCount).toBe(3);
  });
});

describe('구간 탭(시작 → 끝)', () => {
  it('첫 탭 = 시작(아직 저장 안 함), 두 번째 탭 = 끝 → 구간 확정, 거꾸로 누르면 바꿔서', () => {
    expect(tapBar(null, 3)).toEqual({ pending: 3, range: null });
    expect(tapBar(3, 5)).toEqual({ pending: null, range: [3, 5] });
    expect(tapBar(5, 2)).toEqual({ pending: null, range: [2, 5] });
    expect(tapBar(4, 4)).toEqual({ pending: null, range: [4, 4] });
  });
});

describe('보기 설정 저장', () => {
  it('withRange는 조옮김·쉬운 코드를 유지하고 range를 넣거나 지운다', () => {
    const v = withRange({ transpose: 2, easy: true }, [2, 3]);
    expect(v).toEqual({ transpose: 2, easy: true, range: [2, 3] });
    expect(withRange(v, null)).toEqual({ transpose: 2, easy: true });
    expect('range' in withRange(v, null)).toBe(false);
  });
  it('viewRange: 저장된 값 검사(곡 마디 수 안으로, 잘못된 값은 없음)', () => {
    expect(viewRange({ transpose: 0, easy: false }, 7)).toBeNull();
    expect(viewRange({ transpose: 0, easy: false, range: [2, 3] } as never, 7)).toEqual([2, 3]);
    expect(viewRange({ transpose: 0, easy: false, range: [6, 99] } as never, 7)).toEqual([6, 7]);
    expect(viewRange({ transpose: 0, easy: false, range: 'x' } as never, 7)).toBeNull();
  });
});
