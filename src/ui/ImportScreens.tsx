/** 가져오기 화면들(시안 4·5·13): 방법 고르기 시트, 텍스트 붙여넣기, 미리보기, 실패, 단축어 안내 */
import { currentPlatform, sendSheetHowTo } from './device.ts';
import { useMemo, useState } from 'preact/hooks';
import type { ImportFailure, ImportPayload, ImportSuccess } from '../import/index.ts';
import type { Song } from '../store/types.ts';
import { Banner, Dialog } from './Common.tsx';
import { Icon } from './Icons.tsx';
import { SheetLines } from './SheetLines.tsx';
import { buildSheet, displayChord } from './song-view.ts';
import { CHIP_MAX, previewSummary } from './preview-summary.ts';
import { failureView, previewSource, type ReceiveChannel } from './import-receive.ts';
import { currentAppUrl, shortcutCode } from './shortcut-code.ts';
import shortcutTemplate from '../../docs/shortcut.js?raw';
import personalShortcutTemplate from '../../docs/shortcut-personal.js?raw';

export function ImportSheet({ onClose, onClipboard, onPaste, onGuide, clipboardAvailable }: {
  onClose: () => void; onClipboard: () => void; onPaste: () => void; onGuide: () => void; clipboardAvailable: boolean;
}) {
  const platform = currentPlatform();
  const android = platform.os === 'android';
  return (
    <Dialog title="악보 가져오기" onClose={onClose} testid="import-sheet">
      <button type="button" class="opt" onClick={onClipboard} disabled={!clipboardAvailable} data-testid="opt-clipboard">
        <Icon id="i-clip" /><span><b>클립보드에서 가져오기</b><span>{android ? '곡 페이지에서 코드와 가사를 복사한 뒤 누르세요. 처음 한 번 붙여넣기 허용을 묻습니다.' : '홈 화면 앱에서 단축어를 쓴 뒤 누르세요. iOS가 붙여넣기 허용을 한 번 묻습니다.'}</span></span>
      </button>
      <button type="button" class="opt" onClick={onPaste} data-testid="opt-paste">
        <Icon id="i-text" /><span><b>텍스트 붙여넣기</b><span>코드가 가사 위에 있거나 [C]처럼 적힌 글이면 됩니다.</span></span>
      </button>
      <Banner kind="info" title="가장 빠른 방법" testid="import-fastest">{android ? sendSheetHowTo(platform) : "사파리에서 곡 페이지를 열고 공유 버튼에서 '우쿨렐레로 보내기'를 고르면 바로 미리보기가 열립니다."}</Banner>
      {/* 단축어는 아이폰 전용(갤럭시는 공유 메뉴로 바로 받음, D3) */}
      {android ? null : <button type="button" class="btn ghost block" onClick={onGuide} data-testid="opt-guide">단축어 설정 방법 보기</button>}
    </Dialog>
  );
}

export function PasteScreen({ onCancel, onNext }: { onCancel: () => void; onNext: (text: string) => void }) {
  const [text, setText] = useState('');
  return (
    <div class="screen" data-testid="paste-screen">
      <header class="appbar">
        <button type="button" class="btn ghost" onClick={onCancel}>취소</button>
        <h1 class="small">텍스트 붙여넣기</h1>
        <span class="appbar-gap" />
      </header>
      <div class="body">
        <p class="muted">가사 위에 코드 줄이 있는 글, 또는 [C]가나다처럼 코드가 대괄호로 들어간 글을 붙여 넣으세요.</p>
        <textarea class="paste" value={text} aria-label="악보 텍스트" data-testid="paste-input" maxLength={1_000_000}
          onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} />
      </div>
      <div class="bottom-cta"><button type="button" class="btn primary l block" disabled={!text.trim()} onClick={() => onNext(text)} data-testid="paste-next">다음</button></div>
    </div>
  );
}

const FORMAT_LABEL: Record<string, string> = {
  'chordtool-inline': '코드툴 형식', chordpro: 'ChordPro 형식', 'chords-over-words': '가사 위 코드 형식',
};

export function ImportPreview({ result, payload, duplicate, onCancel, onSave, saving, error, channel = 'link' }: {
  result: ImportSuccess; payload: ImportPayload; channel?: ReceiveChannel;
  duplicate: Song | null;
  onCancel: () => void;
  onSave: (edits: { title: string; artist: string; key: string }, mode: 'check' | 'overwrite' | 'new') => void;
  saving: boolean;
  error?: { title: string; body: string } | null;
}) {
  const [title, setTitle] = useState(result.meta.title || payload.title || '');
  const [artist, setArtist] = useState(result.meta.artist || '');
  const [key, setKey] = useState(result.meta.key || '');
  // 보안 r2 N3: 전체를 화면용으로 풀지 않음 — 요약은 한 번 훑기, 처음 8줄은 워커가 만든 preview만 렌더
  const info = useMemo(() => {
    const sum = previewSummary(result.chordpro);
    const sheet = buildSheet(result.preview.slice(0, 8).join('\n'), { transpose: 0, easy: false });
    return { ...sum, sheet };
  }, [result.chordpro, result.preview]);
  const unknownShown = result.unknownChords.slice(0, CHIP_MAX);
  // B 2차: unknownChords는 앞 50개만, 전체 수는 unknownTotal
  const unknownTotal = result.unknownTotal;
  // 출처는 url을 해석한 호스트만(페이로드의 제목·site 값은 믿지 않음), 링크면 주의 문구(보안 검토 하6, B previewSource)
  const src = previewSource(payload, channel);
  const host = src.host;
  const generic = result.site === 'generic';
  const edits = { title, artist, key };

  return (
    <div class="screen" data-testid="import-preview">
      <header class="appbar">
        <button type="button" class="btn ghost" onClick={onCancel} data-testid="import-cancel">취소</button>
        <h1 class="small">가져오기 확인</h1>
        <span class="appbar-gap" />
      </header>
      <div class="body">
        <div class="src">
          <Icon id="i-ok" />
          <div><b data-testid="import-format">{FORMAT_LABEL[result.format] ?? result.format}으로 읽었습니다</b>
            <span class="muted" data-testid="import-host">{[src.label, `가사 ${info.lyricLines}줄`, `코드 ${info.totalChords}종`].join(', ')}</span></div>
        </div>
        {src.caution ? <Banner kind="unsure" title="보낸 사람을 확인하세요" testid="import-source">{src.caution}</Banner>
          : channel === 'clipboard' ? <p class="foot-note" data-testid="import-source">클립보드에서 읽은 내용입니다.</p> : null}
        {generic && host ? (
          <Banner kind="unsure" title="아직 지원하지 않는 사이트입니다" testid="unsupported-site">일반 형식으로 읽었습니다. 코드 위치가 맞는지 미리보기에서 확인하세요.</Banner>
        ) : null}
        <div class="form">
          <label class="fr2"><span>제목</span><input value={title} maxLength={300} data-testid="edit-title" onInput={(e) => setTitle((e.target as HTMLInputElement).value)} /></label>
          <label class="fr2"><span>가수</span><input value={artist} maxLength={300} data-testid="edit-artist" onInput={(e) => setArtist((e.target as HTMLInputElement).value)} /></label>
          <label class="fr2"><span>키</span><input value={key} maxLength={8} data-testid="edit-key" onInput={(e) => setKey((e.target as HTMLInputElement).value)} /></label>
        </div>
        <ul class="chords-found" aria-label="인식한 코드" data-testid="chips">
          {info.chords.map((c) => <li key={c} class={info.noShape.includes(c) ? 'x' : undefined}>{displayChord(c)}</li>)}
          {info.totalChords > info.chords.length ? <li class="more-chips" data-testid="chips-more">외 {info.totalChords - info.chords.length}개</li> : null}
        </ul>
        {unknownTotal ? (
          <Banner kind="unsure" title={`인식하지 못한 코드 ${unknownTotal}개`} testid="unknown-chords">
            {unknownShown.join(', ')}{unknownTotal > unknownShown.length ? ` 외 ${unknownTotal - unknownShown.length}개` : ''} — 이름만 보이고 운지 그림과 연습 평가에서 빠집니다.
          </Banner>
        ) : info.noShape.length ? (
          <Banner kind="unsure" title={`운지가 없는 코드 ${info.noShape.length}개`} testid="no-shape">
            {info.noShape.map(displayChord).join(', ')}은(는) 악보에 이름만 보이고 연습 평가에서 빠집니다.
          </Banner>
        ) : null}
        <div class="preview" data-testid="preview-lines">
          <div class="sec">처음 8줄</div>
          <SheetLines lines={info.sheet.lines.filter((l) => l.kind === 'lyrics')} max={8} />
          {info.lyricLines > 8 ? <div class="more">나머지 {info.lyricLines - 8}줄은 저장 후 악보에서 봅니다</div> : null}
        </div>
        {error ? <Banner kind="bad" title={error.title} testid="save-error">{error.body}</Banner> : null}
      </div>
      <div class="bottom-cta">
        <button type="button" class="btn primary l block" disabled={saving} data-testid="import-save" onClick={() => onSave(edits, 'check')}>저장하고 악보 열기</button>
      </div>
      {duplicate ? (
        <Dialog title="이미 있는 곡입니다" onClose={onCancel} testid="dup-dialog">
          <p class="muted">'{duplicate.title}'를 같은 주소에서 {fmtDate(duplicate.origin.importedAt ?? duplicate.updatedAt)}에 가져왔습니다.</p>
          <div class="btns2">
            <button type="button" class="btn primary" data-testid="dup-overwrite" onClick={() => onSave(edits, 'overwrite')}>덮어쓰기</button>
            <button type="button" class="btn" data-testid="dup-new" onClick={() => onSave(edits, 'new')}>새 곡으로 저장</button>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}

export function fmtDate(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`;
}

export function ImportFailScreen({ failure, onClose, onOpenSettings }: {
  failure: ImportFailure; onClose: () => void;
  /** 5차: 개인 가져오기 꺼짐(personal-off)이면 [설정 열기] → 설정의 개인 가져오기 토글 */
  onOpenSettings?: () => void;
}) {
  const v = failureView(failure);
  const toSettings = failure.code === 'personal-off' && onOpenSettings;
  return (
    <div class="screen" data-testid="import-fail">
      <header class="appbar">
        <button type="button" class="btn ghost" onClick={onClose}>닫기</button>
        <h1 class="small">가져오기</h1>
        <span class="appbar-gap" />
      </header>
      <div class="body">
        <Banner kind={toSettings ? 'info' : 'bad'} title={v.title} testid="fail-banner">{v.body}<small class="detail" data-testid="fail-code" data-code={failure.code}>{v.detail}</small></Banner>
        {toSettings ? (
          <>
            <button type="button" class="btn primary l block" data-testid="fail-open-settings" onClick={onOpenSettings}>설정 열기</button>
            <button type="button" class="btn l block" onClick={onClose}>닫기</button>
          </>
        ) : <button type="button" class="btn primary l block" onClick={onClose}>닫기</button>}
      </div>
    </div>
  );
}

export function ShortcutGuide({ onClose, personalImport = false }: { onClose: () => void; /** 5차: 설정의 개인 가져오기 */ personalImport?: boolean }) {
  // 공개용(선택한 글·<pre>만)이 기본. 개인용(사이트 전용 읽기 포함)은 설정에서 개인 가져오기를 켠 사람에게만
  const code = shortcutCode(personalImport ? personalShortcutTemplate : shortcutTemplate, currentAppUrl());
  const [copied, setCopied] = useState<'' | 'ok' | 'fail'>('');
  return (
    <div class="screen" data-testid="shortcut-guide">
      <header class="appbar">
        <button type="button" class="btn ghost" onClick={onClose}><Icon id="i-back" />돌아가기</button>
        <h1 class="small">단축어 만들기</h1>
        <span class="appbar-gap" />
      </header>
      <div class="body guide-body">
        <ol class="steps-list">
          <li>설정 앱 → 앱 → 단축어 → 고급(iOS 17 이하: 설정 → 단축어 → 고급)에서 <b>스크립트 실행 허용</b>을 켭니다.</li>
          <li>단축어 앱에서 + 를 눌러 새 단축어를 만들고 이름을 <b>우쿨렐레로 보내기</b>로 합니다.</li>
          <li>단축어 정보(ⓘ)에서 <b>공유 시트에 보기</b>를 켜고, 받는 입력을 <b>Safari 웹 페이지</b>만 남깁니다.</li>
          <li>동작 <b>웹 페이지에서 JavaScript 실행</b>을 넣고, 안의 코드를 지운 뒤 아래 코드를 붙여 넣습니다.</li>
          <li>사파리에서 이 앱을 쓰면 다음 동작으로 <b>URL 열기</b>(입력: JavaScript 결과)를 넣습니다. 홈 화면 앱을 쓰면 <b>클립보드에 복사</b>를 넣고, 보낸 뒤 앱을 열어 '클립보드에서 가져오기'를 누릅니다.</li>
        </ol>
        <div class="code-box">
          <button type="button" class="btn primary block" data-testid="copy-code" onClick={async () => {
            try { await navigator.clipboard.writeText(code); setCopied('ok'); } catch { setCopied('fail'); }
          }}>코드 복사</button>
          {copied === 'ok' ? <p class="muted" role="status">복사했습니다. 단축어의 JavaScript 칸에 붙여 넣으세요.</p> : null}
          {copied === 'fail' ? <p class="muted" role="status">복사하지 못했습니다. 아래 코드를 길게 눌러 전체 선택 후 복사하세요.</p> : null}
          <pre class="code" data-testid="shortcut-code">{code}</pre>
        </div>
        <p class="muted" data-testid="shortcut-privacy">이 코드는 페이지에서 선택한 글이나 보이는 &lt;pre&gt; 블록 같은 악보 부분만 골라(숨은 내용·주석·주소의 ?… 부분은 빼고) 앱 주소에 붙여 넘깁니다. 찾지 못하면 아무것도 보내지 않습니다. 서버나 다른 곳으로 보내지 않고, 가져온 곡은 이 기기에만 저장됩니다. 넘긴 내용의 사본은 사파리 방문 기록이나 클립보드에 남을 수 있으니 필요하면 지우세요(방문 기록: 설정 → 앱 → Safari → 방문 기록 및 웹 사이트 데이터 지우기).</p>
        {personalImport ? (
          <p class="muted" data-testid="shortcut-personal">개인 가져오기를 켠 경우: 위 코드는 개인용 단축어입니다. 코드툴 곡 페이지에서는 페이지 안의 악보 원본(또는 화면 악보의 코드·박 수·가사)과 제목·가수·원키를 읽어 개인 연습용으로 가져옵니다. 가져온 곡은 이 기기에만 저장되니 다른 사람과 공유하지 마세요.</p>
        ) : (
          <p class="muted" data-testid="shortcut-personal-off">코드 사이트 전용 악보 읽기는 설정 → 개인 가져오기를 켠 경우에만 받아들입니다.</p>
        )}
      </div>
    </div>
  );
}
