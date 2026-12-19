/**
 * P4-3 반주 재생 바(13_design 3.6, 시안 7·8). 개발팀 C의 SongScreen이 자동으로 붙인다(import.meta.glob).
 *  - 접힘: 재생/일시정지(56pt 원), 현재·다음 코드, BPM·마디·상태 글자, 처음부터, 펼치기
 *  - 펼침(아래 시트): 현재 코드 96pt + 다음 코드 + 운지 그림 110pt, 처음부터 / 마디 −1 / 재생 72pt / 마디 +1,
 *    템포 스테퍼(5 단위)·슬라이더(40~200), 스트로크 패턴, 멜로디 같이 재생, 미지원 기기 안내
 *  - 상태는 색만이 아니라 아이콘 + 글자로 표시. 모든 조작 요소 44pt 이상.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { AppSettings, Song } from '../../store/types.ts';
import { AccompPlayer, type PlayerSnapshot, type PositionInfo } from '../../accomp/player.ts';
import { patternsFor, TEMPO_MAX, TEMPO_MIN, type TimeSig } from '../../accomp/patterns.ts';
import { bestShape, parseChord, formatChord } from '../../music/index.ts';
import { ChordDiagram } from '../ChordDiagram.tsx';
import { ChordText } from '../Common.tsx';
import { Icon } from '../Icons.tsx';
import { rangeLabel } from '../../practice/range.ts';
import { minutesLabel } from '../../practice/result-share.ts';
import { track } from '../../analytics/index.ts';
import './playback-bar.css';

export interface PlaybackBarProps {
  song: Song;
  /** 조옮김·쉬운 코드를 반영한 최종 ChordPro(박 정보 [C:4] 포함) */
  chordpro: string;
  bpm: number;
  timeSig: TimeSig;
  strumPatternId: string;
  settings: AppSettings;
  /** 박마다 호출(악보 화면 현재 줄 강조용). lineIndex = parseChordPro(chordpro).doc.lines 인덱스 */
  onPosition?: (p: PositionInfo) => void;
  /** 처음에 펼친 상태로 */
  defaultExpanded?: boolean;
  /** 테스트·연습 평가 공유용: 바깥에서 만든 재생기를 넣을 수 있음(넣으면 이 컴포넌트가 dispose하지 않음) */
  player?: AccompPlayer;
  /** 구간 반복 [시작 마디, 끝 마디](1부터, 끝 포함). null·없음 = 곡 전체(4차 U4) */
  loop?: [number, number] | null;
  /**
   * 리텐션 1차 ⑤: 반주 따라 치기 기록. 재생 누적 1분 이상 뒤 멈추면 '같이 치셨나요? [기록하기]' 한 줄.
   * 누를 때만 부른다(같은 화면 방문 안에서는 같은 id로 시간만 늘림). 없으면 줄을 그리지 않는다.
   */
  onPlayAlong?: (r: PlayAlongRecord) => Promise<void>;
}

export interface PlayAlongRecord { id: string; startedAt: number; sec: number; bpm: number }
/** 이 시간(초) 이상 반주를 재생한 뒤에만 기록 줄을 보인다 */
export const PLAY_ALONG_MIN_SEC = 60;

const STATUS_TEXT: Record<PlayerSnapshot['status'], string> = {
  idle: '정지', playing: '재생 중', paused: '일시정지', interrupted: '중단됨', ended: '끝',
};

function disp(name: string | null): string {
  if (!name) return '—';
  const c = parseChord(name);
  return c ? formatChord(c, { unicode: true }) : name;
}

export function PlaybackBar(props: PlaybackBarProps) {
  const { song, chordpro, bpm, timeSig, strumPatternId, settings } = props;
  const own = useRef<AccompPlayer | null>(null);
  if (!props.player && !own.current) own.current = new AccompPlayer();
  const player = props.player ?? own.current!;
  const [snap, setSnap] = useState<PlayerSnapshot>(() => player.getSnapshot());
  const [expanded, setExpanded] = useState(!!props.defaultExpanded);
  // 사용자가 바꾼 템포·패턴·멜로디는 조옮김 등으로 곡을 다시 불러도 유지
  const user = useRef<{ bpm?: number; pattern?: string; melody?: boolean }>({});

  useEffect(() => {
    player.load({ chordpro, timeSig, bpm, strumPatternId, melody: song.melody }, { tuning: settings.tuning });
    const u = user.current;
    if (u.bpm !== undefined) player.setTempo(u.bpm);
    if (u.pattern !== undefined) player.setPattern(u.pattern);
    if (u.melody !== undefined) player.setMelody(u.melody);
  }, [player, chordpro, timeSig, bpm, strumPatternId, song.melody, settings.tuning]);

  // 구간 반복: 곡을 다시 불러온 뒤에도 재생기가 구간을 유지한다(load 다음에 실행되도록 이 자리)
  const la = props.loop?.[0], lb = props.loop?.[1];
  useEffect(() => {
    player.setLoop(la !== undefined && lb !== undefined ? [la - 1, lb - 1] : null);
  }, [player, la, lb]);

  useEffect(() => player.subscribe(setSnap), [player]);
  const onPos = props.onPosition;
  useEffect(() => (onPos ? player.onPosition(onPos) : undefined), [player, onPos]);
  useEffect(() => () => { own.current?.dispose(); }, []);

  // 리텐션 1차 ⑤: 재생한 시간(벽시계)을 화면 방문 동안 쌓는다. 저장은 사용자가 [기록하기]를 누를 때만
  const playT = useRef<{ acc: number; since: number | null; firstAt: number | null; id: string }>({ acc: 0, since: null, firstAt: null, id: '' });
  const [played, setPlayed] = useState(0);
  const [recorded, setRecorded] = useState(0);
  const [recErr, setRecErr] = useState(false);
  const offered = useRef(false);
  useEffect(() => {
    const t = playT.current;
    if (snap.status === 'playing') {
      if (t.since === null) t.since = performance.now();
      if (t.firstAt === null) { t.firstAt = Date.now(); t.id = `play-${t.firstAt.toString(36)}-${Math.random().toString(36).slice(2, 8)}`; }
    } else if (t.since !== null) {
      t.acc += (performance.now() - t.since) / 1000;
      t.since = null;
      setPlayed(Math.floor(t.acc));
    }
  }, [snap.status]);
  // 자동 시험 전용: window.__ukeE2E.playAlongMinSec가 있으면 그 값(1분을 기다리지 않게)
  const minSec = (globalThis as unknown as { __ukeE2E?: { playAlongMinSec?: number } }).__ukeE2E?.playAlongMinSec ?? PLAY_ALONG_MIN_SEC;
  const offer = !!props.onPlayAlong && snap.status !== 'playing' && played >= minSec && played > recorded;
  useEffect(() => { if (offer && !offered.current) { offered.current = true; track('play-along-offer'); } }, [offer]);
  const busy = useRef(false);
  const recordPlay = async () => {
    if (busy.current) return; // 두 번 눌러도 한 번만 저장·집계
    busy.current = true;
    const t = playT.current;
    const sec = Math.floor(t.acc);
    try {
      await props.onPlayAlong!({ id: t.id, startedAt: t.firstAt ?? Date.now(), sec, bpm: snap.bpm });
      if (!recorded) track('play-along-done');
      setRecorded(sec); setRecErr(false);
    } catch { setRecErr(true); } finally { busy.current = false; }
  };

  const playing = snap.status === 'playing';
  const setTempo = (b: number) => { player.setTempo(b); user.current.bpm = player.getSnapshot().bpm; };
  const step = (d: 1 | -1) => { player.stepTempo(d); user.current.bpm = player.getSnapshot().bpm; };
  const shape = snap.chord ? bestShape(snap.chord) : undefined;
  const lefty = settings.hand === 'left';
  const pats = patternsFor(timeSig);

  return (
    <section class={`pb${expanded ? ' pb-open' : ''}`} data-testid="playback-bar" data-status={snap.status}
      data-melody={snap.melody ? 'on' : 'off'} data-late={snap.stats.late} data-dropped={snap.stats.dropped} data-scheduled={snap.stats.scheduled} aria-label="반주 재생">
      {snap.status === 'interrupted' ? (
        <button type="button" class="pb-resume" data-testid="pb-resume" onClick={() => void player.resumeTap()}>
          <span class="pb-play" aria-hidden="true"><Icon id="i-play" /></span>
          <span class="pb-grow"><b>탭하여 이어서 재생</b><small>화면 잠금·앱 전환·전화로 반주가 멈췄습니다. 마디 {snap.bar}부터 이어서 칩니다.</small></span>
        </button>
      ) : (
        <div class="pb-mini">
          <button type="button" class="pb-play" aria-label={playing ? '일시정지' : '재생'} data-testid="pb-toggle" onClick={() => void player.toggle()}>
            <Icon id={playing ? 'i-pause' : 'i-play'} />
          </button>
          <div class="pb-grow">
            <div class="pb-cur">
              <span data-testid="pb-chord"><ChordText display={disp(snap.chord)} /></span>
              {snap.nextChord ? <span class="pb-next" data-testid="pb-next">다음 <ChordText display={disp(snap.nextChord)} /></span> : null}
            </div>
            <div class="pb-sub num" data-testid="pb-sub">
              <span>{snap.bpm} BPM, 마디 {snap.bar}/{snap.barCount} · {STATUS_TEXT[snap.status]}</span>
              {snap.loop ? <span class="pb-tag" data-testid="pb-loop">구간 {rangeLabel(snap.loop)} 반복</span> : null}
              {snap.wakeLockActive ? <span class="pb-tag" data-testid="pb-wake">화면 켜둠</span> : null}
            </div>
          </div>
          <button type="button" class="pb-icon" aria-label={snap.loop ? '구간 처음부터' : '처음부터'} onClick={() => player.restart()}><Icon id="i-restart" /></button>
          <button type="button" class={`pb-icon pb-expand${expanded ? ' on' : ''}`} aria-label={expanded ? '접기' : '펼치기'} aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}><Icon id="i-expand" /></button>
        </div>
      )}

      {offer ? (
        <div class="pb-along" data-testid="play-along">
          <span>{recorded ? '그 뒤로도 같이 치셨나요?' : '반주에 맞춰 같이 치셨나요?'}</span>
          <button type="button" class="btn small primary" data-testid="play-along-record" onClick={() => void recordPlay()}>기록하기</button>
          {recErr ? <small class="pb-along-err" role="alert">저장하지 못했습니다. 다시 눌러 보세요.</small> : null}
        </div>
      ) : recorded && snap.status !== 'playing' ? (
        <div class="pb-along done" data-testid="play-along-done" role="status">기록했습니다 · 따라 치기 {minutesLabel(recorded)}</div>
      ) : null}

      {expanded ? (
        <>
          <div class="pb-scrim" onClick={() => setExpanded(false)} aria-hidden="true" />
          <div class="pb-sheet" data-testid="pb-sheet" role="dialog" aria-label="반주 설정">
            <div class="pb-sheet-top">
              <span class="pb-grab" aria-hidden="true" />
              <button type="button" class="pb-close" onClick={() => setExpanded(false)}>접기</button>
            </div>
            <div class="pb-now">
              <div>
                <div class="pb-lbl">지금</div>
                <div class="pb-big"><ChordText display={disp(snap.chord)} /></div>
              </div>
              <div class="pb-nextbox">
                <div class="pb-lbl">다음</div>
                <div class="pb-mid"><ChordText display={disp(snap.nextChord)} /></div>
              </div>
              {snap.chord ? <ChordDiagram name={disp(snap.chord)} shape={shape} size={110} lefty={lefty} /> : null}
            </div>
            <div class="pb-state num">
              <Icon id={playing ? 'i-play' : 'i-pause'} /> {STATUS_TEXT[snap.status]} · 마디 {snap.bar}/{snap.barCount} · {snap.beat}박{snap.loop ? ` · 구간 ${rangeLabel(snap.loop)} 반복` : ''}
            </div>
            <div class="pb-ctl">
              <button type="button" class="pb-round" aria-label={snap.loop ? '구간 처음부터' : '처음부터'} onClick={() => player.restart()}><Icon id="i-restart" /></button>
              <button type="button" class="pb-round pb-txt" aria-label="한 마디 뒤로" onClick={() => player.moveBar(-1)}>마디<br />−1</button>
              <button type="button" class="pb-bigplay" aria-label={playing ? '일시정지' : '재생'} onClick={() => void player.toggle()}>
                <Icon id={playing ? 'i-pause' : 'i-play'} />
              </button>
              <button type="button" class="pb-round pb-txt" aria-label="한 마디 앞으로" onClick={() => player.moveBar(1)}>마디<br />+1</button>
            </div>

            <div class="pb-field">
              <b>템포</b>
              <div class="pb-stepper">
                <button type="button" aria-label="5 느리게" disabled={snap.bpm <= TEMPO_MIN} onClick={() => step(-1)}><Icon id="i-minus" /></button>
                <div class="pb-v num" aria-live="polite"><span data-testid="pb-tempo">{snap.bpm}</span><small>BPM</small></div>
                <button type="button" aria-label="5 빠르게" disabled={snap.bpm >= TEMPO_MAX} onClick={() => step(1)}><Icon id="i-plus" /></button>
              </div>
            </div>
            <input class="pb-slider" data-testid="pb-slider" type="range" min={TEMPO_MIN} max={TEMPO_MAX} step={1} value={snap.bpm}
              aria-label="템포(BPM)" aria-valuetext={`${snap.bpm} BPM`}
              onInput={(e) => setTempo(Number((e.currentTarget as HTMLInputElement).value))} />
            <div class="pb-scale num" aria-hidden="true"><span>40</span><span>80</span><span>120</span><span>160</span><span>200</span></div>
            <p class="pb-hint">템포 변경은 다음 박부터 적용됩니다.</p>

            <div class="pb-field pb-col">
              <b>스트로크 패턴</b>
              <div class="pb-patterns" role="radiogroup" aria-label="스트로크 패턴" data-testid="pb-patterns">
                {pats.map((p) => (
                  <button type="button" role="radio" key={p.id} aria-checked={snap.patternId === p.id}
                    onClick={() => { user.current.pattern = p.id; player.setPattern(p.id); }}>
                    <span class="pb-arrows" aria-hidden="true">{p.arrows}</span>
                    <span>{p.name}{snap.patternId === p.id ? ' (선택됨)' : ''}</span>
                  </button>
                ))}
              </div>
            </div>

            <div class="pb-field">
              <span>
                <b>멜로디 같이 재생</b>
                {!snap.hasMelody ? <small class="pb-sm">멜로디 정보가 없는 곡입니다</small> : null}
              </span>
              <button type="button" class="pb-switch" role="switch" data-testid="pb-melody" aria-label="멜로디 같이 재생"
                aria-checked={snap.melody} disabled={!snap.hasMelody}
                onClick={() => { user.current.melody = !snap.melody; player.setMelody(!snap.melody); }}>
                <span class={`switch${snap.melody ? ' on' : ''}`} aria-hidden="true" />
                <span class="pb-sw-t">{snap.melody ? '켬' : '끔'}</span>
              </button>
            </div>

            {snap.notices.length ? (
              <ul class="pb-notices" data-testid="pb-notices">
                {snap.notices.map((n) => <li key={n}><Icon id="i-unsure" />{n}</li>)}
              </ul>
            ) : null}
          </div>
        </>
      ) : null}
    </section>
  );
}
