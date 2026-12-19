/**
 * 연습 기록 화면(개발팀 I, 4차 U2): 주 단위 연속·함께한 날(리텐션 1차 ①②), 이번 주(월~일), 최근 7일 막대, 자주 틀린 코드·안 울린 줄, 최근 기록 목록(누르면 곡/전환 연습), 항목별 삭제(확인 1회).
 * 계산은 history-model.ts(순수 함수). 날짜는 기기 현지 날짜.
 */
import { useState } from 'preact/hooks';
import type { PracticeSession } from '../store/types.ts';
import { STRING_LABELS } from '../music/howto.ts';
import { Banner, ChordText, Dialog } from './Common.tsx';
import { Icon } from './Icons.tsx';
import { displayName } from './chords-model.ts';
import { GOAL_CHOICES, goalView, type PracticeGoal } from '../practice/practice-goal.ts';
import { Seg } from './Common.tsx';
import { FINISH_MATCH_MIN, finishedSongs } from '../practice/song-history.ts';
import { minutesLabel } from '../practice/result-share.ts';
import {
  durationLabel, hasEstimate, last7Days, localClock, recentItems, totalDays, weakChords, weakStrings, weekStreak, weekSummary, type Clock, type RecentItem,
} from './history-model.ts';

/** 오늘의 연습 목표 카드: 진행 막대 + 목표 고르기(없음·5~30분) */
function GoalCard({ sessions, goal, onGoal, now, clock }: { sessions: PracticeSession[]; goal: PracticeGoal | null; onGoal: (g: PracticeGoal | null) => void; now: number; clock: Clock }) {
  const v = goalView(sessions, goal, now, clock);
  const opts = [{ value: '0', label: '없음' }, ...GOAL_CHOICES.map((m) => ({ value: String(m), label: `${m}분` }))];
  return (
    <section class={`sec-card goal-card${v.reached ? ' reached' : ''}`} data-testid="goal-card" data-reached={v.reached ? '1' : '0'}>
      <h2>오늘의 연습</h2>
      <p class="goal-text" data-testid="goal-text">{v.text}</p>
      {v.goal ? <div class="goal-bar" role="progressbar" aria-valuemin={0} aria-valuemax={v.goal} aria-valuenow={Math.min(v.doneMin, v.goal)} aria-label="오늘 목표 진행"><span style={{ width: `${Math.round(v.ratio * 100)}%` }} /></div> : null}
      <p class="foot-note">하루 목표</p>
      <Seg label="하루 목표" value={String(goal?.minutes ?? 0)} testid="goal-seg" options={opts}
        onChange={(x) => onGoal(x === '0' ? null : { v: 1, minutes: Number(x) as PracticeGoal['minutes'] })} />
    </section>
  );
}

export function HistoryScreen({ sessions, songs, onBack, onOpenSong, onOpenDrill, onDelete, clock, now, goal, onGoal }: {
  /** null = 불러오는 중 */
  sessions: PracticeSession[] | null;
  songs: { id: string; title: string }[];
  onBack: () => void;
  onOpenSong: (id: string) => void;
  /** 없으면(전환 연습 화면이 아직 없음) 전환 연습 항목은 누를 수 없다 */
  onOpenDrill?: (pair: [string, string]) => void;
  onDelete: (id: string) => Promise<void>;
  clock?: Clock;
  now?: number;
  /** 추천안 1차: 오늘의 연습 목표(없으면 목표 카드 안 보임) */
  goal?: PracticeGoal | null; onGoal?: (g: PracticeGoal | null) => void;
}) {
  const [deleting, setDeleting] = useState<RecentItem | null>(null);
  const ck = clock ?? localClock();
  const t = now ?? Date.now();

  let content;
  if (sessions === null) {
    content = <p class="muted" data-testid="history-loading" role="status">기록을 불러오는 중입니다…</p>;
  } else if (sessions.length === 0) {
    content = (
      <div class="state" data-testid="history-empty">
        <div class="st-h"><Icon id="i-wait" />아직 연습 기록이 없습니다</div>
        <p>곡 화면의 [연습 시작]이나 코드 탭의 '코드 전환 연습'을 마치면 여기에 날짜별로 쌓입니다.</p>
      </div>
    );
  } else {
    const streak = weekStreak(sessions, t, ck);
    const total = totalDays(sessions, t, ck);
    const week = weekSummary(sessions, t, ck);
    const bars = last7Days(sessions, t, ck);
    const maxSec = Math.max(1, ...bars.map((b) => b.sec));
    const weak = weakChords(sessions, t, ck);
    const strings = weakStrings(sessions, t, ck);
    const items = recentItems(sessions, songs, ck);
    const finished = finishedSongs(sessions).map((f) => ({ ...f, title: songs.find((x) => x.id === f.songId)?.title ?? null })).filter((f) => f.title !== null);
    content = (
      <>
        {onGoal ? <GoalCard sessions={sessions} goal={goal ?? null} onGoal={onGoal} now={t} clock={ck} /> : null}
        <div class="hist-stats">
          <div class="hist-stat" data-testid="history-streak" data-weeks={streak}>
            {streak ? (
              <>
                <span class="lbl">매주 연습</span>
                <b class="num">{streak}주째</b>
                <small>한 주에 하루만 쳐도 이어집니다</small>
              </>
            ) : (
              <>
                <span class="lbl">지금까지</span>
                <b class="num">{total.days}일</b>
                <small>연습한 날</small>
              </>
            )}
          </div>
          <div class="hist-stat" data-testid="history-week">
            <span class="lbl">이번 주(월~일)</span>
            <b class="num">{week.days}일</b>
            <small>총 {durationLabel(week.sec)}</small>
          </div>
        </div>
        {total.days > 0 && streak > 0 ? <p class="hist-total" data-testid="history-total">우쿨렐레와 함께한 날 총 <b class="num">{total.days}일</b> · {total.since}부터</p> : null}

        <details class="sec-card hist-finished" data-testid="history-finished">
          <summary>끝까지 쳐 본 곡 <b class="num">{finished.length}곡</b></summary>
          {finished.length ? (
            <ul>
              {finished.map((f) => (
                <li key={f.songId}><button type="button" data-testid="history-finished-item" onClick={() => onOpenSong(f.songId)}>
                  <span>{f.title}</span><small>{(() => { const p = ck.parts(f.firstAt); return `${p.y}. ${p.mo}. ${p.d}.`; })()}</small>
                </button></li>
              ))}
            </ul>
          ) : <p class="muted">아직 없습니다.</p>}
          <p class="foot-note">코드 {Math.round(FINISH_MATCH_MIN * 100)}% 이상으로 처음부터 끝까지 친 곡(구간 반복 제외)</p>
        </details>

        <section class="sec-card">
          <h2>최근 7일</h2>
          <ol class="hist-bars" data-testid="history-bars" aria-label="최근 7일 연습 시간">
            {bars.map((b) => (
              <li key={b.day} class={[b.today ? 'today' : '', b.played ? 'played' : ''].filter(Boolean).join(' ') || undefined} aria-label={`${b.dayOfMonth}일 ${b.label}요일 ${durationLabel(b.sec)}`}>
                <span class="v num" aria-hidden="true">{b.valueLabel}</span>
                <span class="bar-track" aria-hidden="true"><span class="bar" style={{ height: `${b.played ? Math.max(8, Math.round((b.sec / maxSec) * 100)) : 0}%` }} /></span>
                <span class="d" aria-hidden="true">{b.label}<small>{b.dayOfMonth}</small></span>
              </li>
            ))}
          </ol>
          <p class="foot-note">단위: 분(1분 미만은 {'<1'})</p>
        </section>

        <section class="sec-card" data-testid="history-weak-chords">
          <h2>자주 틀린 코드 <small>최근 30일</small></h2>
          {weak.length ? (
            <ul class="hist-weak">
              {weak.map((w) => (
                <li key={w.name}>
                  <ChordText display={displayName(w.name)} />
                  <span>{w.judged}번 중 <b>{w.wrong}번 틀림</b></span>
                </li>
              ))}
            </ul>
          ) : <p class="muted">아직 없습니다(한 코드를 5번 이상 판정받으면 계산합니다).</p>}
        </section>

        <section class="sec-card" data-testid="history-weak-strings">
          <h2>자주 안 울린 줄 <small>최근 30일</small></h2>
          {strings.length ? (
            <ul class="hist-weak">
              {strings.map((s) => <li key={s.stringIdx}><b>{STRING_LABELS[s.stringIdx]}</b><span>{s.count}번 안 울림</span></li>)}
            </ul>
          ) : <p class="muted">아직 없습니다.</p>}
        </section>

        <div class="group-label">최근 기록</div>
        <ul class="list" data-testid="history-list">
          {items.map((it) => {
            const open = it.drill ? (onOpenDrill ? () => onOpenDrill(it.drill!) : null) : it.songId ? () => onOpenSong(it.songId!) : null;
            const inner = (
              <>
                <span class="grow">
                  <span class="t">{it.title}</span>
                  <span class="s">{it.when}</span>
                </span>
                {it.playSec !== null ? (
                  <span class="hist-pct" data-testid="history-play"><span>따라 치기 <b class="num">{minutesLabel(it.playSec)}</b></span></span>
                ) : (
                <span class="hist-pct" aria-label={`코드 맞음 ${it.chordPct ?? '없음'}${it.chordPct === null ? '' : '퍼센트'}, 박자 ${it.timingPct ?? '없음'}${it.timingPct === null ? '' : '퍼센트'}`}>
                  <span>코드 <b class="num">{it.chordPct === null ? '–' : `${it.chordPct}%`}</b></span>
                  <span>박자 <b class="num">{it.timingPct === null ? '–' : `${it.timingPct}%`}</b></span>
                </span>
                )}
              </>
            );
            return (
              <li key={it.id} class="row" data-testid="history-item" data-kind={it.drill ? 'drill' : it.playSec !== null ? 'play' : 'song'}>
                {open ? <button type="button" class="row-main" onClick={open}>{inner}</button> : <div class="row-main static">{inner}</div>}
                <button type="button" class="btn icon ghost" aria-label={`${it.title} ${it.when} 기록 지우기`} data-testid="history-delete" onClick={() => setDeleting(it)}><Icon id="i-close" /></button>
              </li>
            );
          })}
        </ul>
        {hasEstimate(sessions) ? <p class="foot-note" data-testid="history-estimate-note">이전 기록은 추정치 포함</p> : null}
      </>
    );
  }

  return (
    <div class="screen" data-testid="history-screen">
      <header class="appbar">
        <button type="button" class="btn ghost" data-testid="back" onClick={onBack}><Icon id="i-back" />라이브러리</button>
        <h1 class="small">연습 기록</h1>
        <span class="appbar-gap" />
      </header>
      <div class="body">{content}</div>
      {deleting ? (
        <Dialog title="기록 지우기" onClose={() => setDeleting(null)} testid="history-delete-dialog">
          <Banner kind="unsure" title={`${deleting.title} · ${deleting.when}`}>이 연습 기록 하나를 지웁니다. 되돌릴 수 없습니다.</Banner>
          <div class="btns2">
            <button type="button" class="btn danger" data-testid="history-confirm-delete" onClick={async () => { const id = deleting.id; setDeleting(null); await onDelete(id); }}>지우기</button>
            <button type="button" class="btn" onClick={() => setDeleting(null)}>취소</button>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}
