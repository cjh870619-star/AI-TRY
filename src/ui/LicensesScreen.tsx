/** 오픈소스 라이선스 고지(보안 검토 하8): 빌드 때 만든 THIRD_PARTY_LICENSES.txt(같은 출처)를 읽어 보여 준다 */
import { useEffect, useState } from 'preact/hooks';
import { Icon } from './Icons.tsx';

/** 원문의 고정 폭 줄바꿈을 문단 단위로 합쳐 화면 폭에 맞게 흐르게 한다. 빈 줄·구분선(===)·'이름 버전 — 라이선스' 줄은 그대로 */
export function reflowLicense(text: string): string[] {
  const out: string[] = [];
  let para: string[] = [];
  const flush = () => { if (para.length) { out.push(para.join(' ')); para = []; } };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) { flush(); out.push(''); continue; }
    if (/^=+$/.test(line) || / — [^ ]+$/.test(line) || /^\(?MIT License\)?|^The MIT License/.test(line) || /^Copyright /i.test(line)) { flush(); out.push(line); continue; }
    para.push(line);
  }
  flush();
  return out;
}

export function LicensesScreen({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState<string | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    fetch('./THIRD_PARTY_LICENSES.txt', { cache: 'no-cache' })
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then(setText, () => setErr(true));
  }, []);
  return (
    <div class="screen" data-testid="licenses-screen">
      <header class="appbar">
        <button type="button" class="btn ghost" onClick={onClose}><Icon id="i-back" />설정</button>
        <h1 class="small">오픈소스 라이선스</h1>
        <span class="appbar-gap" />
      </header>
      <div class="body">
        <p class="muted">이 앱의 코드는 MIT 라이선스입니다. 기본곡은 저작권 만료곡(작자 미상 전래곡, 작사·작곡자 사후 70년 경과)과 AI 도구와 함께 만든 창작곡만 담았습니다. 아래는 앱에 함께 들어 있는 오픈소스 패키지의 고지입니다.</p>
        {err ? <p class="foot-note">고지 파일을 읽지 못했습니다(개발 서버에서는 빌드 뒤에만 있음).</p> : null}
        {text ? (
          <div class="licenses" data-testid="licenses-text">
            {reflowLicense(text).map((l, i) => (l === '' ? <div key={i} class="gap" /> : /^=+$/.test(l) ? <hr key={i} /> : <p key={i}>{l}</p>))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
