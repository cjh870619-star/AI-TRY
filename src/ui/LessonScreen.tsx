/**
 * 강사용 수업 묶음(추천안 1차): 묶음 목록 / 묶음 보기(곡 열기·링크 보내기·지우기) / 새 묶음 만들기(이름 + 곡 고르기).
 * 고를 수 있는 곡은 앱에 든 곡(기본곡·곡 받기 목록)뿐 — 링크에는 곡 ID만 담긴다.
 */
import { useMemo, useState } from 'preact/hooks';
import { Banner, Dialog } from './Common.tsx';
import { Icon } from './Icons.tsx';
import { DateField } from './DateField.tsx';
import { buildLessonLink, cleanTitle, LESSON_MAX_SONGS, LESSON_TITLE_MAX, lessonId, type LessonSet } from '../lesson/lesson.ts';
import { sendSongLink, type LinkSendResult } from './song-link.ts';
import { cleanStageTitle, dateLabel, isDate, STAGE_TITLE_MAX } from '../stage/stage.ts';
import './songbook.css';

export interface LessonSong { id: string; title: string; sub: string }

type Mode = { kind: 'list' } | { kind: 'view'; id: string } | { kind: 'edit' };

export function LessonScreen({ lessons, songs, initial, onBack, onOpenSong, onSave, onDelete, onPasteLink }: {
  lessons: LessonSet[];
  /** 고를 수 있는 곡(기본곡 + 곡 받기), 제목 찾기용 */
  songs: LessonSong[];
  /** 링크로 막 받은 묶음이면 그 묶음 보기로 시작 */
  initial?: string;
  onBack: () => void;
  onOpenSong: (id: string, lessonId: string) => void;
  onSave: (l: LessonSet) => void;
  onDelete: (id: string) => void;
  /** R11: 받은 링크 붙여 넣기. 링크의 '#…' 부분을 넘긴다. 처리할 수 없으면 false */
  onPasteLink?: (hash: string) => boolean;
}) {
  const [mode, setMode] = useState<Mode>(initial ? { kind: 'view', id: initial } : { kind: 'list' });
  const byId = useMemo(() => new Map(songs.map((s) => [s.id, s])), [songs]);
  const title = (id: string) => byId.get(id)?.title ?? id;

  if (mode.kind === 'edit') return <LessonEditor songs={songs} onCancel={() => setMode({ kind: 'list' })} onDone={(l) => { onSave(l); setMode({ kind: 'view', id: l.id }); }} />;

  if (mode.kind === 'view') {
    const l = lessons.find((x) => x.id === mode.id);
    if (l) return <LessonView lesson={l} title={title} onBack={() => setMode({ kind: 'list' })} onOpenSong={(id) => onOpenSong(id, l.id)} onDelete={() => { onDelete(l.id); setMode({ kind: 'list' }); }} />;
  }

  return (
    <div class="screen" data-testid="lesson-screen">
      <header class="appbar">
        <button type="button" class="btn ghost" onClick={onBack}><Icon id="i-back" />라이브러리</button>
        <h1 class="small">수업 묶음</h1>
        <span class="appbar-gap" />
      </header>
      <div class="body">
        {/* 12. 19. 전 화면 점검: 빈 화면은 수강생·강사 두 갈래로 안내 */}
        {lessons.length === 0 ? (
          <div class="lesson-ways" data-testid="lesson-empty">
            <section class="lesson-way">
              <h2>수강생이라면</h2>
              <p>선생님이 보낸 수업 링크를 누르면 곡이 모두 이 화면에 들어옵니다. 링크를 눌러도 여기 보이지 않으면 아래 칸에 링크를 붙여 넣으세요.</p>
            </section>
            <section class="lesson-way">
              <h2>강사라면</h2>
              <p>여러 곡을 묶어 링크 하나로 수강생에게 보낼 수 있습니다.</p>
              <button type="button" class="btn primary l block" data-testid="lesson-new" onClick={() => setMode({ kind: 'edit' })}>새 수업 묶음 만들기</button>
            </section>
          </div>
        ) : <button type="button" class="btn primary l block" data-testid="lesson-new" onClick={() => setMode({ kind: 'edit' })}>새 수업 묶음 만들기</button>}
        {onPasteLink ? <LinkPaste onPaste={onPasteLink} /> : null}
        {lessons.length === 0 ? null : (
          <ul class="list" data-testid="lesson-list">
            {lessons.map((l) => (
              <li class="row" key={l.id} data-testid="lesson-row" data-id={l.id}>
                <button type="button" class="row-main" onClick={() => setMode({ kind: 'view', id: l.id })}>
                  <span class="grow"><span class="t">{l.title}</span><small class="sub">{l.mine ? '내가 만든 묶음' : '받은 묶음'} · {l.songIds.length}곡 · {l.songIds.slice(0, 3).map(title).join(', ')}{l.songIds.length > 3 ? ' …' : ''}</small></span>
                  <Icon id="i-chev" class="chev" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/**
 * R11(홍보 전 검수 12. 19.): 아이폰은 홈 화면 앱과 사파리의 저장 공간이 따로라, 카카오톡에서 사파리로 연 링크가 홈 화면 앱에 담기지 않을 수 있다.
 * 받은 링크를 복사해 여기 붙여 넣으면 같은 묶음(또는 곡)을 불러온다.
 */
function LinkPaste({ onPaste }: { onPaste: (hash: string) => boolean }) {
  const [v, setV] = useState('');
  const [bad, setBad] = useState(false);
  const go = () => {
    const i = v.indexOf('#');
    const ok = i >= 0 && onPaste(v.slice(i).trim());
    setBad(!ok);
    if (ok) setV('');
  };
  return (
    <section class="sec-card link-paste" data-testid="link-paste">
      <h2>받은 링크 붙여 넣기</h2>
      <div class="link-paste-row">
        <input type="url" inputMode="url" placeholder="https://…#lesson=…" aria-label="받은 링크" value={v} data-testid="link-paste-input"
          onInput={(e) => { setV((e.target as HTMLInputElement).value); setBad(false); }} onKeyDown={(e) => { if (e.key === 'Enter') go(); }} />
        <button type="button" class="btn primary" data-testid="link-paste-open" disabled={!v.trim()} onClick={go}>열기</button>
      </div>
      {bad ? <p class="foot-note" role="alert" data-testid="link-paste-bad">수업 묶음이나 곡 링크가 아닙니다. 받은 링크 전체를 복사해 붙여 넣으세요.</p> : null}
    </section>
  );
}

function LessonView({ lesson, title, onBack, onOpenSong, onDelete }: { lesson: LessonSet; title: (id: string) => string; onBack: () => void; onOpenSong: (id: string) => void; onDelete: () => void }) {
  const [st, setSt] = useState<LinkSendResult | null>(null);
  const [confirm, setConfirm] = useState(false);
  const send = async () => setSt(await sendSongLink(lesson.title, buildLessonLink(lesson.title, lesson.songIds, undefined, lesson.event)));
  return (
    <div class="screen" data-testid="lesson-view" data-id={lesson.id}>
      <header class="appbar">
        <button type="button" class="btn ghost" onClick={onBack}><Icon id="i-back" />수업 묶음</button>
        <h1 class="small">{lesson.title}</h1>
        <span class="appbar-gap" />
      </header>
      <div class="body">
        <p class="known-hint">{lesson.mine ? '내가 만든 묶음입니다.' : '링크로 받은 묶음입니다. 곡을 순서대로 눌러 연습하세요.'} 곡 {lesson.songIds.length}개</p>
        {lesson.event ? <p class="lesson-event-line" data-testid="lesson-event-line">공연 {dateLabel(lesson.event.date)} {lesson.event.title}</p> : null}
        <ol class="list lesson-songs" data-testid="lesson-songs">
          {lesson.songIds.map((id, i) => (
            <li class="row" key={id}>
              <button type="button" class="row-main" data-testid="lesson-song" data-id={id} onClick={() => onOpenSong(id)}>
                <span class="key num">{i + 1}</span>
                <span class="grow"><span class="t">{title(id)}</span></span>
                <Icon id="i-chev" class="chev" />
              </button>
            </li>
          ))}
        </ol>
        <button type="button" class="btn primary l block" data-testid="lesson-send" onClick={() => void send()}>이 묶음 링크 보내기</button>
        {st === 'copied' ? <Banner kind="ok" title="링크를 복사했습니다" testid="lesson-sent">카카오톡 등에 붙여 넣어 보내세요.</Banner>
          : st === 'shared' ? <Banner kind="ok" title="링크를 보냈습니다" testid="lesson-sent" />
            : st === 'failed' ? <Banner kind="bad" title="링크를 보내지 못했습니다. 다시 해 보세요." testid="lesson-sent" /> : null}
        <button type="button" class="btn danger block" data-testid="lesson-delete" onClick={() => setConfirm(true)}>이 묶음 지우기</button>
        <p class="foot-note">묶음만 지워지고, 곡과 연습 기록은 그대로 남습니다.</p>
      </div>
      {confirm ? (
        <Dialog title="수업 묶음 지우기" onClose={() => setConfirm(false)} testid="lesson-delete-dialog">
          <Banner kind="unsure" title={`'${lesson.title}' 묶음을 지울까요?`}>곡과 연습 기록은 남습니다.</Banner>
          <div class="btns2">
            <button type="button" class="btn danger" data-testid="lesson-delete-ok" onClick={onDelete}>지우기</button>
            <button type="button" class="btn" onClick={() => setConfirm(false)}>취소</button>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}

function LessonEditor({ songs, onCancel, onDone }: { songs: LessonSong[]; onCancel: () => void; onDone: (l: LessonSet) => void }) {
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  // 리텐션 1차 ⑦: 이 묶음으로 준비하는 공연(선택). 날짜를 넣으면 링크를 받은 수강생 기기에도 공연 일정이 생긴다
  const [evDate, setEvDate] = useState('');
  const [evName, setEvName] = useState('');
  const [q, setQ] = useState('');
  const shown = songs.filter((s) => !q.trim() || `${s.title} ${s.sub}`.toLowerCase().includes(q.trim().toLowerCase()));
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= LESSON_MAX_SONGS ? p : [...p, id]));
  const title = cleanTitle(name) || '수업 곡';
  return (
    <div class="screen" data-testid="lesson-edit">
      <header class="appbar">
        <button type="button" class="btn ghost" onClick={onCancel}><Icon id="i-back" />취소</button>
        <h1 class="small">새 수업 묶음</h1>
        <span class="appbar-gap" />
      </header>
      <div class="body">
        <label class="field">
          <span class="lbl">묶음 이름</span>
          <input type="text" maxLength={LESSON_TITLE_MAX} placeholder="예: 3월 1주 수업" value={name} data-testid="lesson-name"
            onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        </label>
        <details class="lesson-event" data-testid="lesson-event">
          <summary><span>공연·발표회 날짜 넣기<small>안 넣어도 됩니다</small></span><Icon id="i-chev" class="chev sum-chev" /></summary>
          <label class="field">
            <span class="lbl">날짜</span>
            <DateField value={evDate} testid="lesson-event-date" onChange={setEvDate} />
          </label>
          <label class="field">
            <span class="lbl">공연 이름</span>
            <input type="text" maxLength={STAGE_TITLE_MAX} placeholder="예: 송년 발표회" value={evName} data-testid="lesson-event-name" onInput={(e) => setEvName((e.target as HTMLInputElement).value)} />
          </label>
          <p class="foot-note">날짜를 넣으면 링크를 받은 분의 앱에 공연 일정이 함께 생깁니다. 장소나 사람 이름은 넣지 마세요.</p>
        </details>
        <p class="known-hint">곡을 누른 순서대로 묶입니다(최대 {LESSON_MAX_SONGS}곡). 앱에 든 곡(저작권 확인곡·창작곡)만 고를 수 있습니다.</p>
        <label class="search">
          <Icon id="i-search" />
          <input type="search" placeholder="제목으로 찾기" aria-label="제목으로 찾기" value={q} data-testid="lesson-search" onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        </label>
        <ul class="list" data-testid="lesson-pick-list">
          {shown.map((s) => {
            const n = picked.indexOf(s.id);
            return (
              <li class="row" key={s.id}>
                <button type="button" class={`row-main pick${n >= 0 ? ' on' : ''}`} role="checkbox" aria-checked={n >= 0} data-testid="lesson-pick" data-id={s.id} onClick={() => toggle(s.id)}>
                  <span class="key num pick-no">{n >= 0 ? n + 1 : ''}</span>
                  <span class="grow"><span class="t">{s.title}</span><small class="sub">{s.sub}</small></span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <div class="lesson-foot">
        <button type="button" class="btn primary l block" data-testid="lesson-save" disabled={!picked.length}
          onClick={() => onDone({ id: lessonId(title, picked), title, songIds: picked, at: Date.now(), mine: true,
            ...(isDate(evDate) ? { event: { date: evDate, title: cleanStageTitle(evName) || title } } : {}) })}>
          {picked.length ? `${picked.length}곡으로 묶음 만들기` : '곡을 골라 주세요'}
        </button>
      </div>
    </div>
  );
}
