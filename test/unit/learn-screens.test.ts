// 6차 U2(개발팀 M): 배우기 길 화면 조립(정적 렌더) — LearnCard, LearnPathScreen, NextSongLine, index.ts(LearnModule).
import { describe, it, expect } from 'vitest';
import { h, type VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { JSDOM } from 'jsdom';
import { builtinToSong, loadBuiltinSources } from '../../src/ui/builtin.ts';
import { buildBook } from '../../src/ui/songbook.ts';
import type { PracticeSession } from '../../src/store/types.ts';
import type { LearnInput, LearnModule } from '../../src/ui/learn/contract.ts';
import * as mod from '../../src/ui/learn/index.ts';
import { LearnCard } from '../../src/ui/learn/LearnCard.tsx';
import { LearnPathScreen } from '../../src/ui/learn/LearnPathScreen.tsx';
import { NextSongLine } from '../../src/ui/learn/NextSongLine.tsx';

const doc = (vnode: VNode<any>) => new JSDOM(`<body>${renderToString(vnode)}</body>`).window.document;
const noop = () => undefined;
const SOURCES = loadBuiltinSources();
const BOOK = buildBook(SOURCES);
const BUILTIN = SOURCES.map((b) => builtinToSong(b));
const sess = (songId: string, rate: number, startedAt = 1): PracticeSession => ({
  id: `${songId}-${startedAt}`, songId, startedAt, bpm: 80, calibrationId: 'c', tuning: 'standard', events: [],
  summary: { chordMatchRate: rate, timingOkRate: 1, mutedByString: [0, 0, 0, 0] },
});
const input = (known: string[], sessions: PracticeSession[] | null = [], extraPlayed: string[] = []): LearnInput =>
  ({ builtin: BUILTIN, book: BOOK, known, sessions, extraPlayed });
// 이모지(그림 문자) 검사: 화면 글자에 없어야 함
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F000}-\u{1F2FF}]/u;

describe('index.ts: LearnModule 내보내기', () => {
  it('LearnCard·LearnPathScreen·NextSongLine 세 컴포넌트', () => {
    const m: LearnModule = mod;
    expect(typeof m.LearnCard).toBe('function');
    expect(typeof m.LearnPathScreen).toBe('function');
    expect(typeof m.NextSongLine).toBe('function');
  });
});

describe('LearnCard(라이브러리 맨 위 요약)', () => {
  it('읽는 중(sessions null)이면 아무것도 그리지 않음', () => {
    expect(renderToString(h(LearnCard, { ...input([], null), onOpenSong: noop, onOpenPath: noop }))).toBe('');
  });
  it('새 사용자: 1단계, 다음 곡 Frère Jacques(learn1), 익힌 코드 0/2', () => {
    const d = doc(h(LearnCard, { ...input([]), onOpenSong: noop, onOpenPath: noop }));
    const card = d.querySelector('[data-testid="learn-card"]')!;
    expect(card.textContent).toContain('배우기 길 · 1단계 첫 두 코드');
    expect(card.textContent).toContain('익힌 코드 0/2');
    const next = d.querySelector('[data-testid="learn-next"]')!;
    expect(next.getAttribute('data-song-id')).toBe('pd-frere-jacques');
    expect(next.getAttribute('data-reason')).toBe('learn1');
    expect(next.textContent).toContain('Frère Jacques');
    expect(next.textContent).toContain('새 코드 C 하나만 배우면 칠 수 있습니다');
    expect(d.querySelector('[data-testid="learn-open"]')!.textContent).toContain('배우기 길 전체 보기');
    expect(EMOJI.test(card.textContent!)).toBe(false);
  });
  it('안내를 마친 직후(extraPlayed Hello, Ukulele): C·G7 익힘으로 보고 2단계, \'C 하나만 배우면\' 문구 없음', () => {
    const d = doc(h(LearnCard, { ...input([], [], ['original-hello-ukulele']), onOpenSong: noop, onOpenPath: noop }));
    const card = d.querySelector('[data-testid="learn-card"]')!;
    expect(card.textContent).toContain('배우기 길 · 2단계 기본 코드');
    expect(card.textContent).not.toContain('하나만 배우면');
    expect(card.textContent).not.toContain('1단계');
    const next = d.querySelector('[data-testid="learn-next"]')!;
    expect(next.getAttribute('data-song-id')).toBe('pd-frere-jacques');
    expect(next.getAttribute('data-reason')).toBe('ready');
    expect(next.textContent).toContain('할 줄 아는 코드로 칠 수 있습니다');
  });
  it('기록에 따라 바뀜: C·G7 + 트윙클 80% → 2단계, Auld Lang Syne(ready), 익힌 코드 1/3', () => {
    const d = doc(h(LearnCard, { ...input(['C', 'G7'], [sess('builtin-twinkle', 0.8)]), onOpenSong: noop, onOpenPath: noop }));
    expect(d.querySelector('[data-testid="learn-card"]')!.textContent).toContain('2단계 기본 코드');
    expect(d.querySelector('[data-testid="learn-card"]')!.textContent).toContain('익힌 코드 1/3');
    expect(d.querySelector('[data-testid="learn-next"]')!.getAttribute('data-song-id')).toBe('pd-auld-lang-syne');
    expect(d.querySelector('[data-testid="learn-next"]')!.getAttribute('data-reason')).toBe('ready');
  });
});

describe('LearnPathScreen(배우기 길 화면)', () => {
  const st = input(['Am'], [...['pd-frere-jacques', 'original-umbrella-three', 'original-hello-ukulele', 'builtin-mary-lamb', 'original-cat-nap', 'pd-row-row-row'].map((id, i) => sess(id, 0.9, i + 1)), sess('builtin-twinkle', 0.5, 10)]);
  const d = doc(h(LearnPathScreen, { ...st, onBack: noop, onOpenSong: noop, onChord: noop, onDrill: noop }));

  it('제목·소개·뒤로 라이브러리', () => {
    expect(d.querySelector('[data-testid="learn-screen"] h1')!.textContent).toBe('배우기 길');
    expect(d.querySelector('[data-testid="back"]')!.textContent).toContain('라이브러리');
    expect(d.querySelector('.lp-intro')!.textContent).toContain('할 줄 아는 코드와 연습 기록으로 다음 곡을 고릅니다');
  });
  it('단계 5개, 상태 마침/지금/표시 없음, 지금 단계만 펼침', () => {
    const stages = [1, 2, 3, 4, 5].map((n) => d.querySelector(`[data-testid="learn-stage-${n}"]`)!);
    expect(stages.map((s) => s.getAttribute('data-state'))).toEqual(['done', 'now', 'todo', 'todo', 'todo']);
    expect(stages.map((s) => s.hasAttribute('open'))).toEqual([false, true, false, false, false]);
    expect(stages[0]!.querySelector('summary')!.textContent).toContain('마침');
    expect(stages[1]!.querySelector('summary')!.textContent).toContain('지금 단계');
    expect(stages[1]!.querySelector('summary')!.textContent).toContain('F · Am · C7 · 곡 13');
  });
  it('2단계: 배우는 코드 칩(Am 앎), 추천 곡 표시, 연습함 표시, 보조 연습 3곡', () => {
    const s2 = d.querySelector('[data-testid="learn-stage-2"]')!;
    expect(s2.querySelector('[data-testid="learn-chord-Am"]')!.textContent).toContain('앎');
    expect(s2.querySelector('[data-testid="learn-chord-F"]')!.textContent).not.toContain('앎');
    const rec = s2.querySelector('.lp-song.rec')!;
    expect(rec.getAttribute('data-song-id')).toBe('pd-auld-lang-syne');
    expect(rec.textContent).toContain('다음 곡');
    const tw = s2.querySelector('[data-song-id="builtin-twinkle"]')!;
    expect(tw.textContent).toContain('연습함');
    expect(s2.querySelectorAll('.lp-support [data-testid="learn-song"]')).toHaveLength(3);
    expect(d.querySelector('[data-testid="learn-next"]')!.getAttribute('data-song-id')).toBe('pd-auld-lang-syne');
  });
  it('42곡 모두 화면에 한 번씩', () => {
    const ids = [...d.querySelectorAll('[data-testid="learn-song"]')].map((e) => e.getAttribute('data-song-id'));
    expect(ids).toHaveLength(42);
    expect(new Set(ids).size).toBe(42);
  });
  it('1단계 보조: 전환 연습 C ↔ G7(onDrill 있을 때만), 5단계 바레 안내', () => {
    expect(d.querySelector('[data-testid="learn-stage-1"] [data-testid="learn-drill"]')!.textContent).toContain('C ↔ G7');
    const d2 = doc(h(LearnPathScreen, { ...st, onBack: noop, onOpenSong: noop, onChord: noop }));
    expect(d2.querySelector('[data-testid="learn-drill"]')).toBeNull();
    expect(d.querySelector('[data-testid="learn-stage-5"] [data-testid="learn-barre"]')!.textContent).toContain('바레 코드가 나옵니다');
  });
  it('5단계 바레 안내 문구 = 실제 추천 규칙(4단계 코드를 다 익히고 1~4단계 곡을 쳐 본 뒤)', () => {
    const t = d.querySelector('[data-testid="learn-stage-5"] [data-testid="learn-barre"]')!.textContent!;
    expect(t).toContain('4단계까지의 코드를 모두 익히고');
    expect(t).toContain('1~4단계 곡을 쳐 본 뒤에');
    expect(t).not.toContain('4단계까지의 코드를 익히면 다음 곡으로 추천합니다');
  });
  it('4단계 D7·Gmaj7: 코드 상세의 \'바레\' 표시와 맞도록 짧은 바레 안내 한 줄(5단계 바레 코드와 구분)', () => {
    const note = d.querySelector('[data-testid="learn-stage-4"] [data-testid="learn-short-barre"]')!;
    expect(note.textContent).toContain('D7·Gmaj7');
    expect(note.textContent).toContain('짧은 바레');
    expect(d.querySelector('[data-testid="learn-stage-3"] [data-testid="learn-short-barre"]')).toBeNull();
  });
  it('읽는 중(null)이면 그리지 않음, 이모지 없음', () => {
    expect(renderToString(h(LearnPathScreen, { ...input([], null), onBack: noop, onOpenSong: noop, onChord: noop }))).toBe('');
    expect(EMOJI.test(d.body.textContent!)).toBe(false);
  });
});

describe('NextSongLine(연습 결과 화면 한 줄)', () => {
  it('방금 친 곡을 빼고 추천', () => {
    const d = doc(h(NextSongLine, { ...input(['C', 'G7'], [sess('pd-frere-jacques', 0.9)]), currentSongId: 'pd-frere-jacques', onOpenSong: noop }));
    const el = d.querySelector('[data-testid="next-song-line"]')!;
    expect(el.getAttribute('data-song-id')).toBe('original-umbrella-three');
    expect(el.getAttribute('data-reason')).toBe('ready');
    expect(el.textContent).toContain('다음 곡');
    expect(el.textContent).toContain('할 줄 아는 코드로 칠 수 있습니다');
  });
  it('읽는 중이면 그리지 않음', () => {
    expect(renderToString(h(NextSongLine, { ...input([], null), currentSongId: 'x', onOpenSong: noop }))).toBe('');
  });
});
