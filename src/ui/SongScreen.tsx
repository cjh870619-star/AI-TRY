/** 악보 보기(P2-5, 시안 6): 조옮김 ±, 쉬운 코드, 쉬운 조 추천, 운지 그림 띠, 스트로크·BPM, 가사 위 코드. 반주 바는 slot */
import type { ComponentType } from 'preact';
import { useCallback, useMemo, useState } from 'preact/hooks';
import type { AppSettings, Song } from '../store/types.ts';
import { buildSheet, clampTranspose, finalChordPro, TRANSPOSE_MAX, TRANSPOSE_MIN } from './song-view.ts';
import { ChordDiagram } from './ChordDiagram.tsx';
import { Banner, ChordText, signed, Stepper } from './Common.tsx';
import { Icon } from './Icons.tsx';
import { SheetLines } from './SheetLines.tsx';
import { strumPattern } from './strum.ts';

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
}
type PositionLike = { lineIndex: number; countIn: boolean };
const accompMods = import.meta.glob<{ PlaybackBar?: ComponentType<PlaybackBarProps & { onPosition?: (p: PositionLike) => void }> }>('./accomp/PlaybackBar.tsx', { eager: true });
const PlaybackBar = Object.values(accompMods)[0]?.PlaybackBar;

export function SongScreen({ song, settings, onBack, onView, onPractice, onChord }: {
  song: Song; settings: AppSettings; onBack: () => void; onView: (v: Song['view']) => void; onPractice: () => void;
  /** 운지 그림을 누르면 그 코드 상세로(쉬운 코드로 바뀐 코드는 바뀐 코드, 13c 4.5). 운지가 없는 코드는 단추가 아님 */
  onChord?: (name: string) => void;
}) {
  const [nowLine, setNowLine] = useState(-1);
  const onPosition = useCallback((p: PositionLike) => setNowLine(p.countIn ? -1 : p.lineIndex), []);
  const view = { transpose: clampTranspose(song.view.transpose), easy: !!song.view.easy };
  const sheet = useMemo(() => buildSheet(song.chordpro, view), [song.chordpro, view.transpose, view.easy]);
  const final = useMemo(() => (PlaybackBar ? finalChordPro(song.chordpro, view) : ''), [song.chordpro, view.transpose, view.easy]);
  const strum = strumPattern(song.meta.strumPatternId, song.meta.timeSig);
  const lefty = settings.hand === 'left';
  const keyTag = sheet.key.from ? (sheet.key.from === sheet.key.to ? `키 ${sheet.key.from}` : `키 ${sheet.key.from}에서 ${sheet.key.to}로`) : null;

  return (
    <div class="screen song" data-testid="song-screen">
      <header class="appbar">
        <button type="button" class="btn ghost" onClick={onBack} data-testid="back"><Icon id="i-back" />라이브러리</button>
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
        </div>

        <div class="tools">
          <Stepper testid="transpose" value={view.transpose} unit="조옮김" min={TRANSPOSE_MIN} max={TRANSPOSE_MAX} format={signed}
            downLabel="반음 내리기" upLabel="반음 올리기" onChange={(t) => onView({ ...view, transpose: t })} />
          <button type="button" class="toggle-row" role="switch" aria-checked={view.easy} data-testid="easy-toggle"
            onClick={() => onView({ ...view, easy: !view.easy })}>
            <span>쉬운 코드<small>점선 = 바뀐 코드</small></span>
            <span class={`switch${view.easy ? ' on' : ''}`} aria-hidden="true" />
          </button>
        </div>

        {sheet.recommend ? (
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
        {onChord && sheet.chords.some((c) => c.shape) ? <p class="strip-hint">운지 그림을 누르면 잡는 법을 봅니다.</p> : null}

        <div class="strum" aria-label={`스트로크 패턴 ${strum.name}`}>
          <span class="lbl">스트로크</span>
          <ol>
            {strum.cells.map((c, i) => (
              <li key={i} class={c.dir ? undefined : 'rest'} aria-label={c.dir === 'D' ? '다운' : c.dir === 'U' ? '업' : '쉼'}>
                {c.dir === 'D' ? '↓' : c.dir === 'U' ? '↑' : '·'}<small>{c.label}</small>
              </li>
            ))}
          </ol>
        </div>

        <div class="sheetmusic" data-testid="sheet">
          <SheetLines lines={sheet.lines} current={nowLine} />
        </div>
      </div>
      {PlaybackBar ? (
        <div class="accomp-slot" data-testid="accomp-slot">
          <PlaybackBar song={song} chordpro={final} bpm={song.meta.bpm} timeSig={song.meta.timeSig} strumPatternId={song.meta.strumPatternId} settings={settings} onPosition={onPosition} />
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
