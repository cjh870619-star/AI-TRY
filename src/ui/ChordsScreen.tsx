/**
 * 코드 탭(13c 설계 4.1~4.3, 시안 01~05·14·15): 코드 목록(검색 + 근음 칩 + 기초 코드 단계), 근음별 전체, 코드 상세.
 * 손가락 설명·팁·구성음은 G의 chordHowTo 출력을 그대로 보여 준다(그림과 같은 운지 데이터에서 만든 문장).
 * 4차(개발팀 I): 할 줄 앎 표시(목록 별 표시·단계 일괄·상세 토글), '코드 전환 연습' 진입(목록 맨 위 카드·상세 단추).
 */
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { AppSettings } from '../store/types.ts';
import { getShapes, bestShape, parseChord } from '../music/index.ts';
import { chordHowTo, DIFFICULTY_LABELS, STRING_LABELS } from '../music/howto.ts';
import { ChordDiagram, diagramStringGap } from './ChordDiagram.tsx';
import { ChordText, Seg } from './Common.tsx';
import { Icon } from './Icons.tsx';
import {
  BASIC_STAGES, ROOT_CHIPS, chordKind, displayName, lowGNote, namesForRoot, searchChords, shapeOptions, stepBadge, stringNotesView, unicodeNotes, visibleTips, SEARCH_MAX,
} from './chords-model.ts';
import { playChordSound, stopChordSound } from './chord-sound.ts';
import { chordKey } from './known-chords.ts';

const tuningLabel = (s: AppSettings) => (s.tuning === 'lowG' ? '로우G' : '표준');

export function DifficultyLabel({ level }: { level: number }) {
  const word = DIFFICULTY_LABELS[level] ?? '';
  return (
    <span class="diff" aria-label={`난이도 ${level}, ${word}`}>
      <span class="bars" aria-hidden="true">{[1, 2, 3, 4, 5].map((i) => <i key={i} class={i <= level ? 'on' : undefined} />)}</span>
      {word}
    </span>
  );
}

/**
 * 근음 칩 글자(7차 D2-2 ♭·♯ 조판): 스타일 글꼴(라틴 부분집합)에 ♭·♯ 글리프가 없어 시스템 글꼴로 대체되며
 * 폭·높이가 들쭉날쭉해지므로(진단 2 'E ♭'), 변화표만 따로 감싸 크기·위치·간격을 맞춘다. 글자 내용은 그대로(E♭).
 */
function RootLabel({ root }: { root: string }) {
  const d = displayName(root);
  const m = /^([A-G])([♯♭])$/.exec(d);
  return m ? <>{m[1]}<span class="acc">{m[2]}</span></> : <>{d}</>;
}

/** 할 줄 아는 코드 작은 표시(별 + 글자, 색만으로 구분하지 않음) */
function KnownMark() {
  return <span class="known-mark"><Icon id="i-star-fill" /><span class="vh" aria-hidden="true">★</span>할 줄 앎</span>;
}

function ChordRows({ names, hit, lefty, onChord, testid, known }: { names: string[]; hit?: string | null; lefty: boolean; onChord: (n: string) => void; testid: string; known?: Set<string> }) {
  return (
    <ul class="list" data-testid={testid}>
      {names.map((n) => {
        const shape = bestShape(n);
        const c = parseChord(n)!;
        const isKnown = !!known?.has(chordKey(n) ?? '');
        return (
          <li key={n} class="row">
            <button type="button" class="row-main" data-testid={`chord-row-${n}`} onClick={() => onChord(n)}
              aria-label={`${displayName(n)} 코드, ${chordKind(n)}, 난이도 ${DIFFICULTY_LABELS[shape?.difficulty ?? 0] ?? ''}${isKnown ? ', 할 줄 앎' : ''}`}>
              <span class="dgbox"><ChordDiagram name={displayName(n)} shape={shape} size={62} lefty={lefty} /></span>
              <span class="grow">
                <span class="t"><ChordText display={displayName(n)} />{n === hit ? <span class="hit-tag">찾은 코드</span> : null}{isKnown ? <KnownMark /> : null}</span>
                <span class="s">{displayName(c.rootName)} {chordKind(n).split(' ').slice(1).join(' ')} · {shape ? <DifficultyLabel level={shape.difficulty} /> : '운지 없음'}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** 코드 탭 첫 화면. 검색어·스크롤 위치는 App이 들고 있어 탭을 바꿔도 남는다 */
export function ChordListScreen({ settings, query, onQuery, onRoot, onChord, scrollY, onLeave, known, onKnownMany, onDrill }: {
  settings: AppSettings; query: string; onQuery: (q: string) => void; onRoot: (root: string) => void; onChord: (name: string) => void;
  scrollY?: number; onLeave?: (y: number) => void;
  /** 할 줄 아는 코드(정규화 키). 없으면 표시 안 함 */
  known?: string[];
  /** 기초 단계 '이 단계 모두 할 줄 앎' */
  onKnownMany?: (names: string[]) => void;
  /** 코드 전환 연습 화면 열기(화면이 없으면 undefined → 카드 숨김) */
  onDrill?: () => void;
}) {
  const lefty = settings.hand === 'left';
  const knownSet = known ? new Set(known) : undefined;
  const isKnown = (n: string) => !!knownSet?.has(chordKey(n) ?? '');
  const res = searchChords(query);
  useEffect(() => {
    if (scrollY) window.scrollTo(0, scrollY);
    return () => onLeave?.(window.scrollY);
  }, []);
  return (
    <div class="screen" data-testid="chords-screen">
      <header class="appbar"><h1>코드</h1><span class="tag strong">{tuningLabel(settings)}</span></header>
      <div class="body">
        {onDrill ? (
          <button type="button" class="drill-card" data-testid="drill-card" onClick={onDrill}>
            <span class="dc-ic" aria-hidden="true"><Icon id="i-swap" /></span>
            <span class="grow"><b>코드 전환 연습</b><small>메트로놈에 맞춰 두 코드를 번갈아 바꿔 칩니다</small></span>
            <Icon id="i-chev" class="chev" />
          </button>
        ) : null}
        <label class="search">
          <Icon id="i-search" />
          <input type="search" data-testid="chord-search" value={query} placeholder="코드 이름 (예: Am, cm7, Bb)" aria-label="코드 이름으로 찾기"
            maxLength={SEARCH_MAX} autocomplete="off" autocapitalize="off" spellcheck={false} onInput={(e) => onQuery((e.target as HTMLInputElement).value.slice(0, SEARCH_MAX))} />
          {query ? <button type="button" class="clear-btn" aria-label="검색어 지우기" data-testid="chord-search-clear" onClick={() => onQuery('')}>×</button> : null}
        </label>
        {res.kind === 'list' ? (
          <>
            <p class="group-label" data-testid="search-label">{res.label}</p>
            <ChordRows names={res.names} hit={res.hit} lefty={lefty} onChord={onChord} testid="search-results" known={knownSet} />
          </>
        ) : res.kind === 'none' ? (
          <div class="state" data-testid="search-empty">
            <div class="st-h"><Icon id="i-help" />‘{res.query}’에 맞는 코드가 없습니다</div>
            <p>근음(C D E F G A B, ♯·♭ 포함) 뒤에 종류를 적어 보세요. 예: Am, G7, Cmaj7, F♯m, Bb</p>
            <div class="btns"><button type="button" class="btn" onClick={() => onQuery('')}>검색어 지우기</button></div>
          </div>
        ) : (
          <>
            <p class="group-label">근음으로 전체 보기 · 192개</p>
            <div class="root-chips" role="group" aria-label="근음">
              {ROOT_CHIPS.map((r) => (
                <button type="button" key={r} class="root-chip" data-testid={`root-chip-${r}`} aria-label={`${displayName(r)} 코드 전체 보기`} onClick={() => onRoot(r)}><RootLabel root={r} /></button>
              ))}
            </div>
            <p class="group-label">기초 코드 · 처음 배우는 순서</p>
            <p class="strip-hint" data-testid="finger-legend">그림 아래 숫자는 누를 손가락입니다. <b>1</b> 검지 · <b>2</b> 중지 · <b>3</b> 약지 · <b>4</b> 새끼</p>
            {BASIC_STAGES.map((st, si) => (
              <div key={st.title} class="stage">
                <div class="stage-row">
                  <h2 class="stage-h">{st.title} <small>{st.sub}</small></h2>
                  {knownSet && onKnownMany ? (st.names.every(isKnown)
                    ? <span class="known-mark stage-all" data-testid={`stage-known-${si}`}><Icon id="i-star-fill" /><span class="vh" aria-hidden="true">★</span>모두 할 줄 앎</span>
                    : <button type="button" class="btn ghost known-stage-btn" data-testid={`stage-known-${si}`} aria-label={`${st.title} ${st.names.map(displayName).join(', ')} 모두 할 줄 앎으로 표시`} onClick={() => onKnownMany(st.names)}>모두 할 줄 앎</button>
                  ) : null}
                </div>
                <div class="ch-grid">
                  {st.names.map((n) => {
                    const shape = bestShape(n);
                    const k = isKnown(n);
                    return (
                      <button type="button" key={n} class={`ch-card${k ? ' known' : ''}`} data-testid={`chord-card-${n}`} aria-label={`${displayName(n)} 코드, 난이도 ${DIFFICULTY_LABELS[shape?.difficulty ?? 0] ?? ''}${k ? ', 할 줄 앎' : ''}`} onClick={() => onChord(n)}>
                        <ChordDiagram name={displayName(n)} shape={shape} size={62} lefty={lefty} />
                        <ChordText display={displayName(n)} />
                        {shape ? <DifficultyLabel level={shape.difficulty} /> : null}
                        {k ? <KnownMark /> : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

export function ChordRootScreen({ root, settings, onRoot, onChord, onBack, known }: {
  root: string; settings: AppSettings; onRoot: (r: string) => void; onChord: (n: string) => void; onBack: () => void;
  /** 할 줄 아는 코드(정규화 키, 재작업 하6) */
  known?: string[];
}) {
  const names = namesForRoot(root);
  useEffect(() => { window.scrollTo(0, 0); }, [root]);
  return (
    <div class="screen" data-testid="chord-root">
      <header class="appbar">
        <button type="button" class="btn ghost" data-testid="back" onClick={onBack}><Icon id="i-back" />코드</button>
        <h1 class="small">{displayName(root)} 코드 {names.length}개</h1>
        <span class="appbar-gap" />
      </header>
      <div class="body">
        <div class="root-scroll" role="group" aria-label="근음 바꾸기">
          {ROOT_CHIPS.map((r) => (
            <button type="button" key={r} class="root-chip" aria-pressed={r === root} data-testid={`root-tab-${r}`} onClick={() => onRoot(r)}><RootLabel root={r} /></button>
          ))}
        </div>
        <ChordRows names={names} lefty={settings.hand === 'left'} onChord={onChord} testid="root-list" known={known ? new Set(known) : undefined} />
      </div>
    </div>
  );
}

type Playing = null | { mode: 'strum' } | { mode: 'strings'; string: number | null };

export function ChordDetailScreen({ name, shapeIndex, settings, backLabel, onShape, onBack, onCheck, known, onKnown, onDrill }: {
  name: string; shapeIndex: number; settings: AppSettings; backLabel: string;
  onShape: (i: number) => void; onBack: () => void; onCheck: (shapeIndex: number) => void;
  /** 할 줄 앎 토글(onKnown이 없으면 숨김) */
  known?: boolean; onKnown?: (on: boolean) => void;
  /** 이 코드를 첫 코드로 전환 연습(화면이 없으면 undefined → 숨김) */
  onDrill?: () => void;
}) {
  const shapes = useMemo(() => getShapes(name).slice(0, 3), [name]);
  const idx = Math.min(Math.max(0, shapeIndex), Math.max(0, shapes.length - 1));
  const shape = shapes[idx];
  const lefty = settings.hand === 'left';
  const how = useMemo(() => (shape ? chordHowTo(name, shape, settings.tuning) : null), [name, shape, settings.tuning]);
  const [playing, setPlaying] = useState<Playing>(null);
  useEffect(() => () => stopChordSound(), []);
  useEffect(() => { stopChordSound(); setPlaying(null); window.scrollTo(0, 0); }, [name]);
  const disp = displayName(name);
  const order = lefty ? [3, 2, 1, 0] : [0, 1, 2, 3];
  const notes = how ? stringNotesView(how) : [];
  const lowg = how ? lowGNote(how) : null;
  const hl = playing?.mode === 'strings' ? playing.string : null;

  function play(mode: 'strings' | 'strum') {
    if (!shape) return;
    if (playing && playing.mode === mode) { stopChordSound(); setPlaying(null); return; }
    setPlaying(mode === 'strum' ? { mode } : { mode, string: null });
    playChordSound({
      frets: shape.frets, tuning: settings.tuning, a4: settings.a4, mode,
      onString: mode === 'strings' ? (i) => setPlaying((p) => (p?.mode === 'strings' ? { mode: 'strings', string: i } : p)) : undefined,
      onEnd: () => setPlaying(null),
    });
  }

  return (
    <div class="screen" data-testid="chord-detail" data-chord={name}>
      <header class="appbar">
        <button type="button" class="btn ghost" data-testid="back" onClick={() => { stopChordSound(); onBack(); }}><Icon id="i-back" />{backLabel}</button>
        <span class="appbar-gap" />
      </header>
      <div class="body">
        <div class="ch-head">
          <ChordText display={disp} />
          <div>
            <div class="kind">{chordKind(name)}</div>
            <div class="meta">
              {shape ? <DifficultyLabel level={shape.difficulty} /> : null}
              {shape?.barre ? <span class="tag">바레</span> : null}
              <span class="tag">{tuningLabel(settings)}</span>
            </div>
          </div>
        </div>
        {onKnown || onDrill ? (
          <div class="known-actions">
            {onKnown ? (
              <button type="button" class={`btn known-toggle${known ? ' on' : ''}`} data-testid="known-toggle" aria-pressed={!!known} onClick={() => onKnown(!known)}>
                <Icon id={known ? 'i-star-fill' : 'i-star'} /><span class="vh" aria-hidden="true">{known ? '★' : '☆'}</span>할 줄 앎
              </button>
            ) : null}
            {onDrill ? (
              <button type="button" class="btn" data-testid="drill-from-chord" onClick={() => { stopChordSound(); setPlaying(null); onDrill(); }}>
                <Icon id="i-swap" />이 코드로 전환 연습
              </button>
            ) : null}
          </div>
        ) : null}
        <div class="dg-card">
          <ChordDiagram name={disp} shape={shape} size={200} lefty={lefty} highlight={hl} />
          {how ? (
            <div class="str-notes" style={{ '--sn-w': `${Math.round(diagramStringGap(200, shape?.baseFret ?? 1) * 4)}px` } as Record<string, string>}
              aria-label={`줄별 소리: ${[0, 1, 2, 3].map((i) => `${STRING_LABELS[i]} ${notes[i]!.name} ${notes[i]!.role}`).join(', ')}`}>
              {order.map((i) => (
                <div key={i} class={`${notes[i]!.root ? 'root' : ''}${hl === i ? ' playing' : ''}`.trim() || undefined}><b>{notes[i]!.name}</b><span>{notes[i]!.role}</span></div>
              ))}
            </div>
          ) : null}
          {lowg ? <p class="lowg-note">{lowg}</p> : null}
        </div>
        {shapes.length > 1 ? (
          <div class="shape-seg">
            <Seg label="다른 운지" testid="shape-seg" value={String(idx)} options={shapeOptions(shapes)} onChange={(v) => { stopChordSound(); setPlaying(null); onShape(Number(v)); }} />
          </div>
        ) : null}
        {shape ? (
          <div class="snd">
            <button type="button" class="btn" data-testid="play-strings" aria-pressed={playing?.mode === 'strings'} onClick={() => play('strings')}>
              {playing?.mode === 'strings' ? <><Icon id="i-stop" />멈춤{playing.string !== null ? ` · ${STRING_LABELS[playing.string]}` : ''}</> : <><Icon id="i-play" />한 줄씩 듣기</>}
            </button>
            <button type="button" class="btn" data-testid="play-strum" aria-pressed={playing?.mode === 'strum'} onClick={() => play('strum')}>
              {playing?.mode === 'strum' ? <><Icon id="i-stop" />멈춤</> : <><Icon id="i-down" />스트럼 듣기</>}
            </button>
          </div>
        ) : null}
        {how ? (
          <>
            <section class="sec-card">
              <h2>잡는 순서</h2>
              <ol class="howto" data-testid="howto-steps">
                {how.steps.map((s, i) => {
                  const b = stepBadge(s);
                  return <li key={i}><span class={`fbadge${b.kind === 'finger' ? '' : b.kind === 'strum' ? ' move' : ` ${b.kind}`}`} aria-hidden="true">{b.label}</span><span class="txt">{s}</span></li>;
                })}
              </ol>
            </section>
            {visibleTips(how.steps, how.tips).length ? (
              <section class="sec-card">
                <h2>잡기 팁</h2>
                <ul class="tips" data-testid="howto-tips">{visibleTips(how.steps, how.tips).map((t, i) => <li key={i}>{t}</li>)}</ul>
              </section>
            ) : null}
            <section class="sec-card">
              <h2>구성음</h2>
              <div class="tones">
                {how.tones.map((t) => <div key={t.name} class={`tone${t.isRoot ? ' root' : ''}`}><b>{displayName(t.name)}</b><span>{t.role}</span></div>)}
              </div>
              {how.toneSummary ? <p class="foot-note" data-testid="tone-summary">{unicodeNotes(how.toneSummary)}</p> : null}
            </section>
          </>
        ) : null}
      </div>
      {shape ? (
        <div class="bottom-cta">
          <button type="button" class="btn primary l block" data-testid="check-start" onClick={() => { stopChordSound(); setPlaying(null); onCheck(idx); }}>
            <Icon id="i-mic" />잡고 쳐서 확인하기
          </button>
        </div>
      ) : null}
    </div>
  );
}
