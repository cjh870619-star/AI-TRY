// dist/ 를 GitHub Pages처럼 하위 경로(/plant-note/)에서 띄우는 간단한 정적 서버(외부 패키지 없음)
// 사용: node scripts/serve.mjs [포트=4173] [하위경로=/plant-note/]
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';

const port = +(process.argv[2] || 4173);
const base = process.argv[3] || '/plant-note/';
const root = new URL('../dist/', import.meta.url).pathname;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (!url.pathname.startsWith(base)) { res.writeHead(302, { location: base }); res.end(); return; }
  let rel = decodeURIComponent(url.pathname.slice(base.length)) || 'index.html';
  rel = normalize(rel).replace(/^(\.\.[/\\])+/, '');
  let file = join(root, rel);
  try { if ((await stat(file)).isDirectory()) file = join(file, 'index.html'); } catch { /* 없음 */ }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(body);
  } catch {
    res.writeHead(404); res.end('not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}${base}`));
