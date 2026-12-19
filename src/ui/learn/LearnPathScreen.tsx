/** 배우기 길 화면(설계 2.5, 시안 f06): 다음 곡 카드 + 단계 5개(접고 펴기). 코드 칩 → 코드 상세, 곡 → 곡 화면 */
import { Banner } from '../Common.tsx';
import { Icon } from '../Icons.tsx';
import type { LearnPathScreenProps } from './contract.ts';
import { reasonText, type LearnState, type PathSong, type PathStage, type Recommendation } from './learn-path.ts';
import { KeepParens, NowIcon, titleOf, useLearn } from './parts.tsx';
import './learn.css';

type StageState = 'done' | 'now' | 'todo';

function stageState(st: LearnState, p: PathStage): StageState {
  if (p.newChords.every((c) => st.knownSet.has(c))) return 'done';
  return p.n === st.current ? 'now' : 'todo';
}

function SongRows({ list, st, rec, onOpenSong, support }: { list: PathSong[]; st: LearnState; rec: Recommendation; onOpenSong(id: string): void; support?: boolean }) {
  return (
    <ul class={`lp-songs${support ? ' lp-support' : ''}`}>
      {list.map((s) => {
        const isRec = !support && s.id === rec.songId;
        const played = st.played.has(s.id);
        return (
          <li key={s.id}>
            <button type="button" class={`lp-song${isRec ? ' rec' : ''}`} data-testid="learn-song" data-song-id={s.id} onClick={() => onOpenSong(s.id)}>
              <span class="grow"><span class="t"><KeepParens text={s.title} /></span><span class="s">{s.names.join(' ')}</span></span>
              {isRec ? <span class="jd rec"><NowIcon />다음 곡</span>
                : played ? <span class="jd ok"><Icon id="i-ok" />연습함</span> : null}
              <Icon id="i-chev" class="chev" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function LearnPathScreen(props: LearnPathScreenProps) {
  const { st, rec } = useLearn(props);
  if (props.sessions === null) return null;
  return (
    <div class="screen" data-testid="learn-screen">
      <header class="appbar">
        <button type="button" class="btn ghost" data-testid="back" onClick={props.onBack}><Icon id="i-back" />라이브러리</button>
        <span class="appbar-gap" />
      </header>
      <div class="body">
        <h1 class="song-title">배우기 길</h1>
        <p class="lp-intro">코드를 조금씩 늘려 가는 곡 순서입니다. 할 줄 아는 코드와 연습 기록으로 다음 곡을 고릅니다.</p>
        <div class="lp-card">
          {rec.songId ? (
            <button type="button" class="lp-next" data-testid="learn-next" data-song-id={rec.songId} data-reason={rec.reason} onClick={() => props.onOpenSong(rec.songId!)}>
              <span class="grow"><span class="k">다음 곡</span><span class="t">{titleOf(st, rec.songId)}</span><span class="why">{reasonText(rec)}</span></span>
              <Icon id="i-chev" class="chev" />
            </button>
          ) : <p class="lp-none" data-testid="learn-next" data-reason="none">{reasonText(rec)}</p>}
        </div>
        {st.path.map((p) => {
          const state = stageState(st, p);
          return (
            <details key={p.n} class={`lp-stage ${state}`} data-testid={`learn-stage-${p.n}`} data-state={state} open={state === 'now'}>
              <summary>
                <span class="n num" aria-hidden="true">{p.n}</span>
                <span class="grow"><b><span class="lp-sr">{p.n}단계 </span>{p.name}</b><small>{p.newChords.join(' · ')} · <span class="nowrap">곡 {p.songs.length}</span></small></span>
                {state === 'done' ? <span class="jd ok"><Icon id="i-ok" />마침</span>
                  : state === 'now' ? <span class="jd now"><NowIcon />지금 단계</span> : null}
              </summary>
              <div class="lp-in">
                {p.n === 5 ? (
                  <Banner kind="unsure" title="바레 코드가 나옵니다" testid="learn-barre">
                    검지로 여러 줄을 한꺼번에 누르는 코드입니다. 4단계까지의 코드를 모두 익히고 1~4단계 곡을 쳐 본 뒤에 다음 곡으로 추천합니다.
                  </Banner>
                ) : null}
                {p.n === 4 ? (
                  <p class="lp-note" data-testid="learn-short-barre">D7·Gmaj7은 검지로 2~3줄만 누르는 짧은 바레입니다. 5단계의 바레 코드(Bm·Bb)보다 쉬워 이 단계에 둡니다.</p>
                ) : null}
                <p class="lp-lbl">이 단계에서 배우는 코드</p>
                <div class="lp-chords">
                  {p.newChords.map((c) => {
                    const known = st.knownSet.has(c);
                    return (
                      <button key={c} type="button" class={`lp-chord${known ? ' known' : ''}`} data-testid={`learn-chord-${c}`}
                        aria-label={known ? `${c} 코드, 할 줄 앎` : `${c} 코드, 아직`} onClick={() => props.onChord(c)}>
                        {known ? <Icon id="i-ok" /> : null}{c}<small>{known ? '할 줄 앎' : '아직'}</small>
                      </button>
                    );
                  })}
                </div>
                <p class="lp-lbl">곡</p>
                <SongRows list={p.songs} st={st} rec={rec} onOpenSong={props.onOpenSong} />
                {p.support.length || (p.n === 1 && props.onDrill) ? <p class="lp-lbl">보조 연습(코드 진행)</p> : null}
                {p.support.length ? <SongRows list={p.support} st={st} rec={rec} onOpenSong={props.onOpenSong} support /> : null}
                {p.n === 1 && props.onDrill ? (
                  <ul class="lp-songs">
                    <li>
                      <button type="button" class="lp-song" data-testid="learn-drill" onClick={() => props.onDrill!(['C', 'G7'])}>
                        <span class="grow"><span class="t">전환 연습 C ↔ G7</span><span class="s">두 코드를 번갈아 잡는 연습입니다</span></span>
                        <Icon id="i-chev" class="chev" />
                      </button>
                    </li>
                  </ul>
                ) : null}
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}
