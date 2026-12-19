// 4차 개발팀 I 화면 조립(정적 렌더): 연습 기록 화면, 코드 탭 할 줄 앎 표시·전환 연습 진입, 라이브러리 필터 칩.
import { describe, it, expect } from 'vitest';
import { h, type VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { JSDOM } from 'jsdom';
import { HistoryScreen } from '../../src/ui/HistoryScreen.tsx';
import { ChordListScreen, ChordDetailScreen, ChordRootScreen } from '../../src/ui/ChordsScreen.tsx';
import { LibraryScreen } from '../../src/ui/LibraryScreen.tsx';
import { fixedOffsetClock } from '../../src/ui/history-model.ts';
import type { AppSettings, PracticeSession, Song } from '../../src/store/types.ts';

const doc = (vnode: VNode<any>) => new JSDOM(`<body>${renderToString(vnode)}</body>`).window.document;
const STD: AppSettings = { tuning: 'standard', a4: 440, hand: 'right' };
const noop = () => undefined;
const anoop = async () => undefined;
const SEOUL = fixedOffsetClock(9 * 60);
const kst = (y: number, mo: number, d: number, h = 12, mi = 0) => Date.UTC(y, mo - 1, d, h - 9, mi);

function song(id: string, title: string, chordpro: string): Song {
  return { id, title, origin: { kind: 'import' }, chordpro, meta: { timeSig: '4/4', bpm: 80, strumPatternId: 'd4' }, view: { transpose: 0, easy: false }, updatedAt: 1 };
}

describe('연습 기록 화면', () => {
  it('기록 없음 → 빈 상태 안내', () => {
    const d = doc(h(HistoryScreen, { sessions: [], songs: [], clock: SEOUL, now: kst(2026, 12, 7), onBack: noop, onOpenSong: noop, onDelete: anoop }));
    expect(d.querySelector('[data-testid="history-empty"]')!.textContent).toContain('아직 연습 기록이 없습니다');
    expect(d.querySelector('[data-testid="history-streak"]')).toBeNull();
  });
  it('불러오는 중(null)', () => {
    const d = doc(h(HistoryScreen, { sessions: null, songs: [], clock: SEOUL, now: 0, onBack: noop, onOpenSong: noop, onDelete: anoop }));
    expect(d.querySelector('[data-testid="history-loading"]')).not.toBeNull();
  });
  it('주 연속·함께한 날·이번 주·7일 막대·목록·추정 안내', () => {
    const ev = (c: 'match' | 'mismatch') => ({ bar: 0, beat: 0, expected: 'F', chord: c, chordScore: 1, strings: ['ok', 'ok', 'ok', 'ok'] as ('ok')[], stringConf: [1, 1, 1, 1], onsetOffsetMs: 0, timing: 'ok' as const });
    const sessions: PracticeSession[] = [
      { id: 'a', songId: 's1', startedAt: kst(2026, 12, 7, 9), bpm: 60, calibrationId: 'c', tuning: 'standard', events: [ev('match'), ev('mismatch'), ev('mismatch'), ev('mismatch'), ev('match')], summary: { chordMatchRate: 0.4, timingOkRate: 1, mutedByString: [0, 2, 0, 0] } },
      { id: 'b', songId: 'drill:C|Am', kind: 'drill', durationSec: 120, startedAt: kst(2026, 12, 6, 9), bpm: 60, calibrationId: 'c', tuning: 'standard', events: [], summary: { chordMatchRate: 0, timingOkRate: 0, mutedByString: [0, 0, 0, 0] } },
    ];
    const d = doc(h(HistoryScreen, { sessions, songs: [song('s1', '아리랑', '[C]a')], clock: SEOUL, now: kst(2026, 12, 7, 20), onBack: noop, onOpenSong: noop, onOpenDrill: noop, onDelete: anoop }));
    expect(d.querySelector('[data-testid="history-streak"]')!.textContent).toContain('2주째'); // 12. 6.(일) 지난주, 12. 7.(월) 이번 주
    expect(d.querySelector('[data-testid="history-total"]')!.textContent).toBe('우쿨렐레와 함께한 날 총 2일 · 2026. 12. 6.부터');
    expect(d.querySelector('[data-testid="history-week"]')!.textContent).toContain('1일');
    expect(d.querySelectorAll('[data-testid="history-bars"] li')).toHaveLength(7);
    const titles = [...d.querySelectorAll('[data-testid="history-item"] .t')].map((e) => e.textContent);
    expect(titles).toEqual(['아리랑', '전환 연습 C↔Am']);
    expect(d.querySelector('[data-testid="history-weak-chords"]')!.textContent).toContain('F');
    expect(d.querySelector('[data-testid="history-weak-strings"]')!.textContent).toContain('C줄(3번)');
    expect(d.querySelector('[data-testid="history-estimate-note"]')!.textContent).toBe('이전 기록은 추정치 포함');
    expect(d.querySelectorAll('[data-testid="history-delete"]')).toHaveLength(2);
  });
});

describe('코드 탭: 할 줄 앎·전환 연습', () => {
  it('전환 연습 카드는 onDrill이 있을 때만, 목록 맨 위', () => {
    const base = { settings: STD, query: '', onQuery: noop, onRoot: noop, onChord: noop };
    expect(doc(h(ChordListScreen, base)).querySelector('[data-testid="drill-card"]')).toBeNull();
    const d = doc(h(ChordListScreen, { ...base, onDrill: noop }));
    const body = d.querySelector('.body')!;
    expect(body.firstElementChild!.getAttribute('data-testid')).toBe('drill-card');
    // 기존 기초 코드 카드 수(20)는 그대로
    expect(d.querySelectorAll('.ch-card')).toHaveLength(20);
  });
  it('할 줄 아는 코드 카드에 표시, 단계 일괄 표시 단추(다 알면 표시 글자)', () => {
    const d = doc(h(ChordListScreen, { settings: STD, query: '', onQuery: noop, onRoot: noop, onChord: noop, known: ['C', 'Am', 'F', 'G7', 'C7'], onKnownMany: noop }));
    expect(d.querySelector('[data-testid="chord-card-C"] .known-mark')).not.toBeNull();
    expect(d.querySelector('[data-testid="chord-card-G"] .known-mark')).toBeNull();
    expect(d.querySelector('[data-testid="stage-known-0"]')!.tagName).toBe('SPAN');
    expect(d.querySelector('[data-testid="stage-known-1"]')!.tagName).toBe('BUTTON');
    expect(d.querySelector('[data-testid="stage-known-1"]')!.textContent).toBe('이 단계 모두 할 줄 앎');
  });
  it('재작업 하6: 근음별 전체 목록에도 표시', () => {
    const d = doc(h(ChordRootScreen, { root: 'A', settings: STD, onRoot: noop, onChord: noop, onBack: noop, known: ['Am', 'A7'] }));
    expect(d.querySelector('[data-testid="chord-row-Am"] .known-mark')).not.toBeNull();
    expect(d.querySelector('[data-testid="chord-row-A7"] .known-mark')).not.toBeNull();
    expect(d.querySelector('[data-testid="chord-row-A"] .known-mark')).toBeNull();
  });
  it('검색 결과 줄에도 표시', () => {
    const d = doc(h(ChordListScreen, { settings: STD, query: 'am', onQuery: noop, onRoot: noop, onChord: noop, known: ['Am'], onKnownMany: noop }));
    expect(d.querySelector('[data-testid="chord-row-Am"] .known-mark')).not.toBeNull();
  });
  it('상세: 할 줄 앎 토글(별+글자, aria-pressed), 전환 연습 단추', () => {
    const p = { name: 'Am', shapeIndex: 0, settings: STD, backLabel: '코드', onShape: noop, onBack: noop, onCheck: noop };
    const off = doc(h(ChordDetailScreen, { ...p, known: false, onKnown: noop, onDrill: noop }));
    const t = off.querySelector('[data-testid="known-toggle"]')!;
    expect(t.getAttribute('aria-pressed')).toBe('false');
    expect(t.textContent).toContain('☆');
    expect(t.textContent).toContain('할 줄 앎');
    expect(off.querySelector('[data-testid="drill-from-chord"]')!.textContent).toContain('이 코드로 전환 연습');
    const on = doc(h(ChordDetailScreen, { ...p, known: true, onKnown: noop }));
    expect(on.querySelector('[data-testid="known-toggle"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(on.querySelector('[data-testid="known-toggle"]')!.textContent).toContain('★');
    expect(on.querySelector('[data-testid="drill-from-chord"]')).toBeNull();
    // 기존 시험이 기대하는 첫 단추(뒤로)는 그대로
    expect(on.querySelector('.appbar button')!.textContent).toBe('코드');
  });
});

describe('라이브러리: 연습 기록 단추·필터 칩', () => {
  const lib = (known: string[] | undefined, extra: Record<string, unknown> = {}) => doc(h(LibraryScreen, {
    builtin: [], imported: [song('a', '세 코드', '[C]가 [Am]나 [F]다'), song('b', '네 코드', '[C]가 [Am]나 [F]다 [Dm]라')],
    onOpen: noop, onImport: noop, onRename: anoop, onDelete: anoop, known, onHistory: noop, onChord: noop, ...extra,
  }));
  it('상단 연습 기록 단추', () => {
    expect(lib([]).querySelector('[data-testid="open-history"]')!.textContent).toContain('연습 기록');
  });
  it('할 줄 아는 코드 0개 → 칩 대신 안내', () => {
    const d = lib([]);
    expect(d.querySelector('[data-testid="known-filter"]')).toBeNull();
    expect(d.querySelector('[data-testid="known-hint"]')!.textContent).toBe('코드 탭에서 할 줄 아는 코드를 표시하세요');
  });
  it('칩 3개(전체 선택)', () => {
    const d = lib(['C', 'Am', 'F']);
    expect([...d.querySelectorAll('[data-testid="known-filter"] button')].map((b) => b.textContent)).toEqual(['모든 곡', '지금 칠 수 있는 곡', '1개만 더 배우면']);
    expect(d.querySelector('[data-testid="known-filter"] [aria-checked="true"]')!.textContent).toBe('모든 곡');
    // 재작업 하7: 곡 구분 세그먼트의 '전체'와 헷갈리지 않게 칩 줄에 이름
    expect(d.querySelector('[data-testid="known-filter-label"]')!.textContent).toBe('내 코드로 곡 찾기');
    expect(d.querySelector('[data-testid="known-filter"]')!.getAttribute('aria-label')).toBe('내 코드로 곡 찾기');
  });
  it('초기 필터 지정: 1개만 더 → 그 곡과 배울 코드 단추', () => {
    const d = lib(['C', 'Am', 'F'], { initialKnownFilter: 'one' });
    const rows = [...d.querySelectorAll('[data-testid="song-row"]')];
    expect(rows.map((r) => r.querySelector('[data-testid="song-title-cell"]')!.textContent)).toEqual(['네 코드']);
    expect(d.querySelector('[data-testid="learn-chord"]')!.textContent).toContain('Dm');
  });
  it('known prop이 없으면(이전 사용처) 칩·안내 모두 없음', () => {
    const d = lib(undefined);
    expect(d.querySelector('[data-testid="known-filter"]')).toBeNull();
    expect(d.querySelector('[data-testid="known-hint"]')).toBeNull();
  });
});
