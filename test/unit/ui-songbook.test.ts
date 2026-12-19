// 5차 U4(개발팀 K): 기본 곡집 — 분류·난이도·사용 코드·출처, 라이브러리 필터 조합, 설정 토글, 가져오기 안내 화면.
// 곡은 모두 시험용 가짜 데이터(콘텐츠팀 곡 추가와 무관하게 돈다).
import { describe, it, expect } from 'vitest';
import { h, type VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { JSDOM } from 'jsdom';
import {
  bookInfo, buildBook, categoryOf, creditOf, filterBook, songChordNames, songLevel, CATEGORY_LABEL, LEVEL_LABEL, type BookSource,
} from '../../src/ui/songbook.ts';
import { builtinToSong, loadBuiltinSources } from '../../src/ui/builtin.ts';
import { LibraryScreen } from '../../src/ui/LibraryScreen.tsx';
import { SongScreen } from '../../src/ui/SongScreen.tsx';
import { SettingsScreen } from '../../src/ui/SettingsScreen.tsx';
import { ImportFailScreen, ShortcutGuide } from '../../src/ui/ImportScreens.tsx';
import { fail } from '../../src/import/index.ts';
import type { AppSettings, Song } from '../../src/store/types.ts';

const doc = (vnode: VNode<any>) => new JSDOM(`<body>${renderToString(vnode)}</body>`).window.document;
const noop = () => undefined;
const anoop = async () => undefined;
const STD: AppSettings = { tuning: 'standard', a4: 440, hand: 'right' };

const cho = (title: string, body: string, head: string[] = []) => [`{title: ${title}}`, ...head, '{time: 4/4}', '{tempo: 90}', '# 편곡: 시험용 가짜 편곡', body].join('\n') + '\n';

const SRC: BookSource[] = [
  { id: 'pd-1', title: '가짜 민요', license: 'public-domain', chordpro: cho('가짜 민요', '[C:4]가나다 [G7:4]라마바\n[C:4]사아자 [F:4]차카', ['{lyricist: 작자 미상 전래}', '{composer: 작자 미상 전래}']) },
  { id: 'pd-2', title: 'Fake Old Song', license: 'public-domain', chordpro: cho('Fake Old Song', '[G:4]la la [Em:4]la la\n[C:4]la [D7:4]la', ['{lyricist: Jane Fake (1780~1850)}', '{composer: 영국 전래 선율}']) },
  { id: 'or-1', title: '가짜 창작 쉬운 곡', license: 'original', chordpro: cho('가짜 창작 쉬운 곡', '[C:4]가나 [Am:4]다라\n[F:4]마바 [G7:4]사아', ['{lyricist: Claude(우쿨렐레 연습 앱 콘텐츠팀)}', '{composer: Claude(우쿨렐레 연습 앱 콘텐츠팀)}']) },
  { id: 'or-2', title: '가짜 창작 어려운 곡', license: 'original', chordpro: cho('가짜 창작 어려운 곡', '[Bb:4]가나 [E:4]다라\n[C:4]마바 [G:4]사아') },
  { id: 'pr-1', title: '가짜 4코드 진행', license: 'original', category: 'progression', chordpro: cho('가짜 4코드 진행', '[C:4] [G:4] [Am:4] [F:4]') },
];

describe('분류(category): 없으면 license로 추정', () => {
  it('public-domain → traditional, original → original, 지정값 우선', () => {
    expect(categoryOf({ license: 'public-domain' })).toBe('traditional');
    expect(categoryOf({ license: 'original' })).toBe('original');
    expect(categoryOf({ license: 'original', category: 'progression' })).toBe('progression');
    expect(categoryOf({ license: 'public-domain', category: 'original' })).toBe('original');
    // 알 수 없는 값은 license 추정
    expect(categoryOf({ license: 'original', category: 'x' as never })).toBe('original');
  });
  it('이름', () => {
    expect(CATEGORY_LABEL).toEqual({ traditional: '민요·옛 노래', original: '창작곡', progression: '코드 진행 연습' });
    expect(LEVEL_LABEL).toEqual({ easy: '쉬움', normal: '보통', hard: '어려움' });
  });
});

describe('사용 코드·난이도(chordDifficulty 자동)', () => {
  it('사용 코드: 등장 순, 박 표기 제거, 중복 제거', () => {
    expect(songChordNames(SRC[0]!.chordpro)).toEqual(['C', 'G7', 'F']);
    expect(songChordNames(SRC[4]!.chordpro)).toEqual(['C', 'G', 'Am', 'F']);
  });
  it('최고 난이도 ≤2 → 쉬움, 3 → 보통, 4 이상 → 어려움', () => {
    expect(songLevel(['C', 'G7', 'F'])).toBe('easy'); // 1·2·2
    expect(songLevel(['G', 'Em', 'C', 'D7'])).toBe('normal'); // Em·D7 = 3
    expect(songLevel(['Bb', 'C'])).toBe('hard'); // Bb = 4
    expect(songLevel(['E', 'C'])).toBe('hard'); // E = 5
  });
  it('쉬운 코드라도 6종 이상이면 보통', () => {
    expect(songLevel(['C', 'G7', 'Am', 'F', 'A7', 'Dm'])).toBe('normal');
    expect(songLevel(['C', 'G7', 'Am', 'F', 'A7'])).toBe('easy');
  });
  it('사전에 없는 코드는 난이도 계산에서 빼고, 코드가 없으면 쉬움', () => {
    expect(songLevel(['C', 'Xyz'])).toBe('easy');
    expect(songLevel([])).toBe('easy');
  });
});

describe('곡 출처·저작권', () => {
  it('만료곡: 작사·작곡 요약 + 판정, 상세에 편곡 주석', () => {
    const c = creditOf(SRC[1]!);
    expect(c.summary).toBe('작사 Jane Fake (1780~1850) · 작곡 영국 전래 선율 · 저작권 만료');
    expect(c.lyricist).toBe('Jane Fake (1780~1850)');
    expect(c.composer).toBe('영국 전래 선율');
    expect(c.basis).toContain('사후 70년');
    expect(c.notes).toEqual(['편곡: 시험용 가짜 편곡']);
  });
  it('작사·작곡이 같으면 한 번만', () => {
    expect(creditOf(SRC[0]!).summary).toBe('작사·작곡 작자 미상 전래 · 저작권 만료');
    expect(creditOf(SRC[2]!).summary).toBe('작사·작곡 Claude(우쿨렐레 연습 앱 콘텐츠팀) · AI 도구와 함께 만든 창작곡');
  });
  it('지시어가 없으면 license만', () => {
    expect(creditOf(SRC[3]!).summary).toBe('AI 도구와 함께 만든 창작곡');
    expect(creditOf(SRC[4]!).summary).toBe('코드 진행 연습곡 · AI 도구와 함께 만든 창작곡');
  });
});

const songs = SRC.map((b) => builtinToSong(b));
const book = buildBook(SRC);

describe('필터 조합: 분류 × 검색 × 내 코드', () => {
  const titles = (o: Parameters<typeof filterBook>[2]) => filterBook(songs, book, o).map((s) => s.title);
  it('분류만', () => {
    expect(titles({ category: 'traditional' })).toEqual(['가짜 민요', 'Fake Old Song']);
    expect(titles({ category: 'original' })).toEqual(['가짜 창작 쉬운 곡', '가짜 창작 어려운 곡']);
    expect(titles({ category: 'progression' })).toEqual(['가짜 4코드 진행']);
    expect(titles({ category: 'all' })).toHaveLength(5);
  });
  it('검색: 제목·작사·작곡(대소문자 무시) + 분류', () => {
    expect(titles({ q: 'fake' })).toEqual(['Fake Old Song']);
    expect(titles({ q: '전래' })).toEqual(['가짜 민요', 'Fake Old Song']);
    expect(titles({ q: '창작', category: 'progression' })).toEqual([]);
    expect(titles({ q: '진행', category: 'progression' })).toEqual(['가짜 4코드 진행']);
  });
  it('난이도 필터', () => {
    expect(titles({ level: 'hard' })).toEqual(['가짜 창작 어려운 곡']);
    expect(titles({ level: 'easy', category: 'original' })).toEqual(['가짜 창작 쉬운 곡']);
  });
  it('내 코드(지금 칠 수 있는 곡·1개만 더) + 분류 + 검색', () => {
    const known = ['C', 'G7', 'F', 'Am'];
    expect(titles({ known, knownMode: 'ready' })).toEqual(['가짜 민요', '가짜 창작 쉬운 곡']);
    expect(titles({ known, knownMode: 'ready', category: 'traditional' })).toEqual(['가짜 민요']);
    expect(titles({ known, knownMode: 'one' })).toEqual(['가짜 4코드 진행']); // G 하나만 모름
    expect(titles({ known, knownMode: 'ready', q: '쉬운' })).toEqual(['가짜 창작 쉬운 곡']);
  });
  it('가져온 곡(분류 없음)은 분류를 고르면 빠지고 전체에서는 보임', () => {
    const imp: Song = { ...songs[2]!, id: 'imp', title: '가져온 가짜', origin: { kind: 'import' } };
    expect(filterBook([imp, ...songs], book, { category: 'all' }).map((s) => s.id)).toContain('imp');
    expect(filterBook([imp, ...songs], book, { category: 'original' }).map((s) => s.id)).not.toContain('imp');
  });
});

describe('라이브러리 화면: 기본 곡집', () => {
  const lib = (extra: Record<string, unknown> = {}) => doc(h(LibraryScreen, {
    builtin: songs, imported: [], onOpen: noop, onImport: noop, onRename: anoop, onDelete: anoop, book, known: ['C'], ...extra,
  }));
  it('분류 칩(모든 분류 + 3분류, 곡 수 표시)', () => {
    const d = lib();
    const chips = [...d.querySelectorAll('[data-testid="category-filter"] button')];
    expect(chips.map((b) => b.textContent)).toEqual(['모든 분류 5', '민요·옛 노래 2', '창작곡 2', '코드 진행 연습 1']);
    expect(d.querySelector('[data-testid="category-filter"]')!.getAttribute('role')).toBe('radiogroup');
  });
  it('행에 난이도·코드 수·사용 코드', () => {
    const d = lib();
    const row = [...d.querySelectorAll('[data-testid="song-row"]')].find((r) => r.textContent!.includes('가짜 창작 어려운 곡'))!;
    expect(row.querySelector('[data-testid="song-level"]')!.textContent).toBe('어려움');
    expect(row.querySelector('[data-testid="song-level"]')!.getAttribute('data-level')).toBe('hard');
    expect(row.querySelector('[data-testid="song-chords"]')!.textContent).toBe('코드 4개 · B♭ E C G');
  });
  it('초기 분류 지정 → 그 분류만', () => {
    const d = lib({ initialCategory: 'progression' });
    expect([...d.querySelectorAll('[data-testid="song-title-cell"]')].map((e) => e.textContent)).toEqual(['가짜 4코드 진행']);
  });
  it('book이 없으면(이전 사용처) 분류 칩 없음', () => {
    expect(lib({ book: undefined }).querySelector('[data-testid="category-filter"]')).toBeNull();
  });
});

describe('곡 화면: 곡 출처·저작권 한 줄 + 펼치면 상세', () => {
  it('기본곡이면 한 줄 요약과 상세(작사·작곡·판정·편곡 주석)', () => {
    const d = doc(h(SongScreen, { song: songs[1]!, settings: STD, onBack: noop, onView: noop, onPractice: noop, credit: book.get('pd-2')!.credit }));
    const box = d.querySelector('[data-testid="song-credit"]')!;
    expect(box.tagName).toBe('DETAILS');
    expect(box.querySelector('summary')!.textContent).toContain('작사 Jane Fake (1780~1850) · 작곡 영국 전래 선율 · 저작권 만료');
    const detail = box.querySelector('[data-testid="song-credit-detail"]')!.textContent!;
    expect(detail).toContain('작사Jane Fake (1780~1850)');
    expect(detail).toContain('편곡: 시험용 가짜 편곡');
    expect(detail).not.toContain('앱 소스');
    const a = box.querySelector('[data-testid="licenses-link"]') as HTMLAnchorElement;
    expect(a.tagName).toBe('A');
    expect(a.getAttribute('href')).toBe('https://github.com/cjh870619-star/WassupUkulele/blob/main/src/builtin/LICENSES.md');
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toContain('noopener');
    expect(a.textContent).toContain('곡별 저작권 확인표');
  });
  it('credit이 없으면(가져온 곡) 표시 없음', () => {
    const d = doc(h(SongScreen, { song: songs[1]!, settings: STD, onBack: noop, onView: noop, onPractice: noop }));
    expect(d.querySelector('[data-testid="song-credit"]')).toBeNull();
  });
});

describe('설정 화면: 개인 가져오기 토글', () => {
  const base = { onSettings: noop, storeKind: 'indexeddb' as const, persist: null, calibration: undefined, calibrationCount: 0, onClearAll: anoop, onCalibrate: noop, onClearCalibrations: anoop, onRecordMode: noop, onLicenses: noop };
  it('기본 꺼짐 + 한 줄 설명', () => {
    const d = doc(h(SettingsScreen, { ...base, settings: STD }));
    const t = d.querySelector('[data-testid="set-personal-import"]')!;
    expect(t.getAttribute('role')).toBe('switch');
    expect(t.getAttribute('aria-checked')).toBe('false');
    expect(t.textContent).toContain('개인 가져오기(코드 사이트 악보 읽기)');
    expect(d.querySelector('[data-testid="personal-import-note"]')!.textContent).toBe('개인 연습용입니다. 가져온 악보는 이 기기 안에만 저장되며, 다른 사람과 공유하지 마세요.');
    expect(d.querySelector('[data-testid="retry-import"]')).toBeNull();
  });
  it('켜짐 + 막힌 가져오기가 있으면 [다시 가져오기]', () => {
    const d = doc(h(SettingsScreen, { ...base, settings: { ...STD, personalImport: true }, onRetryImport: noop }));
    expect(d.querySelector('[data-testid="set-personal-import"]')!.getAttribute('aria-checked')).toBe('true');
    expect(d.querySelector('[data-testid="retry-import"]')!.textContent).toContain('다시 가져오기');
  });
});

describe('가져오기 안내 화면', () => {
  it('personal-off 실패 → [설정 열기]', () => {
    const d = doc(h(ImportFailScreen, { failure: fail('personal-off'), onClose: noop, onOpenSettings: noop }));
    expect(d.querySelector('[data-testid="fail-banner"]')!.textContent).toContain('설정 → 개인 가져오기를 켜면 개인 연습용으로 가져올 수 있습니다.');
    expect(d.querySelector('[data-testid="fail-banner"]')!.textContent).toContain('코드 사이트 주소에서 보낸 글은 직접 선택한 글도 받지 않습니다.');
    expect(d.querySelector('[data-testid="fail-open-settings"]')!.textContent).toBe('설정 열기');
  });
  it('다른 실패에는 [설정 열기] 없음', () => {
    const d = doc(h(ImportFailScreen, { failure: fail('no-chords'), onClose: noop, onOpenSettings: noop }));
    expect(d.querySelector('[data-testid="fail-open-settings"]')).toBeNull();
  });
  it('단축어 안내: 꺼짐이면 화면 전체(붙여 넣을 코드 포함)에 사이트 이름·전용 코드 없음, 켜짐이면 개인용 코드와 문단', () => {
    (globalThis as { location?: unknown }).location ??= { origin: 'https://uke.example.invalid', pathname: '/app/' };
    const offDoc = doc(h(ShortcutGuide, { onClose: noop, personalImport: false }));
    expect(offDoc.querySelector('[data-testid="shortcut-code"]')!.textContent!).toContain("var APP_URL = 'https://uke.example.invalid/app/';");
    expect(offDoc.body.textContent!).not.toMatch(/코드툴|chordtool|songChordSource/i);
    expect(offDoc.body.innerHTML).not.toMatch(/코드툴|chordtool|songChordSource/i);
    expect(offDoc.querySelector('[data-testid="shortcut-personal"]')).toBeNull();
    const onDoc = doc(h(ShortcutGuide, { onClose: noop, personalImport: true }));
    expect(onDoc.querySelector('[data-testid="shortcut-personal"]')!.textContent).toContain('개인 가져오기를 켠 경우');
    const onCode = onDoc.querySelector('[data-testid="shortcut-code"]')!.textContent!;
    expect(onCode).toContain('songChordSource');
    expect(onCode).toContain("var APP_URL = 'https://uke.example.invalid/app/';");
  });
});

describe('실제 기본곡(콘텐츠팀 진행 중이어도)', () => {
  it('모든 기본곡에 분류·난이도·코드·출처 요약이 있음', () => {
    for (const b of loadBuiltinSources()) {
      const info = bookInfo(b);
      expect(['traditional', 'original', 'progression']).toContain(info.category);
      expect(['easy', 'normal', 'hard']).toContain(info.level);
      expect(info.chords.length).toBeGreaterThan(0);
      expect(info.credit.summary.length).toBeGreaterThan(0);
    }
  });
});

describe('40~60곡에서도 빠르게(시작 때 한 번 계산)', () => {
  it('실제 기본곡 × 반복으로 60곡: builtinToSong + buildBook 합계(측정값 출력)', () => {
    const src = loadBuiltinSources();
    const many = Array.from({ length: 60 }, (_, i) => ({ ...src[i % src.length]!, id: `x${i}` }));
    const t0 = performance.now();
    many.map((b) => builtinToSong(b));
    const t1 = performance.now();
    const b = buildBook(many);
    const t2 = performance.now();
    console.log(`[songbook] 실제 기본곡 ${src.length}곡 기준 60곡: 곡 변환 ${(t1 - t0).toFixed(1)}ms, 곡집 계산 ${(t2 - t1).toFixed(1)}ms`);
    expect(b.size).toBe(60);
    expect(t2 - t0).toBeLessThan(300); // Node 기준 여유 있게. 실측은 보고서에
  });
});
