/**
 * 라이브러리(시안 3·13): 제목 검색, 전체/기본곡/가져온 곡, 이름 바꾸기, 삭제 확인 1회, 빈 상태.
 * 4차(개발팀 I): 상단 [연습 기록] 단추, 할 줄 아는 코드 필터 칩(전체 / 지금 칠 수 있는 곡 / 1개만 더 배우면).
 */
import { useMemo, useState } from 'preact/hooks';
import type { Song } from '../store/types.ts';
import { Banner, ChordText, Dialog, Seg } from './Common.tsx';
import { Icon } from './Icons.tsx';
import { displayChord } from './song-view.ts';
import { guessKey, chordsOf, parseChordPro } from '../music/index.ts';
import { filterByKnown, type KnownFilter } from './known-chords.ts';

type Filter = 'all' | 'builtin' | 'import';

export function filterSongs(songs: Song[], q: string, f: Filter): Song[] {
  const needle = q.trim().toLowerCase();
  return songs.filter((s) => (f === 'all' || s.origin.kind === f) && (!needle || s.title.toLowerCase().includes(needle)));
}

function keyOf(s: Song): string {
  return s.meta.key ?? guessKey(chordsOf(parseChordPro(s.chordpro).doc)) ?? '–';
}

function subOf(s: Song): string {
  if (s.origin.kind === 'builtin') return `${s.origin.license === 'public-domain' ? '저작권 만료곡' : '창작곡'}, ${s.meta.timeSig}박자, ${s.meta.bpm} BPM`;
  const src = s.origin.site === 'chordtool' ? '코드툴에서 가져옴' : s.origin.url ? '다른 사이트에서 가져옴' : '직접 붙여넣음';
  return [s.artist, src].filter(Boolean).join(', ');
}

export function LibraryScreen({ builtin, imported, onOpen, onImport, onRename, onDelete, banner, known, onHistory, onChord, initialKnownFilter }: {
  builtin: Song[]; imported: Song[];
  onOpen: (s: Song) => void; onImport: () => void;
  onRename: (s: Song, title: string) => Promise<void>; onDelete: (s: Song) => Promise<void>;
  banner?: preact.ComponentChildren;
  /** 할 줄 아는 코드(정규화 키). undefined면 필터 칩·안내를 그리지 않음 */
  known?: string[];
  onHistory?: () => void;
  /** '1개만 더 배우면'의 배울 코드 단추 → 코드 상세 */
  onChord?: (name: string) => void;
  initialKnownFilter?: KnownFilter;
}) {
  const [q, setQ] = useState('');
  const [f, setF] = useState<Filter>('all');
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

  const imp = pass(filterSongs([...imported].sort((a, b) => b.updatedAt - a.updatedAt), q, f));
  const bi = pass(filterSongs(builtin, q, f));
  const searching = q.trim() !== '';

  const row = (s: Song) => {
    const learn = mode === 'one' ? fit?.get(s.id)?.[0] : undefined;
    return (
    <li class="row" key={s.id} data-testid="song-row" data-kind={s.origin.kind}>
      <button type="button" class="row-main" onClick={() => onOpen(s)}>
        <span class="key" aria-label={`키 ${keyOf(s)}`}><ChordText display={displayChord(keyOf(s))} /></span>
        <span class="grow"><span class="t" data-testid="song-title-cell">{s.title}</span><span class="s">{subOf(s)}</span></span>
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
        {onHistory ? (
          <button type="button" class="hist-open" data-testid="open-history" onClick={onHistory}>
            <Icon id="i-wait" /><span class="grow">연습 기록</span><span class="chev" aria-hidden="true">›</span>
          </button>
        ) : null}
        <label class="search">
          <Icon id="i-search" />
          <input type="search" placeholder="제목으로 찾기" aria-label="제목으로 찾기" value={q} data-testid="search"
            onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        </label>
        <Seg label="곡 구분" value={f} onChange={setF} testid="filter"
          options={[{ value: 'all', label: '전체' }, { value: 'builtin', label: '기본곡' }, { value: 'import', label: '가져온 곡' }]} />
        {known ? (hasKnown ? (
          <div class="known-filter-box">
            <div class="known-filter-label" id="known-filter-label" data-testid="known-filter-label">내 코드로 곡 찾기</div>
            <div class="known-chips" role="radiogroup" aria-label="내 코드로 곡 찾기" data-testid="known-filter">
              {([['all', '모든 곡'], ['ready', '지금 칠 수 있는 곡'], ['one', '1개만 더 배우면']] as const).map(([v, label]) => (
                <button type="button" role="radio" key={v} aria-checked={kf === v} class="known-chip" onClick={() => setKf(v)}>{label}</button>
              ))}
            </div>
          </div>
        ) : <p class="known-hint" data-testid="known-hint">코드 탭에서 할 줄 아는 코드를 표시하세요</p>) : null}
        {mode !== 'all' && !searching && imp.length === 0 && bi.length === 0 ? (
          <p class="empty-search" data-testid="known-none">{mode === 'ready' ? '할 줄 아는 코드로만 칠 수 있는 곡이 아직 없습니다' : '코드 1개만 더 배우면 되는 곡이 없습니다'}</p>
        ) : null}

        {searching && imp.length === 0 && bi.length === 0 ? (
          <p class="empty-search" data-testid="no-result">'{q.trim()}' 제목의 곡이 없습니다</p>
        ) : null}

        {f !== 'builtin' && (mode === 'all' || imp.length > 0) ? (
          <>
            <div class="group-label">가져온 곡</div>
            {imported.length === 0 ? (
              <div class="state" data-testid="empty-imported">
                <div class="st-h"><Icon id="i-library" />아직 가져온 곡이 없습니다</div>
                <p>사파리에서 곡 페이지를 열고 공유 버튼에서 '우쿨렐레로 보내기'를 고르세요.</p>
                <div class="btns">
                  <button type="button" class="btn primary" onClick={onImport}><Icon id="i-import" />가져오기</button>
                  {f === 'import' ? <button type="button" class="btn" onClick={() => setF('builtin')}>기본곡 보기</button> : null}
                </div>
              </div>
            ) : imp.length ? <ul class="list" data-testid="list-imported">{imp.map(row)}</ul> : null}
          </>
        ) : null}

        {f !== 'import' && bi.length ? (
          <>
            <div class="group-label">기본곡</div>
            <ul class="list" data-testid="list-builtin">{bi.map(row)}</ul>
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
