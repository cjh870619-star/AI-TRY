/**
 * 무료판 D8: 곡 받기(동호인용 곡 목록). 권리를 확인한 곡만 보이고, [받기]를 누르면 곡 파일을 내려받아
 * 내 라이브러리(가져온 곡)에 넣는다. 받은 곡은 [열기]로 바뀐다. 서버·계정 없음(./catalog).
 */
import { useMemo, useState } from 'preact/hooks';
import type { Song } from '../store/types.ts';
import { Banner, ChordText } from './Common.tsx';
import { Icon } from './Icons.tsx';
import { displayChord } from './song-view.ts';
import { CATALOG, filterCatalog, receivedIds, type CatalogEntry } from '../catalog/index.ts';
import { LEVEL_LABEL, songLevel } from './songbook.ts';
import { LevelBars } from './LibraryScreen.tsx';
import './songbook.css';

export function CatalogScreen({ songs, onBack, onReceive, onOpen }: {
  /** 내 라이브러리 곡(받았는지 표시용) */
  songs: readonly Pick<Song, 'id'>[];
  onBack: () => void;
  /** 받기: 성공하면 resolve, 실패하면 reject(화면이 안내). reject 값에 userText가 있으면 그 문구를 보인다 */
  onReceive: (e: CatalogEntry) => Promise<void>;
  onOpen: (e: CatalogEntry) => void;
}) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ title: string; text?: string } | null>(null);
  const got = useMemo(() => receivedIds(songs), [songs]);
  const list = filterCatalog(CATALOG, q);

  async function receive(e: CatalogEntry) {
    setBusy(e.id);
    setFailed(null);
    try { await onReceive(e); } catch (err) { setFailed({ title: e.title, text: (err as { userText?: string } | null)?.userText }); } finally { setBusy(null); }
  }

  return (
    <div class="screen" data-testid="catalog-screen">
      <header class="appbar">
        <button type="button" class="btn ghost" data-testid="back" onClick={onBack}><Icon id="i-back" />라이브러리</button>
        <h1 class="small">곡 받기</h1>
        <span class="appbar-gap" />
      </header>
      <div class="body">
        <p class="known-hint" data-testid="catalog-intro">저작권 문제가 없는 곡만 모았습니다. 받은 곡은 라이브러리 '가져온 곡'에 들어가고, 인터넷이 없어도 열립니다.</p>
        {failed ? (
          <Banner kind="bad" title="곡을 받지 못했습니다" testid="catalog-fail">{failed.text ?? `'${failed.title}'을(를) 받지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.`}</Banner>
        ) : null}
        <label class="search">
          <Icon id="i-search" />
          <input type="search" placeholder="제목·지은이로 찾기" aria-label="제목·지은이로 찾기" value={q} data-testid="catalog-search"
            onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        </label>
        {list.length === 0 ? <p class="empty-search" data-testid="catalog-none">'{q.trim()}'에 맞는 곡이 없습니다</p> : null}
        <ul class="list" data-testid="catalog-list">
          {list.map((e) => {
            const level = songLevel(e.chords);
            const has = got.has(e.id);
            return (
              <li class="row cat-row" key={e.id} data-testid="catalog-row" data-id={e.id} data-received={has ? 'yes' : 'no'}>
                <span class="key" aria-label={`키 ${e.key}`}><ChordText display={displayChord(e.key)} /></span>
                <span class="grow">
                  <span class="t">{e.title}</span>
                  <span class="s cat-by">{[e.koTitle, e.artist].filter(Boolean).join(' · ')}</span>
                  <span class="s cat-meta"><span class="lv" data-level={level}><LevelBars level={level} />{LEVEL_LABEL[level]}</span>
                    <span class="sb-chords num">{`코드 ${e.chords.length}개 · ${e.timeSig}박자`}</span></span>
                </span>
                {has ? (
                  <button type="button" class="btn ghost cat-btn" data-testid="catalog-open" onClick={() => onOpen(e)}>열기</button>
                ) : (
                  <button type="button" class="btn cat-btn" data-testid="catalog-get" disabled={busy !== null} aria-busy={busy === e.id}
                    aria-label={`${e.title} 받기`} onClick={() => void receive(e)}>{busy === e.id ? '받는 중' : '받기'}</button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
