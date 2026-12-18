/** 설정 > 연습 기록 옮기기(추천안 1차): 기록 파일로 저장 / 기록 파일 불러오기(합치기, 확인 1회) */
import { useEffect, useRef, useState } from 'preact/hooks';
import { Banner, Dialog } from './Common.tsx';
import { BACKUP_MAX_BYTES, PARSE_FAIL_TEXT, type Backup, type ParseResult, type RestoreResult } from '../store/backup.ts';

export type ExportResult = 'shared' | 'saved' | 'cancelled' | 'failed';

/** 파일 저장: 휴대폰은 공유 메뉴(파일·카카오톡·메일 등), 안 되면 내려받기 */
export async function saveFile(name: string, text: string): Promise<ExportResult> {
  const blob = new Blob([text], { type: 'application/json' });
  try {
    const file = new File([blob], name, { type: 'application/json' });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] })) {
      try { await nav.share({ files: [file], title: name }); return 'shared'; } catch (e) {
        if ((e as Error)?.name === 'AbortError') return 'cancelled';
      }
    }
  } catch { /* File 생성 불가 → 내려받기 */ }
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return 'saved';
  } catch { return 'failed'; }
}

const fmt = (ts: number) => { const d = new Date(ts); return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`; };

export function BackupSection({ prepare, parse, onRestore }: {
  /** 저장할 파일을 미리 만든다(화면을 열 때). iOS는 누른 직후에만 공유 창을 열 수 있어 누르기 전에 준비해 둔다 */
  prepare: () => Promise<{ name: string; text: string; count: number }>;
  parse: (text: string) => ParseResult;
  onRestore: (b: Backup) => Promise<RestoreResult>;
}) {
  const [ready, setReady] = useState<{ name: string; text: string; count: number } | null>(null);
  const [gen, setGen] = useState(0);
  useEffect(() => { let alive = true; setReady(null); prepare().then((r) => { if (alive) setReady(r); }, () => undefined); return () => { alive = false; }; }, [gen]);
  const input = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'bad' | 'info'; text: string } | null>(null);
  const [pending, setPending] = useState<{ backup: Backup; skipped: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const pick = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > BACKUP_MAX_BYTES) { setMsg({ kind: 'bad', text: PARSE_FAIL_TEXT['too-big'] }); return; }
    const r = parse(await f.text());
    if (!r.ok) { setMsg({ kind: 'bad', text: PARSE_FAIL_TEXT[r.reason] }); return; }
    setMsg(null);
    setPending({ backup: r.backup, skipped: r.skipped });
  };
  return (
    <section class="set-group" data-testid="backup-group">
      <div class="set-row"><span class="lbl">연습 기록 옮기기<small>휴대폰을 바꿀 때 기록 파일로 저장해 새 휴대폰에서 불러오세요. 파일은 이 휴대폰에만 만들어집니다.</small></span></div>
      <div class="set-row">
        <button type="button" class="btn block" data-testid="backup-export" disabled={!ready} onClick={async () => {
          if (!ready) return;
          const r = await saveFile(ready.name, ready.text);
          setMsg(r === 'shared' ? { kind: 'ok', text: `연습 기록 ${ready.count}개를 파일로 보냈습니다.` }
            : r === 'saved' ? { kind: 'ok', text: `연습 기록 ${ready.count}개를 파일로 내보냈습니다. 휴대폰의 '파일' 또는 '내 파일' 앱에서 확인하세요.` }
              : r === 'cancelled' ? null : { kind: 'bad', text: '파일을 만들지 못했습니다. 다시 해 보세요.' });
        }}>{ready ? '기록 파일로 저장' : '기록 파일 준비 중…'}</button>
      </div>
      <div class="set-row">
        <button type="button" class="btn block" data-testid="backup-import" onClick={() => input.current?.click()}>기록 파일 불러오기</button>
        <input ref={input} type="file" accept=".json,application/json" hidden data-testid="backup-file"
          onChange={(e) => { const el = e.currentTarget; void pick(el.files?.[0]); el.value = ''; }} />
      </div>
      {msg ? <div class="set-pad"><Banner kind={msg.kind} title={msg.text} testid="backup-msg" /></div> : null}
      {pending ? (
        <Dialog title="기록 파일 불러오기" onClose={() => setPending(null)} testid="backup-dialog">
          <Banner kind="info" title={`${fmt(pending.backup.exportedAt)}에 저장한 파일`}>
            곡 {pending.backup.songs.length}개, 연습 기록 {pending.backup.sessions.length}개를 이 휴대폰 기록에 합칩니다. 지금 기록은 지우지 않습니다.
            {pending.skipped ? ` 읽을 수 없는 항목 ${pending.skipped}개는 건너뜁니다.` : ''}
          </Banner>
          <div class="btns2">
            <button type="button" class="btn primary" data-testid="backup-confirm" disabled={busy} onClick={async () => {
              setBusy(true);
              try {
                const r = await onRestore(pending.backup);
                setMsg({ kind: 'ok', text: `불러왔습니다. 새 연습 기록 ${r.newSessions}개, 곡 ${r.songs}개.` });
                setGen((g) => g + 1);
              } catch { setMsg({ kind: 'bad', text: '불러오지 못했습니다. 저장 공간을 확인하고 다시 해 보세요.' }); }
              setBusy(false);
              setPending(null);
            }}>합치기</button>
            <button type="button" class="btn" onClick={() => setPending(null)}>취소</button>
          </div>
        </Dialog>
      ) : null}
    </section>
  );
}
