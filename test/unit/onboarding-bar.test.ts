// @vitest-environment jsdom
// 6차 재작업(검토 90_review_v6 지적 1·7): 안내 막대 — 줄 선택 라디오 키보드 조작(roving tabindex·화살표), 4단계 재생 뒤 한 줄 완료 안내
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { OnboardingBar, type BarMode } from '../../src/ui/onboarding/OnboardingBar.tsx';
import type { Tuning } from '../../src/store/types.ts';

let root: HTMLDivElement;
beforeEach(() => { root = document.createElement('div'); document.body.appendChild(root); });
afterEach(() => { render(null, root); root.remove(); });

const noop = () => undefined;
const strings = [{ number: 4, name: 'G' }, { number: 3, name: 'C' }, { number: 2, name: 'E' }, { number: 1, name: 'A' }];

function mount(mode: BarMode, opts: { tuning?: Tuning; played?: boolean; onTuning?: (t: Tuning) => void; onFinish?: () => void } = {}) {
  act(() => {
    render(h(OnboardingBar, {
      mode, tuning: opts.tuning ?? 'standard', strings, inTune: new Set<number>(), played: opts.played,
      onTuning: opts.onTuning ?? noop, onNext: noop, onFinish: opts.onFinish ?? noop, onSkip: noop, onResume: noop, onCloseOff: noop,
    }), root);
  });
}
const q = (sel: string) => root.querySelector(sel) as HTMLElement | null;

describe('지적 7: 줄 선택 라디오 키보드', () => {
  it('선택된 항목만 Tab 대상(tabIndex 0), 나머지 -1', () => {
    mount({ kind: 'step', guide: { step: 1 } }, { tuning: 'standard' });
    expect(q('[data-testid=ob-tuning-standard]')!.tabIndex).toBe(0);
    expect(q('[data-testid=ob-tuning-lowG]')!.tabIndex).toBe(-1);
    mount({ kind: 'step', guide: { step: 1 } }, { tuning: 'lowG' });
    expect(q('[data-testid=ob-tuning-standard]')!.tabIndex).toBe(-1);
    expect(q('[data-testid=ob-tuning-lowG]')!.tabIndex).toBe(0);
  });
  it('화살표 키로 선택 이동(onTuning 호출), 다른 키는 무시', () => {
    const got: Tuning[] = [];
    mount({ kind: 'step', guide: { step: 1 } }, { tuning: 'standard', onTuning: (t) => got.push(t) });
    const std = q('[data-testid=ob-tuning-standard]')!;
    act(() => { std.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); });
    act(() => { std.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true })); });
    expect(got).toEqual(['lowG']);
    expect(document.activeElement).toBe(q('[data-testid=ob-tuning-lowG]'));
  });
});

describe('지적 1: 4단계 재생 뒤 완료 안내 한 줄(화면 위에 붙음)', () => {
  it('재생 전: 기존 4단계 막대(재생 안내 + 안내 마치기)', () => {
    mount({ kind: 'step', guide: { step: 4 } });
    expect(q('[data-testid=ob-bar]')!.getAttribute('data-played')).toBeNull();
    expect(q('[data-testid=ob-bar]')!.classList.contains('ob-stick')).toBe(false);
    expect(q('[data-testid=ob-bar]')!.textContent).toContain('재생 단추를 누르고');
  });
  it('재생 뒤: 한 줄 완료 안내 + [안내 마치기], ob-stick(상단 붙임), 진행 막대·끝내기 없음', () => {
    let done = 0;
    mount({ kind: 'step', guide: { step: 4 } }, { played: true, onFinish: () => { done++; } });
    const bar = q('[data-testid=ob-bar]')!;
    expect(bar.getAttribute('data-played')).toBe('1');
    expect(bar.classList.contains('ob-stick')).toBe(true);
    expect(bar.textContent).toContain('첫 곡까지 마쳤습니다');
    expect(q('[data-testid=ob-skip]')).toBeNull();
    expect(q('.ob-prog')).toBeNull();
    act(() => { q('[data-testid=ob-finish]')!.click(); });
    expect(done).toBe(1);
  });
  it('다른 단계에서는 played가 있어도 영향 없음', () => {
    mount({ kind: 'step', guide: { step: 2 } }, { played: true });
    expect(q('[data-testid=ob-bar]')!.getAttribute('data-step')).toBe('2');
    expect(q('[data-testid=ob-bar]')!.classList.contains('ob-stick')).toBe(false);
  });
});
