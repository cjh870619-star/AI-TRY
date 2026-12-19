/** 악보 보기(P2-5, 시안 6): 조옮김 ±, 쉬운 코드, 쉬운 조 추천, 운지 그림 띠, 스트로크·BPM, 가사 위 코드. 반주 바는 slot */
import type { ComponentType } from 'preact';
import { track } from '../analytics/index.ts';
import { songTagOf } from '../analytics/track.ts';
import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import type { AppSettings, Song } from '../store/types.ts';
import { sheetSizeOf, sheetSizeStyle } from '../store/settings.ts';
import {
  buildSheet, clampTranspose, finalChordPro, sheetBars, tapBar, viewRange, withRange, TRANSPOSE_MAX, TRANSPOSE_MIN, type ViewRange,
} from './song-view.ts';
import { ChordDiagram } from './ChordDiagram.tsx';
import { Banner, ChordText, signed, Stepper } from './Common.tsx';
import { Icon } from './Icons.tsx';
import { SheetLines } from './SheetLines.tsx';
import { strumPattern } from './strum.ts';
import './accomp/range.css';
import { rangeLabel } from '../practice/range.ts';
import type { SongCategory, SongCredit } from './songbook.ts';
import './songbook.css';
import { buildSongLink, canLinkSong, sendSongLink, type LinkSendResult } from './song-link.ts';

/**
 * 반주 바 연결 자리: 개발팀 E가 src/ui/accomp/PlaybackBar.tsx 에서 `export function PlaybackBar(props: PlaybackBarProps)`를
 * 내보내면 빌드 때 자동으로 붙는다(파일이 없으면 비활성 자리 버튼만 보임).
 */
export interface PlaybackBarProps {
  song: Song;
  /** 조옮김·쉬운 코드를 반영한 최종 ChordPro(박 정보 [C:4] 포함) */
  chordpro: string;
  bpm: number;
  timeSig: Song['meta']['timeSig'];
  strumPatternId: string;
  settings: AppSettings;
  /** 구간 반복 [시작 마디, 끝 마디](1부터, 끝 포함). null = 곡 전체(4차) */
  loop?: ViewRange | null;
  /** 리텐션 1차 ⑤: 반주 따라 치기 기록(누를 때만) */
  onPlayAlong?: (r: { id: string; startedAt: number; sec: number; bpm: number }) => Promise<void>;
}
type PositionLike = { lineIndex: number; countIn: boolean };
const accompMods = import.meta.glob<{ PlaybackBar?: ComponentType<PlaybackBarProps & { onPosition?: (p: PositionLike) => void }> }>('./accomp/PlaybackBar.tsx', { eager: true });
const PlaybackBar = Object.values(accompMods)[0]?.PlaybackBar;

export function SongScreen({ song, settings, onBack, onView, onPractice, onChord, onStrumHelp, onPlayAlong, backLabel = '라이브러리', credit, category }: {
  song: Song; settings: AppSettings; onBack: () => void; onView: (v: Song['view']) => void; onPractice: () => void;
  /** 뒤로 단추 글자(품질검수 하8: 연습 기록에서 열면 '연습 기록'). 기본 '라이브러리' */
  backLabel?: string;
  /** 운지 그림을 누르면 그 코드 상세로(쉬운 코드로 바뀐 코드는 바뀐 코드, 13c 4.5). 운지가 없는 코드는 단추가 아님 */
  onChord?: (name: string) => void;
  /** 12. 19. 스트로크 줄 옆 '치는 법' → 알아두기 */
  onStrumHelp?: () => void;
  /** 리텐션 1차 ⑤: 반주 따라 치기 [기록하기] */
  onPlayAlong?: PlaybackBarProps['onPlayAlong'];
  /** 5차: 기본곡의 곡 출처·저작권(./songbook.ts creditOf). 없으면(가져온 곡) 표시하지 않음 */
  credit?: SongCredit;
  /** 5차: 기본곡 분류. 'progression'(코드 진행 연습곡)이면 쉬운 조 추천을 띄우지 않음(연습할 코드가 바뀌면 안 됨) */
  category?: SongCategory;
}) {
  const [nowLine, setNowLine] = useState(-1);
  const onPosition = useCallback((p: PositionLike) => setNowLine(p.countIn ? -1 : p.lineIndex), []);
  const tv = { transpose: clampTranspose(song.view.transpose), easy: !!song.view.easy };
  const sheet = useMemo(() => buildSheet(song.chordpro, tv), [song.chordpro, tv.transpose, tv.easy]);
  const final = useMemo(() => finalChordPro(song.chordpro, tv), [song.chordpro, tv.transpose, tv.easy]);
  // 구간 반복(4차): 마디 번호는 반주·연습과 같은 계산(buildArrangement). 구간은 곡별 보기 설정에 함께 저장
  const bars = useMemo(() => sheetBars(final, song.meta.timeSig), [final, song.meta.timeSig]);
  const range = viewRange(song.view, bars.barCount);
  const view: Song['view'] = range ? { ...tv, range } : tv;
  const [picking, setPicking] = useState(false);
  const [pending, setPending] = useState<number | null>(null);
  const loop = useMemo(() => range, [range?.[0], range?.[1]]);
  const onBar = (n: number) => {
    const r = tapBar(pending, n);
    setPending(r.pending);
    if (r.range) { onView(withRange(view, r.range)); setPicking(false); }
  };
  const strum = strumPattern(song.meta.strumPatternId, song.meta.timeSig);
  const lefty = settings.hand === 'left';
  const keyTag = sheet.key.from ? (sheet.key.from === sheet.key.to ? `키 ${sheet.key.from}` : `키 ${sheet.key.from}에서 ${sheet.key.to}로`) : null;

  return (
    <div class="screen song" data-testid="song-screen">
      <header class="appbar">
        <button type="button" class="btn ghost" onClick={onBack} data-testid="back"><Icon id="i-back" />{backLabel}</button>
        {/* 7차(시안): '구간'은 전폭 단추 대신 머리말 오른쪽 */}
        {bars.barCount > 0 ? (
          <button type="button" class={`btn ghost rg-btn${range ? ' on' : ''}`} data-testid="range-btn" aria-expanded={picking}
            onClick={() => { setPending(null); setPicking(!picking); }}>
            <Icon id="i-restart" />{range ? `구간 ${rangeLabel(range)}` : '구간'}
          </button>
        ) : null}
      </header>
      <div class="body">
        <div>
          <h1 class="song-title" data-testid="song-title">{song.title}</h1>
          <div class="meta-line">
            {song.artist ? <span class="tag">{song.artist}</span> : null}
            <span class="tag">{song.meta.timeSig}박자</span>
            <span class="tag num" data-testid="bpm">{song.meta.bpm} BPM</span>
            {keyTag ? <span class="tag" data-testid="key-tag">{keyTag}</span> : null}
            {song.origin.kind === 'builtin' ? <span class="tag">기본곡</span> : null}
          </div>
          {credit ? <CreditBox credit={credit} /> : null}
          {canLinkSong(song) ? <SongLinkButton song={song} /> : null}
        </div>

        <SongHowTo hasPlayback={!!PlaybackBar} />

        <div class="tools">
          <Stepper testid="transpose" value={view.transpose} unit="조옮김" min={TRANSPOSE_MIN} max={TRANSPOSE_MAX} format={signed}
            downLabel="반음 내리기" upLabel="반음 올리기" onChange={(t) => onView({ ...view, transpose: t })} />
          <button type="button" class="toggle-row" role="switch" aria-checked={view.easy} data-testid="easy-toggle"
            onClick={() => onView({ ...view, easy: !view.easy })}>
            <span>쉬운 코드<small>점선 = 바뀐 코드</small></span>
            <span class={`switch${view.easy ? ' on' : ''}`} aria-hidden="true" />
          </button>
        </div>

        {bars.barCount > 0 && range ? (
          <div class="rg-row">
            <button type="button" class="btn rg-clear" data-testid="range-clear" onClick={() => { setPicking(false); setPending(null); onView(withRange(view, null)); }}>구간 해제</button>
          </div>
        ) : null}
        {picking ? (
          <div class="rg-panel" data-testid="range-panel" role="group" aria-label="반복할 구간 고르기">
            <p class="rg-say" aria-live="polite" data-testid="range-say">
              {pending === null ? '시작 마디를 누르세요' : `끝 마디를 누르세요 (시작 ${pending}마디)`}
            </p>
            <div class="rg-grid num">
              {bars.bars.map((b) => {
                const sel = pending !== null ? b.n === pending : !!range && b.n >= range[0] && b.n <= range[1];
                return (
                  <button type="button" key={b.n} class={`rg-bar${sel ? ' sel' : ''}`} data-testid={`range-bar-${b.n}`} aria-pressed={sel}
                    aria-label={`${b.n}마디 ${b.chords.join(' ')}`} onClick={() => onBar(b.n)}>
                    <b>{b.n}</b><small>{b.chords.join('·')}</small>
                  </button>
                );
              })}
            </div>
            <button type="button" class="btn block" data-testid="range-close" onClick={() => { setPicking(false); setPending(null); }}>닫기</button>
          </div>
        ) : null}

        {sheet.recommend && category !== 'progression' ? (
          <Banner kind="info" title={`쉬운 조 추천: ${signed(sheet.recommend.shift)}반음${sheet.recommend.key ? ` (키 ${sheet.recommend.key})` : ''}`} testid="easy-key">
            어려운 코드(난이도 4 이상)가 줄어듭니다.
            <button type="button" class="btn primary small" onClick={() => onView({ ...view, transpose: sheet.recommend!.shift })}>추천 조로 바꾸기</button>
          </Banner>
        ) : null}

        <div class="strip" aria-label="운지 그림" data-testid="strip">
          {sheet.chords.map((c) => (onChord && c.shape ? (
            <button type="button" key={c.name} class={`fig-btn${c.easy ? ' easy' : ''}`} data-chord={c.name} data-testid={`strip-chord-${c.name}`}
              aria-label={`${c.display} 잡는 법 보기`} onClick={() => onChord(c.name)}>
              <ChordDiagram name={c.display} shape={c.shape} size={62} lefty={lefty} />
              <ChordText display={c.display} />
            </button>
          ) : (
            <figure key={c.name} class={c.easy ? 'easy' : undefined} data-chord={c.name}>
              <ChordDiagram name={c.display} shape={c.shape} size={62} lefty={lefty} />
              <figcaption><ChordText display={c.display} /></figcaption>
            </figure>
          )))}
        </div>
        {onChord && sheet.chords.some((c) => c.shape) ? <p class="strip-hint" data-testid="finger-legend">그림 아래 숫자는 누를 손가락입니다. <b>1</b> 검지 · <b>2</b> 중지 · <b>3</b> 약지 · <b>4</b> 새끼. 그림을 누르면 잡는 법을 봅니다.</p> : null}

        <div class="strum" aria-label={`스트로크 패턴 ${strum.name}`}>
          <span class="lbl">스트로크</span>
          <ol>
            {strum.cells.map((c, i) => (
              <li key={i} class={c.dir ? undefined : 'rest'} aria-label={c.dir === 'D' ? '다운' : c.dir === 'U' ? '업' : '쉼'}>
                {c.dir === 'D' ? '↓' : c.dir === 'U' ? '↑' : '·'}<small>{c.label}</small>
              </li>
            ))}
          </ol>
          {onStrumHelp ? <button type="button" class="strum-help" data-testid="strum-help" onClick={onStrumHelp}>치는 법</button> : null}
        </div>

        <div class="sheetmusic" data-testid="sheet" data-size={sheetSizeOf(settings)} style={sheetSizeStyle(sheetSizeOf(settings))}>
          <SheetLines lines={sheet.lines} current={nowLine} bars={bars.parts} range={range} showBars={picking} />
        </div>
      </div>
      {PlaybackBar ? (
        <div class="accomp-slot" data-testid="accomp-slot">
          <PlaybackBar song={song} chordpro={final} bpm={song.meta.bpm} timeSig={song.meta.timeSig} strumPatternId={song.meta.strumPatternId} settings={settings} onPosition={onPosition} loop={loop} onPlayAlong={onPlayAlong} />
        </div>
      ) : null}
      <div class="actions">
        {PlaybackBar ? <span /> : (
          <button type="button" class="btn l" disabled aria-disabled="true" data-testid="accomp-placeholder" title="반주 재생은 준비 중입니다"><Icon id="i-play" />반주 재생<small class="soon">준비 중</small></button>
        )}
        <button type="button" class="btn primary l" data-testid="practice-start" onClick={onPractice}><Icon id="i-mic" />연습 시작</button>
      </div>
    </div>
  );
}

/** 곡 출처·저작권: 한 줄 요약(누르면 펼침) → 작사·작곡·판정 근거·편곡 메모 */
/** 기본곡 곡별 저작권 확인표(공개 저장소 main의 src/builtin/LICENSES.md) */
const LICENSES_URL = 'https://github.com/cjh870619-star/WassupUkulele/blob/main/src/builtin/LICENSES.md';

function CreditBox({ credit }: { credit: SongCredit }) {
  return (
    <details class="sb-credit" data-testid="song-credit">
      <summary><b>곡 출처·저작권</b><span class="sb-sum">{credit.summary}</span></summary>
      <div class="sb-credit-detail" data-testid="song-credit-detail">
        <dl>
          {credit.lyricist ? <><dt>작사</dt><dd>{credit.lyricist}</dd></> : null}
          {credit.composer ? <><dt>작곡</dt><dd>{credit.composer}</dd></> : null}
          <dt>판정</dt><dd>{credit.license === 'public-domain' ? '저작권 만료' : 'AI 도구와 함께 만든 창작곡'}</dd>
        </dl>
        <p class="sb-basis">{credit.basis}</p>
        {credit.notes.length ? <ul>{credit.notes.map((n, i) => <li key={i}>{n}</li>)}</ul> : null}
        {/* 누를 때만 이동(미리 불러오기 없음). 공개 저장소의 곡별 확인표 */}
        <p>곡별 확인 근거(출처 주소·확인일): <a href={LICENSES_URL} target="_blank" rel="noopener noreferrer" data-testid="licenses-link">곡별 저작권 확인표(LICENSES.md) 보기</a></p>
      </div>
    </details>
  );
}

/**
 * 무료판 D4: 곡 링크 보내기(저작권 만료곡·창작곡만, canLinkSong). 휴대폰 공유 창이 있으면 열고, 없으면 링크를 복사한다.
 * 받는 사람은 링크를 눌러 미리보기 → 저장. 가져온 곡(개인 연습용)에는 이 단추가 없다.
 */
function SongLinkButton({ song }: { song: Song }) {
  const [st, setSt] = useState<LinkSendResult | null>(null);
  // 아이폰 사파리는 누른 직후(사용자 동작 안)에만 공유 창·복사를 허용하므로 링크를 미리 만들어 두고, 누를 때는 기다리지 않고 바로 보낸다
  const [link, setLink] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setLink(null);
    buildSongLink(song).then((l) => { if (alive) setLink(l); }, () => { if (alive) setSt('failed'); });
    return () => { alive = false; };
  }, [song.id, song.title, song.chordpro]);
  const send = () => {
    if (!link) return;
    void sendSongLink(song.title, link).then((r) => {
      setSt(r);
      // D9 E9: 곡 링크 만들기(보내기·복사 성공). 링크를 만들 수 있는 곡은 기본곡·곡 받기 곡뿐이라 곡 ID를 그대로 싣는다
      if (r === 'copied' || r === 'shared') track(`link-make-${songTagOf(song)}`);
    });
  };
  const msg = st === 'copied' ? '링크를 복사했습니다. 카카오톡 등에 붙여 넣어 보내세요.'
    : st === 'shared' ? '링크를 보냈습니다.'
      : st === 'failed' ? '링크를 보내지 못했습니다. 다시 시도하세요.' : null;
  return (
    <div class="song-link">
      <button type="button" class="btn small" data-testid="song-link" disabled={!link} onClick={send}>
        <Icon id="i-up" />곡 링크 보내기
      </button>
      {msg ? <p class="foot-note" role="status" data-testid="song-link-status" data-result={st}>{msg}</p> : null}
    </div>
  );
}

/** 대표 지적(12. 18.): 곡 화면에서 무엇을 눌러야 하는지 설명이 없음 → 처음 쓰는 사람용 3단계 안내. 닫으면 이 기기에서 다시 안 뜸 */
export const SONG_HOWTO_KEY = 'wu-howto-song-v1';
function SongHowTo({ hasPlayback }: { hasPlayback: boolean }) {
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(SONG_HOWTO_KEY) === '1'; } catch { return false; } });
  if (hidden) return null;
  const close = () => { setHidden(true); try { localStorage.setItem(SONG_HOWTO_KEY, '1'); } catch { /* 저장 못 해도 이번엔 닫힘 */ } };
  return (
    <div class="howto">
      <Banner kind="info" title="이 곡으로 연습하는 순서" testid="song-howto">
        <ol class="howto-steps">
          <li><span class="hs">코드 잡기</span> 아래 운지 그림대로 손가락을 놓아 보세요. 그림을 누르면 자세히 나옵니다.</li>
          {hasPlayback ? <li><span class="hs">들어 보기</span> 아래 ▶ 단추로 반주를 틀면 지금 칠 코드가 악보에 표시됩니다. 마이크는 쓰지 않습니다.</li> : null}
          <li><span class="hs">연습 시작</span> 마이크로 내 연주를 듣습니다. 클릭 4번 뒤 박마다 아래로 한 번 치면, 코드가 맞았는지와 박자가 빠른지 느린지 알려 줍니다. 아래에 지금 줄과 다음 줄 가사가 코드와 함께 나옵니다.</li>
        </ol>
        <button type="button" class="btn small" data-testid="song-howto-close" onClick={close}>알겠습니다</button>
      </Banner>
    </div>
  );
}
