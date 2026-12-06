// 코드 탭 화면 조립(개발팀 F, U5): 탭 순서, 아이콘, 목록·상세 정적 렌더(설명 문장 = G의 chordHowTo 출력 그대로).
import { describe, it, expect } from 'vitest';
import { h } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { JSDOM } from 'jsdom';
import { TABS, TabBar } from '../../src/ui/TabBar.tsx';
import { IconDefs } from '../../src/ui/Icons.tsx';
import { ChordListScreen, ChordDetailScreen, ChordRootScreen } from '../../src/ui/ChordsScreen.tsx';
import { chordHowTo } from '../../src/music/howto.ts';
import { bestShape, getShapes } from '../../src/music/index.ts';
import type { AppSettings } from '../../src/store/types.ts';

import type { VNode } from 'preact';
const doc = (vnode: VNode<any>) => new JSDOM(`<body>${renderToString(vnode)}</body>`).window.document;
const LOWG: AppSettings = { tuning: 'lowG', a4: 440, hand: 'right' };
const noop = () => undefined;

describe('하단 탭', () => {
  it('순서: 튜너 · 라이브러리 · 코드 · 설정', () => {
    expect(TABS.map((t) => t.id)).toEqual(['tuner', 'library', 'chords', 'settings']);
    expect(TABS.map((t) => t.label)).toEqual(['튜너', '라이브러리', '코드', '설정']);
    expect(TABS.find((t) => t.id === 'chords')!.icon).toBe('i-chord');
    const d = doc(h(TabBar, { tab: 'chords', onChange: noop }));
    const btns = [...d.querySelectorAll('button.tab')];
    expect(btns.map((b) => b.getAttribute('data-testid'))).toEqual(['tab-tuner', 'tab-library', 'tab-chords', 'tab-settings']);
    expect(d.querySelector('[data-testid="tab-chords"]')!.getAttribute('aria-current')).toBe('page');
  });
  it('i-chord 아이콘 심볼이 있다', () => {
    expect(doc(h(IconDefs, {})).querySelector('symbol#i-chord')).not.toBeNull();
  });
});

describe('코드 목록', () => {
  it('검색어 없음: 근음 칩 12개 + 기초 코드 20장(카드 aria-label 이름·난이도)', () => {
    const d = doc(h(ChordListScreen, { settings: LOWG, query: '', onQuery: noop, onRoot: noop, onChord: noop }));
    expect(d.querySelectorAll('.root-chip')).toHaveLength(12);
    expect(d.querySelectorAll('.ch-card')).toHaveLength(20);
    expect(d.querySelector('[data-testid="chord-card-C"]')!.getAttribute('aria-label')).toBe('C 코드, 난이도 아주 쉬움');
    expect(d.querySelector('.appbar .tag')!.textContent).toBe('로우G');
  });
  it('검색어 있음: 칩·기초 코드 숨기고 결과(찾은 코드 표시) / 없으면 빈 상태', () => {
    const d = doc(h(ChordListScreen, { settings: LOWG, query: 'db', onQuery: noop, onRoot: noop, onChord: noop }));
    expect(d.querySelectorAll('.ch-card')).toHaveLength(0);
    expect(d.querySelector('[data-testid="search-label"]')!.textContent).toBe('‘db’ → C♯ 코드 16개');
    expect(d.querySelectorAll('[data-testid="search-results"] li')).toHaveLength(16);
    expect(d.querySelector('[data-testid="search-results"] li .hit-tag')!.textContent).toBe('찾은 코드');
    const e = doc(h(ChordListScreen, { settings: LOWG, query: 'h7', onQuery: noop, onRoot: noop, onChord: noop }));
    expect(e.querySelector('[data-testid="search-empty"]')!.textContent).toContain('‘h7’에 맞는 코드가 없습니다');
    expect(e.querySelector('[data-testid="chord-search"]')!.getAttribute('maxlength')).toBe('20');
    const long = doc(h(ChordListScreen, { settings: LOWG, query: 'zzzzzzzzzzzzzzzzzzzz', onQuery: noop, onRoot: noop, onChord: noop }));
    expect(long.querySelector('[data-testid="search-empty"] .st-h')!.textContent).toBe('‘zzzzzzzzzzzz…’에 맞는 코드가 없습니다');
  });
});

describe('근음별 전체', () => {
  it('B♭ 16개, 선택 칩 aria-pressed', () => {
    const d = doc(h(ChordRootScreen, { root: 'Bb', settings: LOWG, onRoot: noop, onChord: noop, onBack: noop }));
    expect(d.querySelectorAll('[data-testid="root-list"] li')).toHaveLength(16);
    expect(d.querySelector('h1')!.textContent).toBe('B♭ 코드 16개');
    expect(d.querySelector('.root-chip[aria-pressed="true"]')!.textContent).toBe('B♭');
  });
});

describe('코드 상세', () => {
  it('C(로우G): 큰 운지 200, 잡는 순서 = chordHowTo 문장 그대로, 줄별 소리 4칸, 로우G 안내, 다른 운지 3개', () => {
    const d = doc(h(ChordDetailScreen, { name: 'C', shapeIndex: 0, settings: LOWG, backLabel: '코드', onShape: noop, onBack: noop, onCheck: noop }));
    const steps = [...d.querySelectorAll('[data-testid="howto-steps"] li')].map((li) => li.querySelector('.txt')!.textContent);
    expect(steps).toEqual(chordHowTo('C', bestShape('C')!, 'lowG').steps);
    expect(d.querySelector('[data-testid="chord-detail"] svg.dg')!.getAttribute('width')).toBe('200');
    expect(d.querySelectorAll('.str-notes > div')).toHaveLength(4);
    expect(d.querySelector('.lowg-note')!.textContent).toBe('로우G: G줄(4번) G는 한 옥타브 낮은 소리입니다.');
    expect(d.querySelectorAll('[data-testid="shape-seg"] button')).toHaveLength(3);
    expect(d.querySelector('[data-testid="check-start"]')!.textContent).toContain('잡고 쳐서 확인하기');
    expect([...d.querySelectorAll('.tone b')].map((b) => b.textContent)).toEqual(['C', 'E', 'G']);
  });
  it('다른 운지를 고르면 그림·설명이 그 운지로', () => {
    const d = doc(h(ChordDetailScreen, { name: 'C', shapeIndex: 1, settings: LOWG, backLabel: '코드', onShape: noop, onBack: noop, onCheck: noop }));
    const steps = [...d.querySelectorAll('[data-testid="howto-steps"] li .txt')].map((x) => x.textContent);
    expect(steps).toEqual(chordHowTo('C', getShapes('C')[1]!, 'lowG').steps);
    expect(d.querySelector('svg.dg text.bf')!.textContent).toBe('7fr');
  });
  it('왼손잡이: 줄별 소리 칸 순서 반전', () => {
    const d = doc(h(ChordDetailScreen, { name: 'C', shapeIndex: 0, settings: { ...LOWG, hand: 'left' }, backLabel: '코드', onShape: noop, onBack: noop, onCheck: noop }));
    expect([...d.querySelectorAll('.str-notes span')].map((s) => s.textContent)).toEqual(['근음', '3음', '근음', '5음']);
  });
  it('Bb 바레 태그, 표준 튜닝이면 로우G 안내 없음', () => {
    const d = doc(h(ChordDetailScreen, { name: 'Bb', shapeIndex: 0, settings: { ...LOWG, tuning: 'standard' }, backLabel: '아리랑', onShape: noop, onBack: noop, onCheck: noop }));
    expect([...d.querySelectorAll('.ch-head .tag')].map((t) => t.textContent)).toContain('바레');
    expect(d.querySelector('.lowg-note')).toBeNull();
    expect(d.querySelector('.appbar button')!.textContent).toBe('아리랑');
  });
});
