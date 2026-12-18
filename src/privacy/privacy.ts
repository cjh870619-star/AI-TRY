/** 개인정보·이용 안내(D11): 본문 → 블록(앱 화면·웹 privacy.html 공용). 순수 함수 */
import { CONTACT_EMAIL } from '../config/operator.ts';
import { PRIVACY_TEXT_RAW } from './privacy-text.ts';

export const PRIVACY_TITLE = 'Wassup Ukulele 개인정보·이용 안내';

export type PrivacyBlock =
  | { kind: 'title'; text: string }
  | { kind: 'h'; text: string }
  | { kind: 'p'; lines: string[] }
  | { kind: 'ul'; items: string[] }
  | { kind: 'table'; head: string[]; rows: string[][] };

export function privacyText(): string {
  return PRIVACY_TEXT_RAW.split('{CONTACT_EMAIL}').join(CONTACT_EMAIL);
}

export function parsePrivacy(text: string): PrivacyBlock[] {
  const out: PrivacyBlock[] = [];
  const cells = (l: string) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  for (const raw of text.split('\n')) {
    const l = raw.trimEnd();
    const last = out[out.length - 1];
    if (!l.trim()) { out.push({ kind: 'p', lines: [] }); continue; }
    const h = /^\*\*(.+)\*\*$/.exec(l.trim());
    if (h) { out.push({ kind: out.some((b) => b.kind === 'title') ? 'h' : 'title', text: h[1]! }); continue; }
    if (l.startsWith('- ')) {
      if (last?.kind === 'ul') last.items.push(l.slice(2)); else out.push({ kind: 'ul', items: [l.slice(2)] });
      continue;
    }
    if (l.trim().startsWith('|')) {
      if (/^\|[\s|:-]+\|$/.test(l.trim())) continue; // 구분 줄
      if (last?.kind === 'table') last.rows.push(cells(l)); else out.push({ kind: 'table', head: cells(l), rows: [] });
      continue;
    }
    if (last?.kind === 'p') last.lines.push(l); else out.push({ kind: 'p', lines: [l] });
  }
  return out.filter((b) => b.kind !== 'p' || b.lines.length > 0);
}

export function privacyBlocks(): PrivacyBlock[] {
  return parsePrivacy(privacyText());
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const link = (s: string) => esc(s).replace(/https:\/\/[A-Za-z0-9._~:/?#=&%-]+/g, (u) => `<a href="${u}">${u}</a>`);

/** 웹 고정 주소용 HTML 문서(스크립트 없음) */
export function privacyHtml(blocks: PrivacyBlock[] = privacyBlocks()): string {
  const body = blocks.map((b) => {
    if (b.kind === 'title') return `<h1>${esc(b.text)}</h1>`;
    if (b.kind === 'h') return `<h2>${esc(b.text)}</h2>`;
    if (b.kind === 'ul') return `<ul>${b.items.map((i) => `<li>${link(i)}</li>`).join('')}</ul>`;
    if (b.kind === 'table') return `<div class="tw"><table><thead><tr>${b.head.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${link(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    return `<p>${b.lines.map(link).join('<br>')}</p>`;
  }).join('\n');
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'self'">
<title>${esc(PRIVACY_TITLE)}</title>
<style>body{margin:0 auto;max-width:720px;padding:24px 18px 48px;font:17px/1.65 system-ui,-apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif;color:#1b1d3f;background:#f7f6fb}h1{font-size:24px;line-height:1.35}h2{margin-top:32px;font-size:19px}ul{padding-left:1.2em}li{margin:4px 0}.tw{overflow-x:auto}table{border-collapse:collapse;font-size:15px}th,td{border:1px solid #cfcde0;padding:6px 8px;text-align:left;vertical-align:top}a{color:#b5176e;word-break:break-all}@media (prefers-color-scheme:dark){body{background:#0c0d1c;color:#f6f4ff}th,td{border-color:#3a3c66}a{color:#ff8fd0}}</style>
</head><body>
${body}
</body></html>
`;
}
