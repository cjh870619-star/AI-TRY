// dist/ 를 읽어 외부 요청 없는 단일 HTML(preview/index.html)을 만든다.
// - JS·CSS 인라인, 글꼴·아이콘은 data URL
// - window.__PN_PREVIEW__ = true → 시연 모드 기본 켬, 서비스워커 등록 안 함
// - manifest·시작 화면 링크는 뺀다(단일 파일에서는 홈 화면 앱 설치 대상이 아님)
// - CSP: 네트워크 연결 전부 차단(connect-src 'none')
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const out = join(root, 'preview', 'index.html');
if (!existsSync(join(dist, 'index.html'))) { console.error('dist/index.html 이 없어요. 먼저 npm run build 를 실행하세요.'); process.exit(1); }

let page = readFileSync(join(dist, 'index.html'), 'utf8');
const dataUrl = (file, mime) => `data:${mime};base64,${readFileSync(file).toString('base64')}`;
const must = (re, what) => { const m = page.match(re); if (!m) { console.error(`${what} 를 찾지 못했어요`); process.exit(1); } return m; };

const jsTag = must(/<script type="module" crossorigin src="\.\/(assets\/[^"]+\.js)"><\/script>/, 'JS 태그');
const cssTag = must(/<link rel="stylesheet" crossorigin href="\.\/(assets\/[^"]+\.css)">/, 'CSS 태그');

let css = readFileSync(join(dist, cssTag[1]), 'utf8');
css = css.replace(/url\(\.\/([^)]+\.woff2)\)/g, (_, f) => `url(${dataUrl(join(dist, 'assets', f), 'font/woff2')})`);
if (/url\((?!data:)/.test(css)) { console.error('CSS에 인라인되지 않은 url()이 남았어요'); process.exit(1); }
css = css.replace(/<\/style/gi, '<\\/style');

let js = readFileSync(join(dist, jsTag[1]), 'utf8');
// 단일 미리보기 파일은 주고받기 쉬우므로 Pl@ntNet 키를 넣지 않는다(빌드 때 키가 있었어도 빈 문자열로 바꿈). 어차피 CSP로 전송은 막혀 있음.
const key = process.env.VITE_PLANTNET_API_KEY;
if (key) {
  for (const q of ['"', "'", '`']) js = js.split(q + key + q).join(q + q); // 압축기가 고른 따옴표 종류와 상관없이
  if (js.includes(key)) { console.error('미리보기에서 키를 지우지 못했어요'); process.exit(1); }
  console.log('미리보기: Pl@ntNet 키를 뺐어요');
}
js = js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; manifest-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";

page = page
  .replace(/<meta http-equiv="Content-Security-Policy" content="[^"]*">/, `<meta http-equiv="Content-Security-Policy" content="${CSP}">`)
  .replace(/<link rel="manifest"[^>]*>\n?/, '')
  .replace(/<link rel="apple-touch-startup-image"[^>]*>\n?/, '')
  .replace(/href="\.\/icons\/icon\.svg"/, () => `href="${dataUrl(join(dist, 'icons/icon.svg'), 'image/svg+xml')}"`)
  .replace(/href="\.\/icons\/icon-180\.png"/, () => `href="${dataUrl(join(dist, 'icons/icon-180.png'), 'image/png')}"`)
  .replace(cssTag[0], () => `<style>${css}</style>`)
  .replace(jsTag[0], '<!--APP_JS-->');

// HTML 부분(JS 제외)에 파일·외부 참조가 남지 않았는지 확인
const leftovers = page.match(/(?:src|href)="(?!data:|#)[^"]*"/g);
if (leftovers) { console.error('인라인되지 않은 참조:', leftovers); process.exit(1); }
page = page.replace('<!--APP_JS-->', () => `<script>window.__PN_PREVIEW__ = true;</script>\n<script type="module">${js}</script>`);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, page);
console.log(`preview/index.html ${(Buffer.byteLength(page) / 1024).toFixed(0)} KB`);
