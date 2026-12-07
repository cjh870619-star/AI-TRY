// @vitest-environment jsdom
// 4차 U4 악보 화면 구간 선택: [구간] → 마디 번호 → 시작·끝 탭 → 보기 설정 저장, 강조, [구간 해제], 반주 바에 구간 전달
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { SongScreen } from '../../src/ui/SongScreen.tsx';
import type { Song } from '../../src/store/types.ts';

const base = (view: Song['view']): Song => ({
  id: 's1', title: '가짜 구간곡', origin: { kind: 'import' },
  chordpro: '{title: 가짜 구간곡}\n[C:4]가나 [Am:4]다라\n[F:4]마바 [G7:4]사아\n',
  meta: { timeSig: '4/4', bpm: 80, strumPatternId: 'basic44' },
  view, updatedAt: 0,
});

let root: HTMLDivElement;
let views: Song['view'][];
const q = (sel: string) => root.querySelector(sel) as HTMLElement | null;
const qa = (sel: string) => [...root.querySelectorAll(sel)] as HTMLElement[];
const tid = (id: string) => q(`[data-testid="${id}"]`);
const click = (el: Element | null) => act(() => { (el as HTMLElement).click(); });

async function mount(view: Song['view']) {
  await act(() => {
    render(h(SongScreen, {
      song: base(view), settings: { tuning: 'standard', a4: 440, hand: 'right' },
      onBack() {}, onPractice() {}, onView: (v: Song['view']) => { views.push(v); },
    }), root);
  });
}

beforeEach(() => { root = document.createElement('div'); document.body.appendChild(root); views = []; });
afterEach(() => { render(null, root); root.remove(); });

describe('악보 화면 구간 선택', () => {
  it('[구간] → 마디 번호 칸·악보 위 마디 번호, 시작 탭(저장 안 함) → 끝 탭 → 보기 설정에 range 저장', async () => {
    await mount({ transpose: 0, easy: false });
    expect(tid('range-panel')).toBeNull();
    expect(tid('range-btn')!.textContent).toContain('구간');
    await click(tid('range-btn'));
    expect(tid('range-panel')).not.toBeNull();
    expect(qa('[data-testid^="range-bar-"]').map((b) => b.textContent)).toEqual(['1C', '2Am', '3F', '4G7']);
    expect(qa('[data-testid=sheet] .rg-no').map((e) => e.textContent)).toEqual(['1', '2', '3', '4']);
    expect(tid('range-say')!.textContent).toContain('시작 마디');
    await click(tid('range-bar-2'));
    expect(views).toEqual([]);
    expect(tid('range-bar-2')!.getAttribute('aria-pressed')).toBe('true');
    expect(tid('range-say')!.textContent).toContain('끝 마디');
    await click(tid('range-bar-3'));
    expect(views).toEqual([{ transpose: 0, easy: false, range: [2, 3] }]);
    expect(tid('range-panel')).toBeNull(); // 확정하면 닫힘(3단계: 구간 → 시작 → 끝)
  });

  it('구간이 있으면 단추에 구간 표시, 악보 강조(그 마디 코드만), 반주 바에 구간 반복 표시, [구간 해제]', async () => {
    await mount({ transpose: 0, easy: false, range: [2, 3] });
    expect(tid('range-btn')!.textContent).toContain('2~3마디');
    expect(qa('[data-testid=sheet] .cw.rg-in b').map((b) => b.textContent)).toEqual(['Am', 'F']);
    expect(tid('pb-loop')!.textContent).toContain('2~3마디 반복');
    expect(tid('pb-sub')!.textContent).toContain('마디 2/4');
    await click(tid('range-clear'));
    expect(views).toEqual([{ transpose: 0, easy: false }]);
  });

  it('조옮김·쉬운 코드를 바꿔도 구간 유지', async () => {
    await mount({ transpose: 0, easy: false, range: [1, 2] });
    await click(q('[aria-label="반음 올리기"]'));
    await click(tid('easy-toggle'));
    expect(views).toEqual([{ transpose: 1, easy: false, range: [1, 2] }, { transpose: 0, easy: true, range: [1, 2] }]);
  });

  it('선택 중 [닫기]는 저장하지 않는다', async () => {
    await mount({ transpose: 0, easy: false });
    await click(tid('range-btn'));
    await click(tid('range-bar-4'));
    await click(tid('range-close'));
    expect(views).toEqual([]);
    expect(tid('range-panel')).toBeNull();
  });

  it('품질검수 하8(J 쪽): 뒤로 단추 글자를 바꿀 수 있다(기본 라이브러리, 기록에서 열면 App이 연습 기록을 넘김)', async () => {
    await mount({ transpose: 0, easy: false });
    expect(tid('back')!.textContent).toBe('라이브러리');
    await act(() => {
      render(h(SongScreen, { song: base({ transpose: 0, easy: false }), settings: { tuning: 'standard', a4: 440, hand: 'right' }, onBack() {}, onPractice() {}, onView() {}, backLabel: '연습 기록' }), root);
    });
    expect(tid('back')!.textContent).toBe('연습 기록');
  });
});

