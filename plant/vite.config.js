import { defineConfig } from 'vite';
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';

const listFiles = (dir) => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? listFiles(p) : [p];
});

/** 빌드 결과 전체를 미리 저장하는 서비스워커 생성(외부 라이브러리 없이). */
function serviceWorker() {
  return {
    name: 'plant-note-sw',
    apply: 'build',
    generateBundle(_, bundle) {
      const publicFiles = listFiles('public').map((p) => relative('public', p).split('\\').join('/'));
      const files = ['./', ...Object.keys(bundle), ...publicFiles].filter((f) => !f.endsWith('.map') && !/^fonts\/LICENSE/.test(f));
      const version = createHash('sha256').update(files.join('|') + Object.values(bundle).map((b) => b.code || b.source?.length || '').join('|')).digest('hex').slice(0, 12);
      const code = `// 식물 노트 서비스워커 — 빌드 때 자동 생성(vite.config.js)
const CACHE = 'plant-note-${version}';
const ASSETS = ${JSON.stringify(files.map((f) => (f === './' ? f : `./${f}`)))};
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('plant-note-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // 외부(Pl@ntNet)는 건드리지 않음
  if (req.mode === 'navigate') {
    // 화면: 네트워크 먼저(새 버전), 안 되면 저장본
    e.respondWith(fetch(req).catch(() => caches.match('./index.html').then((r) => r || caches.match('./'))));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req)));
});
`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: code });
    },
  };
}

/** 개발 서버에서는 CSP 메타를 빼서(HMR 웹소켓 허용) 개발 편의를 유지 */
function devNoCsp() {
  return {
    name: 'dev-no-csp',
    apply: 'serve',
    transformIndexHtml: (h) => h.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\n?/, ''),
  };
}

export default defineConfig({
  base: './',
  plugins: [serviceWorker(), devNoCsp()],
  build: { outDir: 'dist', assetsInlineLimit: 0, sourcemap: false, target: 'es2020' },
  server: { host: '127.0.0.1', port: 5173 },
});
