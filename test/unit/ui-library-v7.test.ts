// 7차 D2-3(개발팀 Q): 라이브러리 순서(첫 화면에 곡이 보이게), 난이도 표시(판정 색 → 막대 3칸 + 글자), 배우기 카드 진행 막대,
// 곡 화면 '구간' 단추 머리말 이동. 기능·문구·data-testid는 그대로.
import { describe, it, expect } from 'vitest';
import { h, type VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { JSDOM } from 'jsdom';
import { buildBook, type BookSource } from '../../src/ui/songbook.ts';
import { builtinToSong, loadBuiltinSources } from '../../src/ui/builtin.ts';
import { LibraryScreen } from '../../src/ui/LibraryScreen.tsx';
import { SongScreen } from '../../src/ui/SongScreen.tsx';
import { LearnCard } from '../../src/ui/learn/LearnCard.tsx';
import type { AppSettings, Song } from '../../src/store/types.ts';

const doc = (vnode: VNode<any>) => new JSDOM(`<body>${renderToString(vnode)}</body>`).window.document;
const noop = () => undefined;
const anoop = async () => undefined;
const STD: AppSettings = { tuning: 'standard', a4: 440, hand: 'right' };
const cho = (title: string, body: string) => [`{title: ${title}}`, '{time: 4/4}', '{tempo: 90}', body].join('\n') + '\n';
const SRC: BookSource[] = [
  { id: 'pd-1', title: '쉬운 곡', license: 'public-domain', chordpro: cho('쉬운 곡', '[C:4]가나다 [G7:4]라마바') },
  { id: 'or-2', title: '어려운 곡', license: 'original', chordpro: cho('어려운 곡', '[Bb:4]가나 [E:4]다라\n[C:4]마바 [G:4]사아') },
];
const songs = SRC.map((b) => builtinToSong(b));
const book = buildBook(SRC);
const lib = (extra: Record<string, unknown> = {}) => doc(h(LibraryScreen, {
  builtin: songs, imported: [], onOpen: noop, onImport: noop, onRename: anoop, onDelete: anoop, book, ...extra,
}));
/** a가 문서 순서에서 b보다 앞인지 */
const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & 4);

describe('라이브러리 순서: 첫 화면에 곡이 보이게(진단 11)', () => {
  it('가져온 곡이 없을 때 빈 상태 안내는 기본곡 목록 아래', () => {
    const d = lib();
    const list = d.querySelector('[data-testid="list-builtin"]')!;
    const empty = d.querySelector('[data-testid="empty-imported"]')!;
    expect(list).toBeTruthy(); expect(empty).toBeTruthy();
    expect(before(list, empty)).toBe(true);
  });
  it('가져온 곡이 있으면 그 목록은 기본곡 위(내 곡 먼저)', () => {
    const imp: Song = { ...songs[0]!, id: 'imp', title: '가져온 곡 하나', origin: { kind: 'import' }, updatedAt: 1 } as Song;
    const d = lib({ imported: [imp] });
    expect(before(d.querySelector('[data-testid="list-imported"]')!, d.querySelector('[data-testid="list-builtin"]')!)).toBe(true);
  });
  it('가져온 곡만 보기에서는 빈 상태가 그대로 보임', () => {
    const d = new JSDOM(`<body>${renderToString(h(LibraryScreen, { builtin: songs, imported: [], onOpen: noop, onImport: noop, onRename: anoop, onDelete: anoop }))}</body>`).window.document;
    expect(d.querySelector('[data-testid="empty-imported"]')).toBeTruthy();
  });
  it('연습 기록은 한 줄 링크(아이콘·글자·화살표, 카드 아님)', () => {
    const d = lib({ onHistory: noop });
    const b = d.querySelector('[data-testid="open-history"]')!;
    expect(b.textContent).toBe('연습 기록');
    expect(b.classList.contains('lib-link')).toBe(true);
  });
  it('분류 칩은 가로로 넘기는 한 줄(sb-cats-scroll)', () => {
    const d = lib();
    expect(d.querySelector('[data-testid="category-filter"]')!.classList.contains('sb-scroll')).toBe(true);
  });
});

describe('난이도 표시: 판정 색이 아닌 중립 막대 3칸 + 글자(진단 3)', () => {
  const lvOf = (title: string) => [...lib().querySelectorAll('[data-testid="song-row"]')].find((r) => r.textContent!.includes(title))!.querySelector('[data-testid="song-level"]')!;
  it('쉬움 = 1칸, 어려움 = 3칸 채움, 글자 그대로', () => {
    const easy = lvOf('쉬운 곡'); const hard = lvOf('어려운 곡');
    expect(easy.textContent).toBe('쉬움'); expect(hard.textContent).toBe('어려움');
    expect(easy.querySelectorAll('.lv-bars > i')).toHaveLength(3);
    expect(easy.querySelectorAll('.lv-bars > i.on')).toHaveLength(1);
    expect(hard.querySelectorAll('.lv-bars > i.on')).toHaveLength(3);
    expect(easy.querySelector('.lv-bars')!.getAttribute('aria-hidden')).toBe('true');
  });
  it('판정 색 클래스(ok·unsure·bad, lv-easy 등)를 쓰지 않음', () => {
    const el = lvOf('어려운 곡');
    for (const c of ['ok', 'unsure', 'bad', 'lv-easy', 'lv-normal', 'lv-hard']) expect(el.classList.contains(c)).toBe(false);
    expect(el.getAttribute('data-level')).toBe('hard');
  });
});

describe('배우기 카드: 강조 테두리 대신 판 + 진행 막대', () => {
  const SOURCES = loadBuiltinSources();
  const input = { builtin: SOURCES.map((b) => builtinToSong(b)), book: buildBook(SOURCES), known: ['C'], sessions: [], extraPlayed: [] };
  it('진행 막대(장식, 읽기 프로그램에서 숨김)와 익힌 코드 글자', () => {
    const d = doc(h(LearnCard, { ...input, onOpenSong: noop, onOpenPath: noop }));
    const card = d.querySelector('[data-testid="learn-card"]')!;
    const bar = card.querySelector('.lp-prog')!;
    expect(bar.getAttribute('aria-hidden')).toBe('true');
    expect(card.textContent).toContain('익힌 코드');
    expect(card.querySelector('[data-testid="learn-open"]')).toBeTruthy();
  });
});

describe('곡 화면: 구간 단추는 머리말 오른쪽(시안)', () => {
  it('range-btn이 머리말(.appbar) 안, 뒤로 단추와 같은 줄', () => {
    const d = doc(h(SongScreen, { song: songs[0]!, settings: STD, onBack: noop, onView: noop, onPractice: noop }));
    const bar = d.querySelector('.appbar')!;
    expect(bar.querySelector('[data-testid="back"]')).toBeTruthy();
    expect(bar.querySelector('[data-testid="range-btn"]')!.textContent).toBe('구간');
  });
  it('구간이 있으면 머리말 단추에 구간 표시, 해제 단추는 본문', () => {
    const s = { ...songs[0]!, view: { transpose: 0, easy: false, range: [1, 2] } } as Song;
    const d = doc(h(SongScreen, { song: s, settings: STD, onBack: noop, onView: noop, onPractice: noop }));
    expect(d.querySelector('.appbar [data-testid="range-btn"]')!.textContent).toMatch(/^구간 /);
    expect(d.querySelector('.body [data-testid="range-clear"]')).toBeTruthy();
  });
});
