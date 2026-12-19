/**
 * 라이브러리(시안 3·13): 제목 검색, 전체/기본곡/가져온 곡, 이름 바꾸기, 삭제 확인 1회, 빈 상태.
 * 4차(개발팀 I): 상단 [연습 기록] 단추, 할 줄 아는 코드 필터 칩(전체 / 지금 칠 수 있는 곡 / 1개만 더 배우면).
 * 5차(개발팀 K): 기본 곡집 — 분류 칩(민요·옛 노래 / 창작곡 / 코드 진행 연습), 행마다 난이도·코드 수·사용 코드,
 *   검색은 기본곡의 가수·작사·작곡까지. 분류·검색·내 코드 필터는 함께 걸린다(./songbook.ts filterBook).
 */
import { currentPlatform, sendSheetHowTo } from './device.ts';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Song } from '../store/types.ts';
import { Banner, ChordText, Dialog, Seg } from './Common.tsx';
import { Icon } from './Icons.tsx';
import { displayChord } from './song-view.ts';
import { guessKey, chordsOf, parseChordPro } from '../music/index.ts';
import { filterByKnown, type KnownFilter } from './known-chords.ts';
import { CATEGORIES, CATEGORY_LABEL, filterBook, LEVEL_LABEL, type BookInfo, type SongCategory, type SongLevel } from './songbook.ts';
import './songbook.css';
import { KeepParens } from './learn/parts.tsx';

/** 7차: 난이도 = 중립 막대 3칸(채운 칸 수) + 글자. 판정 색(맞음·높낮음·틀림)을 쓰지 않음(진단 3) */
const LEVEL_BARS: Readonly<Record<SongLevel, number>> = { easy: 1, normal: 2, hard: 3 };
export function LevelBars({ level }: { level: SongLevel }) {
  const n = LEVEL_BARS[level];
  return <span class="lv-bars" aria-hidden="true">{[1, 2, 3].map((i) => <i key={i} class={i <= n ? 'on' : undefined} />)}</span>;
}

/** 행에 보일 사용 코드 최대 수(넘으면 '…') */
const CHORDS_SHOWN = 6;

type Filter = 'all' | 'builtin' | 'import';

export function filterSongs(songs: Song[], q: string, f: Filter): Song[] {
  const needle = q.trim().toLowerCase();
  return songs.filter((s) => (f === 'all' || s.origin.kind === f) && (!needle || s.title.toLowerCase().includes(needle)));
}

function keyOf(s: Song): string {
  return s.meta.key ?? guessKey(chordsOf(parseChordPro(s.chordpro).doc)) ?? '–';
}

function subOf(s: Song): string {
  if (s.origin.kind === 'builtin') return `${s.origin.license === 'public-domain' ? '저작권 만료곡' : s.origin.license === 'original' ? '창작곡' : '기본곡'}, ${s.meta.timeSig}박자, ${s.meta.bpm} BPM`;
  const src = s.origin.site === 'catalog' ? '곡 받기에서 받음' : s.origin.site === 'chordtool' ? '코드툴에서 가져옴' : s.origin.url ? '다른 사이트에서 가져옴' : '직접 붙여넣음';
  return [s.artist, src].filter(Boolean).join(', ');
}

export function LibraryScreen({ builtin, imported, onOpen, onImport, onRename, onDelete, banner, known, onHistory, onCatalog, onChord, initialKnownFilter, book, initialCategory, todayText, onLessons, onTips, onStages }: {
  builtin: Song[]; imported: Song[];
  onOpen: (s: Song) => void; onImport: () => void;
  onRename: (s: Song, title: string) => Promise<void>; onDelete: (s: Song) => Promise<void>;
  banner?: preact.ComponentChildren;
  /** 할 줄 아는 코드(정규화 키). undefined면 필터 칩·안내를 그리지 않음 */
  known?: string[];
  onHistory?: () => void;
  /** 추천안 1차: 오늘의 연습(예: '오늘 7/10분 · 3주째') — 연습 기록 단추 아래 작은 글씨 */
  todayText?: string;
  /** 추천안 1차: 강사용 수업 묶음 */
  onLessons?: () => void;
  /** 12. 19. 알아두기(스트로크 연주법·우쿨렐레 기초) */
  onTips?: () => void;
  /** 리텐션 1차 ⑦: 공연 일정 */
  onStages?: () => void;
  /** 무료판 D8: 곡 받기 화면 열기 */
  onCatalog?: () => void;
  /** '1개만 더 배우면'의 배울 코드 단추 → 코드 상세 */
  onChord?: (name: string) => void;
  initialKnownFilter?: KnownFilter;
  /** 5차: 기본곡 곡집 정보(id별). 없으면 분류 칩·난이도 표시를 그리지 않음 */
  book?: ReadonlyMap<string, BookInfo>;
  initialCategory?: 'all' | SongCategory;
}) {
  const [cat, setCat] = useState<'all' | SongCategory>(initialCategory ?? 'all');
  const [q, setQ] = useState('');
  const [f, setF] = useState<Filter>('all');
  // 가져온 곡을 모두 지우면 곡 구분이 숨으므로 '전체'로 되돌림
  useEffect(() => { if (imported.length === 0 && f !== 'all') setF('all'); }, [imported.length, f]);
  const [kf, setKf] = useState<KnownFilter>(initialKnownFilter ?? 'all');
  const hasKnown = !!known && known.length > 0;
  const mode: KnownFilter = hasKnown ? kf : 'all';
  // 곡별 '모르는 코드'(화면에 보이는 코드 기준). 전체 모드에서는 계산하지 않음
  const fit = useMemo(() => {
    if (mode === 'all') return null;
    const m = new Map<string, { name: string }[]>();
    for (const x of filterByKnown([...imported, ...builtin], known!, mode)) m.set(x.song.id, x.missing);
    return m;
  }, [mode, known, imported, builtin]);
  const pass = (list: Song[]) => (fit ? list.filter((s) => fit.has(s.id)) : list);
  const [menu, setMenu] = useState<Song | null>(null);
  const [renaming, setRenaming] = useState<Song | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [deleting, setDeleting] = useState<Song | null>(null);

  const category = book ? cat : 'all';
  // 분류를 고르면 가져온 곡(분류 없음)은 보이지 않는다
  const imp = category === 'all' ? pass(filterSongs([...imported].sort((a, b) => b.updatedAt - a.updatedAt), q, f)) : [];
  const bi = pass(book ? filterBook(builtin, book, { q, category }) : filterSongs(builtin, q, f));
  const catCount = useMemo(() => {
    const n: Record<SongCategory, number> = { traditional: 0, original: 0, progression: 0 };
    if (book) for (const s of builtin) { const c = book.get(s.id)?.category; if (c) n[c]++; }
    return n;
  }, [book, builtin]);
  const searching = q.trim() !== '';

  const row = (s: Song) => {
    const learn = mode === 'one' ? fit?.get(s.id)?.[0] : undefined;
    const info = s.origin.kind === 'builtin' ? book?.get(s.id) : undefined;
    return (
    <li class="row" key={s.id} data-testid="song-row" data-kind={s.origin.kind}>
      <button type="button" class="row-main" onClick={() => onOpen(s)}>
        <span class="key" aria-label={`키 ${keyOf(s)}`}><ChordText display={displayChord(keyOf(s))} /></span>
        {info ? (
          <span class="grow">
            <span class="t-line"><span class="t" data-testid="song-title-cell"><KeepParens text={s.title} /></span>
              <span class="lv" data-testid="song-level" data-level={info.level}><LevelBars level={info.level} />{LEVEL_LABEL[info.level]}</span></span>
            <span class="s">{`${CATEGORY_LABEL[info.category]} · ${s.meta.timeSig}박자 · ${s.meta.bpm} BPM`}</span>
            <span class="s sb-chords num" data-testid="song-chords">{`코드 ${info.chords.length}개 · ${info.chords.slice(0, CHORDS_SHOWN).map(displayChord).join(' ')}${info.chords.length > CHORDS_SHOWN ? ' …' : ''}`}</span>
          </span>
        ) : (
          <span class="grow"><span class="t" data-testid="song-title-cell">{s.title}</span><span class="s">{subOf(s)}</span></span>
        )}
      </button>
      {learn ? (
        onChord ? (
          <button type="button" class="learn-chord" data-testid="learn-chord" aria-label={`배울 코드 ${displayChord(learn.name)} 잡는 법 보기`} onClick={() => onChord(learn.name)}>
            <small>배울 코드</small><ChordText display={displayChord(learn.name)} />
          </button>
        ) : <span class="learn-chord" data-testid="learn-chord"><small>배울 코드</small><ChordText display={displayChord(learn.name)} /></span>
      ) : null}
      {s.origin.kind === 'import' ? (
        <button type="button" class="btn icon ghost" aria-label={`${s.title} 더 보기`} data-testid="row-more" onClick={() => setMenu(s)}><Icon id="i-more" /></button>
      ) : null}
    </li>
    );
  };

  return (
    <div class="screen" data-testid="library-screen">
      <header class="appbar">
        <h1>라이브러리</h1>
        <button type="button" class="btn primary" data-testid="open-import" onClick={onImport}><Icon id="i-import" />가져오기</button>
      </header>
      <div class="body">
        {banner}
        {/* 12. 19. 전 화면 점검: 연습 기록은 첫 줄 전체 폭(오늘 글 포함), 나머지는 2열 가로 칸 */}
        {onHistory || onCatalog || onTips ? (
          <nav class="lib-links" aria-label="바로가기">
            {onHistory ? (
              <button type="button" class="lib-link wide" data-testid="open-history" onClick={onHistory}>
                <Icon id="i-wait" />
                <span class="lib-link-t">연습 기록</span>
                {todayText ? <span class="lib-today" data-testid="lib-today">{todayText}</span> : null}
                <Icon id="i-chev" class="chev" />
              </button>
            ) : null}
            {onCatalog ? (
              <button type="button" class="lib-link" data-testid="open-catalog" onClick={onCatalog}>
                <Icon id="i-down" /><span class="lib-link-t">곡 받기</span><Icon id="i-chev" class="chev" />
              </button>
            ) : null}
            {onLessons ? (
              <button type="button" class="lib-link" data-testid="open-lessons" onClick={onLessons}>
                <Icon id="i-text" /><span class="lib-link-t">수업 묶음</span><Icon id="i-chev" class="chev" />
              </button>
            ) : null}
            {onStages ? (
              <button type="button" class="lib-link" data-testid="open-stages" onClick={onStages}>
                <Icon id="i-mic" /><span class="lib-link-t">공연 일정</span><Icon id="i-chev" class="chev" />
              </button>
            ) : null}
            {onTips ? (
              <button type="button" class="lib-link" data-testid="open-tips" onClick={onTips}>
                <Icon id="i-help" /><span class="lib-link-t">알아두기</span><Icon id="i-chev" class="chev" />
              </button>
            ) : null}
          </nav>
        ) : todayText ? <p class="lib-today" data-testid="lib-today">{todayText}</p> : null}
        <label class="search">
          <Icon id="i-search" />
          <input type="search" placeholder={book ? '제목·작사·작곡으로 찾기' : '제목으로 찾기'} aria-label={book ? '제목·작사·작곡으로 찾기' : '제목으로 찾기'} value={q} data-testid="search"
            onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        </label>
        {/* 디자인 개선(12. 18.): 가져온 곡이 없으면 곡 구분은 고를 것이 없으므로 숨겨 첫 곡을 위로 올림 */}
        {imported.length > 0 ? <Seg label="곡 구분" value={f} onChange={(v) => { setF(v); if (v === 'import') setCat('all'); }} testid="filter"
          options={[{ value: 'all', label: '전체' }, { value: 'builtin', label: '기본곡' }, { value: 'import', label: '가져온 곡' }]} /> : null}
        {book && f !== 'import' ? (
          <div class="known-filter-box">
            <div class="known-filter-label sr-only" id="category-filter-label">기본 곡집 분류</div>
            <div class="known-chips sb-cats sb-scroll" role="radiogroup" aria-labelledby="category-filter-label" data-testid="category-filter">
              {(['all', ...CATEGORIES] as const).map((v) => (
                <button type="button" role="radio" key={v} aria-checked={category === v} class="known-chip" data-category={v} onClick={() => setCat(v)}>
                  {v === 'all' ? '모든 분류' : CATEGORY_LABEL[v]} <span class="num sb-n">{v === 'all' ? builtin.length : catCount[v]}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {known ? (hasKnown ? (
          <div class="known-filter-box">
            <div class="known-filter-label" id="known-filter-label" data-testid="known-filter-label">내 코드로 곡 찾기</div>
            <div class="known-chips" role="radiogroup" aria-label="내 코드로 곡 찾기" data-testid="known-filter">
              {([['all', '모든 곡'], ['ready', '지금 칠 수 있는 곡'], ['one', '1개만 더 배우면']] as const).map(([v, label]) => (
                <button type="button" role="radio" key={v} aria-checked={kf === v} class="known-chip" onClick={() => setKf(v)}>{label}</button>
              ))}
            </div>
          </div>
        ) : banner ? null : <p class="known-hint" data-testid="known-hint">코드 탭에서 할 줄 아는 코드를 표시하세요</p>) : null}
        {mode !== 'all' && !searching && imp.length === 0 && bi.length === 0 ? (
          <p class="empty-search" data-testid="known-none">{mode === 'ready' ? '할 줄 아는 코드로만 칠 수 있는 곡이 아직 없습니다' : '코드 1개만 더 배우면 되는 곡이 없습니다'}</p>
        ) : null}

        {category !== 'all' && !searching && mode === 'all' && bi.length === 0 ? (
          <p class="empty-search" data-testid="category-none">'{CATEGORY_LABEL[category]}' 분류의 곡이 아직 없습니다</p>
        ) : null}

        {searching && imp.length === 0 && bi.length === 0 ? (
          <p class="empty-search" data-testid="no-result">'{q.trim()}' 제목의 곡이 없습니다</p>
        ) : null}

        {/* 7차(진단 11): 가져온 곡이 있으면 기본곡 위, 없을 때의 빈 상태 안내는 기본곡 목록 아래(첫 화면에 곡이 보이게) */}
        {f !== 'builtin' && category === 'all' && imported.length > 0 && imp.length ? (
          <>
            <div class="group-label">가져온 곡</div>
            <ul class="list" data-testid="list-imported">{imp.map(row)}</ul>
          </>
        ) : null}

        {f !== 'import' && bi.length ? (
          <>
            {/* 12. 19.: 가져온 곡이 없으면 분류 칩에 곡 수가 이미 있으므로 묶음 이름을 생략(첫 화면에 곡이 보이게) */}
            {imported.length > 0 ? <div class="group-label">{category === 'all' ? '기본곡' : `기본곡 · ${CATEGORY_LABEL[category]}`} <span class="num sb-n">{bi.length}곡</span></div> : null}
            <ul class="list" data-testid="list-builtin">{bi.map(row)}</ul>
          </>
        ) : null}
        {f !== 'builtin' && category === 'all' && mode === 'all' && imported.length === 0 ? (
          <>
            <div class="group-label">가져온 곡</div>
            <div class="state" data-testid="empty-imported">
              <div class="st-h"><Icon id="i-library" />아직 가져온 곡이 없습니다</div>
              <p>{sendSheetHowTo(currentPlatform())}</p>
              <div class="btns">
                <button type="button" class="btn primary" onClick={onImport}><Icon id="i-import" />가져오기</button>
                {onCatalog ? <button type="button" class="btn" data-testid="empty-catalog" onClick={onCatalog}><Icon id="i-down" />곡 받기</button> : null}
                {f === 'import' ? <button type="button" class="btn" onClick={() => setF('builtin')}>기본곡 보기</button> : null}
              </div>
            </div>
          </>
        ) : null}
      </div>

      {menu ? (
        <Dialog title={menu.title} onClose={() => setMenu(null)} testid="row-menu">
          <button type="button" class="btn block" onClick={() => { setRenaming(menu); setNewTitle(menu.title); setMenu(null); }}>이름 바꾸기</button>
          <button type="button" class="btn danger block" onClick={() => { setDeleting(menu); setMenu(null); }}>삭제</button>
          <button type="button" class="btn ghost block" onClick={() => setMenu(null)}>닫기</button>
        </Dialog>
      ) : null}

      {renaming ? (
        <Dialog title="이름 바꾸기" onClose={() => setRenaming(null)} testid="rename-dialog">
          <form class="dlg-form" onSubmit={async (e) => {
            e.preventDefault();
            const t = newTitle.trim();
            if (!t) return;
            await onRename(renaming, t.slice(0, 300));
            setRenaming(null);
          }}>
            <input class="text-in" value={newTitle} maxLength={300} aria-label="새 제목" data-testid="rename-input"
              onInput={(e) => setNewTitle((e.target as HTMLInputElement).value)} />
            <div class="btns2">
              <button type="submit" class="btn primary" disabled={!newTitle.trim()}>저장</button>
              <button type="button" class="btn" onClick={() => setRenaming(null)}>취소</button>
            </div>
          </form>
        </Dialog>
      ) : null}

      {deleting ? (
        <Dialog title="곡 지우기" onClose={() => setDeleting(null)} testid="delete-dialog">
          <Banner kind="unsure" title={`'${deleting.title}'를 지울까요?`}>연습 기록도 함께 지워집니다.</Banner>
          <div class="btns2">
            <button type="button" class="btn danger" data-testid="confirm-delete" onClick={async () => { await onDelete(deleting); setDeleting(null); }}>지우기</button>
            <button type="button" class="btn" onClick={() => setDeleting(null)}>취소</button>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}
