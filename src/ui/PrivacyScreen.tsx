/** D11 개인정보·이용 안내 화면. 본문은 src/privacy(웹 privacy.html과 같은 글) */
import { Icon } from './Icons.tsx';
import './songbook.css';
import { PRIVACY_URL } from '../config/operator.ts';
import { privacyBlocks, type PrivacyBlock } from '../privacy/privacy.ts';

function Linked({ text }: { text: string }) {
  const parts = text.split(/(https:\/\/[A-Za-z0-9._~:/?#=&%-]+)/g);
  return <>{parts.map((p, i) => (i % 2 ? <a key={i} href={p} target="_blank" rel="noopener noreferrer">{p}</a> : p))}</>;
}

function Block({ b }: { b: PrivacyBlock }) {
  if (b.kind === 'title') return <h2 class="pv-title" data-testid="privacy-title">{b.text}</h2>;
  if (b.kind === 'h') return <h3 class="pv-h">{b.text}</h3>;
  if (b.kind === 'ul') return <ul class="pv-ul">{b.items.map((t, i) => <li key={i}><Linked text={t} /></li>)}</ul>;
  if (b.kind === 'table') {
    return (
      <div class="pv-tw"><table class="pv-table">
        <thead><tr>{b.head.map((c, i) => <th key={i}>{c}</th>)}</tr></thead>
        <tbody>{b.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}><Linked text={c} /></td>)}</tr>)}</tbody>
      </table></div>
    );
  }
  return <p class="pv-p">{b.lines.map((l, i) => <span key={i}>{i ? <br /> : null}<Linked text={l} /></span>)}</p>;
}

export function PrivacyScreen({ onClose, backLabel = '설정' }: { onClose: () => void; backLabel?: string }) {
  return (
    <div class="screen" data-testid="privacy-screen">
      <header class="appbar">
        <button type="button" class="btn ghost" onClick={onClose}><Icon id="i-back" />{backLabel}</button>
        <h1 class="small">개인정보·이용 안내</h1>
        <span class="appbar-gap" />
      </header>
      <div class="body privacy" data-testid="privacy-text">
        {privacyBlocks().map((b, i) => <Block key={i} b={b} />)}
        <p class="foot-note">웹에서도 같은 글을 볼 수 있습니다: <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">{PRIVACY_URL}</a></p>
      </div>
    </div>
  );
}
