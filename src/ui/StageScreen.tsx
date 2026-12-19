/**
 * 공연 일정(리텐션 1차 ⑦, 대표 의견 12. 19.): 목록 / 새로 넣기·고치기(이름·날짜·준비곡) / 지우기(확인 1회).
 * 준비곡마다 이번 주 연습했는지 표시(기록에서 자동). '남은 날 보기'는 켤 때만. 라이브러리 맨 위 카드(StageCard)도 여기.
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { PracticeSession } from '../store/types.ts';
import { Banner, Dialog } from './Common.tsx';
import { Icon } from './Icons.tsx';
import { DateField } from './DateField.tsx';
import { localClock, type Clock } from './history-model.ts';
import { track } from '../analytics/index.ts';
import {
  cleanStageTitle, dateDay, dateLabel, isDate, leftText, newStageId, practicedThisWeek, stageCard, upsertStage, type StageCardView,
  STAGE_PLACE_MAX, STAGE_SONGS_MAX, STAGE_TITLE_MAX, cleanStageText, type StageEvent,
} from '../stage/stage.ts';
import { shareText, type ShareResult } from '../practice/result-share.ts';
import { appBaseUrl, calendarParts, drawInvite, INVITE_H, INVITE_W, inviteText, stageIcs, timeLabel } from '../stage/stage-share.ts';
import './styles/stage.css';

export interface StageSong { id: string; title: string }

/** 오늘 'YYYY-MM-DD'(기기 현지 날짜) */
function todayStr(): string { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

type Mode = { kind: 'list' } | { kind: 'edit'; id?: string };

export function StageScreen({ stages, songs, sessions, onSave, onBack, onOpenSong, initialEdit, clock, now }: {
  stages: StageEvent[];
  songs: StageSong[];
  sessions: readonly PracticeSession[];
  onSave: (next: StageEvent[]) => void;
  onBack: () => void;
  onOpenSong: (id: string) => void;
  /** 처음부터 새 일정 넣기로 */
  initialEdit?: boolean;
  clock?: Clock; now?: number;
}) {
  const ck = clock ?? localClock();
  const t = now ?? Date.now();
  const [mode, setMode] = useState<Mode>(initialEdit ? { kind: 'edit' } : { kind: 'list' });
  const [deleting, setDeleting] = useState<StageEvent | null>(null);
  const [sharing, setSharing] = useState<StageEvent | null>(null);
  const byId = useMemo(() => new Map(songs.map((s) => [s.id, s])), [songs]);

  if (mode.kind === 'edit') {
    const cur = mode.id ? stages.find((x) => x.id === mode.id) : undefined;
    return <StageEditor ev={cur} songs={songs} onCancel={() => setMode({ kind: 'list' })}
      onDone={(ev) => { onSave(upsertStage(stages, ev)); if (!cur) track('stage-set'); setMode({ kind: 'list' }); }} />;
  }

  const today = ck.day(t);
  const upcoming = stages.filter((e) => dateDay(e.date) >= today);
  const past = stages.filter((e) => dateDay(e.date) < today).reverse();
  const card = (e: StageEvent, isPast: boolean) => {
    const done = practicedThisWeek(sessions, e.songIds, t, ck);
    const left = dateDay(e.date) - today;
    const list = e.songIds.filter((id) => byId.has(id));
    return (
      <li key={e.id} class={`sec-card stage-item${isPast ? ' past' : ''}`} data-testid="stage-item" data-id={e.id}>
        <div class="stage-head">
          <CalTile date={e.date} />
          <span class="grow"><span class="stage-title">{e.title}</span>
            {e.time || e.place ? <span class="stage-meta" data-testid="stage-meta">{[timeLabel(e.time), e.place].filter(Boolean).join(' · ')}</span> : null}
            {!isPast && e.showLeft ? <small class="stage-left" data-testid="stage-left">{leftText(left)}</small> : null}
            {e.lessonId ? <small class="stage-from">수업 묶음으로 받은 일정</small> : null}</span>
        </div>
        {list.length ? (
          <ul class="stage-songs" aria-label="준비곡">
            {list.map((id) => (
              <li key={id}><button type="button" class="stage-song" data-testid="stage-song" data-id={id} data-done={done.has(id) ? '1' : '0'} onClick={() => onOpenSong(id)}>
                <span class="grow">{byId.get(id)!.title}</span>
                {done.has(id) ? <span class="stage-check"><Icon id="i-ok" />이번 주 연습함</span> : null}
                <Icon id="i-chev" class="chev" />
              </button></li>
            ))}
          </ul>
        ) : <p class="muted">준비곡이 없습니다.</p>}
        {!isPast ? <button type="button" class="btn block stage-share-btn" data-testid="stage-share" onClick={() => setSharing(e)}><Icon id="i-up" />초대장 보내기</button> : null}
        <div class="stage-actions">
          {!isPast ? (
            <label class="stage-toggle"><input type="checkbox" data-testid="stage-showleft" checked={!!e.showLeft}
              onChange={(x) => onSave(upsertStage(stages, { ...e, showLeft: (x.target as HTMLInputElement).checked || undefined }))} />남은 날 보기</label>
          ) : <span />}
          <button type="button" class="btn small" data-testid="stage-edit" onClick={() => setMode({ kind: 'edit', id: e.id })}>고치기</button>
          <button type="button" class="btn small ghost" data-testid="stage-delete" onClick={() => setDeleting(e)}>지우기</button>
        </div>
      </li>
    );
  };

  return (
    <div class="screen" data-testid="stage-screen">
      <header class="appbar">
        <button type="button" class="btn ghost" data-testid="back" onClick={onBack}><Icon id="i-back" />라이브러리</button>
        <h1 class="small">공연 일정</h1>
        <span class="appbar-gap" />
      </header>
      <div class="body">
        <p class="known-hint">발표회·봉사 공연·동호회 공연 날짜와 준비곡을 넣어 두면, 라이브러리 맨 위에 보이고 준비곡을 이번 주에 연습했는지 표시됩니다.</p>
        <button type="button" class="btn primary l block" data-testid="stage-new" onClick={() => setMode({ kind: 'edit' })}>공연 일정 넣기</button>
        {stages.length === 0 ? <p class="empty-search" data-testid="stage-empty">아직 공연 일정이 없습니다.</p> : null}
        {upcoming.length ? <ul class="stage-list" data-testid="stage-upcoming">{upcoming.map((e) => card(e, false))}</ul> : null}
        {past.length ? (<><div class="group-label">지난 공연</div><ul class="stage-list" data-testid="stage-past">{past.map((e) => card(e, true))}</ul></>) : null}
      </div>
      {sharing ? <StageShareDialog ev={sharing} songTitles={sharing.songIds.map((id) => byId.get(id)?.title).filter((x): x is string => !!x)} onClose={() => setSharing(null)} /> : null}
      {deleting ? (
        <Dialog title="공연 일정 지우기" onClose={() => setDeleting(null)} testid="stage-delete-dialog">
          <Banner kind="unsure" title={`${dateLabel(deleting.date)} ${deleting.title}`}>이 일정만 지웁니다. 곡과 연습 기록은 그대로 남습니다.</Banner>
          <div class="btns2">
            <button type="button" class="btn danger" data-testid="stage-delete-ok" onClick={() => { const id = deleting.id; setDeleting(null); onSave(stages.filter((x) => x.id !== id)); }}>지우기</button>
            <button type="button" class="btn" onClick={() => setDeleting(null)}>취소</button>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}

/** 달력 한 장 모양 날짜(월 띠 + 큰 날짜 + 요일) */
export function CalTile({ date, small }: { date: string; small?: boolean }) {
  const c = calendarParts(date);
  return (
    <span class={`cal-tile${small ? ' small' : ''}`} data-testid="cal-tile">
      <span class="sr-only">{dateLabel(date)} </span>
      <span class="cal-m" aria-hidden="true">{c.month}</span>
      <span class="cal-d" aria-hidden="true">{c.day}</span>
      <span class="cal-w" aria-hidden="true">{c.weekday}</span>
    </span>
  );
}

/** 대표 의견(12. 19.) 반영: 초대장 그림 + 글로 보내기, 내 달력에 넣기 */
function StageShareDialog({ ev, songTitles, onClose }: { ev: StageEvent; songTitles: string[]; onClose: () => void }) {
  const [msg, setMsg] = useState('');
  const [img, setImg] = useState<string | null>(null);
  const blob = useRef<Blob | null>(null);
  const input = { title: ev.title, date: ev.date, time: ev.time, place: ev.place, songTitles, appUrl: appBaseUrl() };
  const text = inviteText(input);
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        await Promise.all(['700 76px UkeGowunB', '800 132px UkeSansA', '500 36px UkeSansA'].map((f) => document.fonts?.load(f).catch(() => undefined)));
        const cv = document.createElement('canvas'); cv.width = INVITE_W; cv.height = INVITE_H;
        const ctx = cv.getContext('2d'); if (!ctx) return;
        drawInvite(ctx, input);
        const b = await new Promise<Blob | null>((res) => cv.toBlob(res, 'image/png'));
        if (!alive) return;
        blob.current = b;
        setImg(cv.toDataURL('image/png'));
      } catch { /* 그림을 못 만들면 글만 보낸다 */ }
    })();
    return () => { alive = false; };
  }, [ev.id, ev.title, ev.date, ev.time, ev.place, songTitles.join('|')]);
  const done = (r: ShareResult) => {
    if (r === 'shared' || r === 'copied') track('stage-share');
    setMsg(r === 'copied' ? '글을 복사했습니다. 카카오톡 대화창에 붙여 넣으세요.' : r === 'failed' ? '보내지 못했습니다. 글을 길게 눌러 복사하세요.' : r === 'shared' ? '보냈습니다.' : '');
  };
  const sendCard = async () => {
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (blob.current && nav.share) {
      const file = new File([blob.current], '초대장.png', { type: 'image/png' });
      if (nav.canShare?.({ files: [file] })) {
        try { await nav.share({ files: [file], text }); done('shared'); return; } catch (e) { if ((e as { name?: string }).name === 'AbortError') { done('cancelled'); return; } }
      }
    }
    done(await shareText(text));
  };
  const addCalendar = async () => {
    const ics = stageIcs({ ...input, id: ev.id });
    const file = new File([ics], 'ukulele-concert.ics', { type: 'text/calendar' });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    track('stage-calendar');
    if (nav.share && nav.canShare?.({ files: [file] })) { try { await nav.share({ files: [file] }); return; } catch { /* 아래 내려받기로 */ } }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = 'ukulele-concert.ics';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  return (
    <Dialog title="초대장 보내기" onClose={onClose} testid="stage-share-dialog">
      <div class="invite-preview" data-testid="invite-preview">
        {img ? <img src={img} alt={`${ev.title} 초대장`} data-testid="invite-img" /> : <div class="invite-wait">초대장을 만드는 중입니다</div>}
      </div>
      <div class="btns2">
        <button type="button" class="btn primary" data-testid="stage-share-send" onClick={() => void sendCard()}>초대장 보내기</button>
        <button type="button" class="btn" data-testid="stage-share-text-send" onClick={async () => done(await shareText(text))}>글로 보내기</button>
      </div>
      <button type="button" class="btn ghost block" data-testid="stage-calendar" onClick={() => void addCalendar()}><Icon id="i-calendar" />내 달력에 넣기</button>
      {msg ? <p class="foot-note" data-testid="stage-share-msg" role="status">{msg}</p> : null}
      <details class="invite-text-box"><summary>보낼 글 보기</summary><pre class="res-share-text" data-testid="stage-share-text">{text}</pre></details>
      {!ev.time || !ev.place ? <p class="foot-note">시간과 장소는 '고치기'에서 넣을 수 있습니다.</p> : null}
    </Dialog>
  );
}

function StageEditor({ ev, songs, onCancel, onDone }: { ev?: StageEvent; songs: StageSong[]; onCancel: () => void; onDone: (ev: StageEvent) => void }) {
  const [name, setName] = useState(ev?.title ?? '');
  const [date, setDate] = useState(ev?.date ?? '');
  const [time, setTime] = useState(ev?.time ?? '');
  const [place, setPlace] = useState(ev?.place ?? '');
  const [picked, setPicked] = useState<string[]>(ev?.songIds ?? []);
  const [q, setQ] = useState('');
  const shown = songs.filter((s) => !q.trim() || s.title.toLowerCase().includes(q.trim().toLowerCase()));
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= STAGE_SONGS_MAX ? p : [...p, id]));
  const ok = isDate(date);
  return (
    <div class="screen" data-testid="stage-edit">
      <header class="appbar">
        <button type="button" class="btn ghost" onClick={onCancel}><Icon id="i-back" />취소</button>
        <h1 class="small">{ev ? '공연 일정 고치기' : '공연 일정 넣기'}</h1>
        <span class="appbar-gap" />
      </header>
      <div class="body">
        <label class="field">
          <span class="lbl">공연 이름</span>
          <input type="text" maxLength={STAGE_TITLE_MAX} placeholder="예: 송년 발표회" value={name} data-testid="stage-name" onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        </label>
        <label class="field">
          <span class="lbl">날짜</span>
          <DateField value={date} min={ev ? undefined : todayStr()} testid="stage-date" onChange={setDate} />
        </label>
        <label class="field">
          <span class="lbl">시간(넣지 않아도 됩니다)</span>
          <input type="time" value={time} data-testid="stage-time" onInput={(e) => setTime((e.target as HTMLInputElement).value)} />
        </label>
        <label class="field">
          <span class="lbl">장소(넣지 않아도 됩니다)</span>
          <input type="text" maxLength={STAGE_PLACE_MAX} placeholder="예: ○○ 복지관 강당" value={place} data-testid="stage-place" onInput={(e) => setPlace((e.target as HTMLInputElement).value)} />
        </label>
        <p class="foot-note">시간과 장소는 이 휴대폰에만 저장되고, 초대장을 보낼 때만 함께 갑니다.</p>
        <p class="known-hint">준비곡을 고르세요(최대 {STAGE_SONGS_MAX}곡, 고르지 않아도 됩니다).</p>
        <label class="search">
          <Icon id="i-search" />
          <input type="search" placeholder="제목으로 찾기" aria-label="제목으로 찾기" value={q} data-testid="stage-search" onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        </label>
        <ul class="list" data-testid="stage-pick-list">
          {shown.map((s) => {
            const n = picked.indexOf(s.id);
            return (
              <li class="row" key={s.id}>
                <button type="button" class={`row-main pick${n >= 0 ? ' on' : ''}`} role="checkbox" aria-checked={n >= 0} data-testid="stage-pick" data-id={s.id} onClick={() => toggle(s.id)}>
                  <span class="key num pick-no">{n >= 0 ? n + 1 : ''}</span>
                  <span class="grow"><span class="t">{s.title}</span></span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <div class="lesson-foot">
        <button type="button" class="btn primary l block" data-testid="stage-save" disabled={!ok}
          onClick={() => onDone({ ...(ev ?? {}), id: ev?.id ?? newStageId(), title: cleanStageTitle(name) || '공연', date, songIds: picked, at: ev?.at ?? Date.now(),
            time: /^\d{2}:\d{2}$/.test(time) ? time : undefined, place: cleanStageText(place, STAGE_PLACE_MAX) || undefined,
            ...(ev && ev.date !== date ? { doneSeen: undefined } : {}) })}>
          {ok ? '저장' : '날짜를 넣어 주세요'}
        </button>
      </div>
    </div>
  );
}

/** 라이브러리 맨 위 카드: 가장 가까운 공연(날짜·준비곡·이번 주 연습 횟수) 또는 공연 뒤 '잘 마치셨어요' 한 번 */
export function StageCard({ stages, sessions, songs, onOpen, onSeenDone, clock, now }: {
  stages: StageEvent[]; sessions: readonly PracticeSession[]; songs: StageSong[];
  onOpen: () => void;
  /** 검토 중4: '잘 마치셨어요'는 한 번만. 보인 순간 본 것으로 저장(이번 화면에서는 [닫기] 전까지 남김) */
  onSeenDone: (id: string) => void;
  clock?: Clock; now?: number;
}) {
  const ck = clock ?? localClock();
  const v = stageCard(stages, sessions, now ?? Date.now(), ck);
  const [shownDone, setShownDone] = useState<Extract<StageCardView, { kind: 'done' }> | null>(null);
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    if (v?.kind === 'done' && shownDone?.ev.id !== v.ev.id) { setShownDone(v); setClosed(false); track('stage-done'); onSeenDone(v.ev.id); }
  }, [v?.kind, v?.ev.id]);
  if (shownDone && !closed) {
    return (
      <section class="stage-card done" data-testid="stage-card" data-kind="done">
        <p class="stage-card-main">무대 잘 마치셨어요.{shownDone.prepDays ? ` 준비하며 연습한 날 ${shownDone.prepDays}일.` : ''}</p>
        <p class="stage-card-sub">{dateLabel(shownDone.ev.date)} {shownDone.ev.title}</p>
        <button type="button" class="btn small" data-testid="stage-card-close" onClick={() => setClosed(true)}>닫기</button>
      </section>
    );
  }
  if (!v || v.kind === 'done') return null;
  const titles = v.ev.songIds.map((id) => songs.find((s) => s.id === id)?.title).filter(Boolean) as string[];
  return (
    <button type="button" class="stage-card next" data-testid="stage-card" data-kind="next" onClick={onOpen}>
      <CalTile date={v.ev.date} small />
      <span class="stage-card-txt">
      {/* 12. 19. 전 화면 점검: 라이브러리 첫 화면에 곡이 보이도록 두 줄로 줄임(준비곡 이름은 공연 일정 화면에서) */}
      <span class="stage-card-main">{v.ev.title}{v.ev.time ? ` · ${timeLabel(v.ev.time)}` : ''}{v.ev.showLeft ? <> · <span class="stage-card-left" data-testid="stage-card-left">{v.daysLeft <= 0 ? '오늘' : `${v.daysLeft}일 남음`}</span></> : null}</span>
      {titles.length || v.weekCount ? (
        <span class="stage-card-sub">{titles.length ? `준비곡 ${titles.length}곡` : null}
          {v.weekCount ? <span data-testid="stage-card-week">{titles.length ? ' · ' : ''}이번 주 {v.weekCount}번 연습했습니다</span> : null}</span>
      ) : null}
      </span>
    </button>
  );
}
