import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';
import { fontNoticeTitle } from './src/ui/fonts/notice.ts';

/**
 * 번들 제3자 라이선스 고지(보안 검토 하8·r2 N4): 실제로 배포되는 코드에 든 node_modules 패키지를 모아
 * dist/THIRD_PARTY_LICENSES.txt 로 내보낸다(설정 → 오픈소스 라이선스 화면이 읽음).
 *  - 메인 번들 + 워커 번들(worker.plugins에 같은 수집기를 건다)의 모듈 경로에서 패키지를 모음
 *  - 서비스 워커 런타임(workbox-build가 따로 만드는 dist/workbox-*.js)은 SW_RUNTIME으로 더하고,
 *    빌드 끝(closeBundle)에 그 파일의 `workbox:<이름>:<버전>` 표식을 읽어 고지에 없는 패키지가 있으면 빌드를 실패시킨다.
 */
const collected = new Map<string, string>();
const SW_RUNTIME = ['workbox-core', 'workbox-precaching', 'workbox-routing', 'workbox-strategies'];

function collectModules(bundle: Record<string, { type: string; modules?: Record<string, unknown> }>) {
  for (const chunk of Object.values(bundle)) {
    if (chunk.type !== 'chunk' || !chunk.modules) continue;
    for (const raw of Object.keys(chunk.modules)) {
      const id = raw.replace(/^\0/, '');
      const m = /node_modules[\\/]((?:@[^\\/]+[\\/])?[^\\/]+)/.exec(id);
      if (!m) continue;
      const name = m[1]!.replace(/\\/g, '/');
      collected.set(name, id.slice(0, id.indexOf(m[1]!) + m[1]!.length));
    }
  }
}

function licenseCollector(): Plugin {
  return { name: 'third-party-licenses-collect', apply: 'build', generateBundle(_o, bundle) { collectModules(bundle as never); } };
}

function thirdPartyLicenses(): Plugin {
  let root = process.cwd();
  let outDir = 'dist';
  const listed = new Set<string>();
  return {
    name: 'third-party-licenses',
    apply: 'build',
    configResolved(c) { root = c.root; outDir = c.build.outDir; },
    generateBundle(_opts, bundle) {
      collectModules(bundle as never);
      for (const name of SW_RUNTIME) collected.set(name, join(root, 'node_modules', name));
      const out: string[] = [
        'Wassup Ukulele — 제3자 오픈소스 라이선스 고지',
        '이 앱의 배포 파일(앱 번들, 워커 번들, 서비스 워커 런타임)에 들어 있는 오픈소스 패키지와 그 라이선스 전문입니다.',
        '',
      ];
      for (const [name, dir] of [...collected.entries()].sort()) {
        let version = '', license = '';
        try { const j = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')); version = j.version; license = j.license; } catch { /* 없음 */ }
        const lf = existsSync(dir) ? readdirSync(dir).find((f) => /^(licen[cs]e|copying)/i.test(f)) : undefined;
        const text = lf ? readFileSync(join(dir, lf), 'utf8').trim() : '(라이선스 파일 없음 — package.json: ' + license + ')';
        out.push('='.repeat(72), `${name} ${version} — ${license}`, '='.repeat(72), text, '');
        listed.add(name);
      }
      // 7차: 화면 스타일 글꼴(src/ui/fonts, OFL 1.1)도 같은 고지에 싣는다
      const fontDir = join(root, 'src/ui/fonts');
      for (const f of existsSync(fontDir) ? readdirSync(fontDir).filter((n) => /^OFL-.*\.txt$/.test(n)).sort() : []) {
        const name = f.replace(/^OFL-|\.txt$/g, '');
        out.push('='.repeat(72), fontNoticeTitle(name), '='.repeat(72), readFileSync(join(fontDir, f), 'utf8').trim(), '');
      }
      this.emitFile({ type: 'asset', fileName: 'THIRD_PARTY_LICENSES.txt', source: out.join('\n') });
    },
    closeBundle: {
      order: 'post',
      sequential: true,
      handler() {
        const dir = resolve(root, outDir);
        if (!existsSync(dir)) return;
        const missing = new Set<string>();
        for (const f of readdirSync(dir).filter((n) => /^(workbox-.*|sw)\.js$/.test(n))) {
          for (const m of readFileSync(join(dir, f), 'utf8').matchAll(/workbox:([a-z-]+):\d/g)) {
            const pkg = `workbox-${m[1]}`;
            if (pkg !== 'workbox-sw' && !listed.has(pkg)) missing.add(pkg);
          }
        }
        if (missing.size) throw new Error(`라이선스 고지에 없는 서비스 워커 패키지: ${[...missing].join(', ')} — vite.config.ts SW_RUNTIME에 추가`);
      },
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [
    preact(),
    thirdPartyLicenses(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false, // registered manually in src/main.tsx
      includeAssets: ['icon-v2.svg', 'apple-touch-icon-v2.png', 'icon-192-v2.png', 'icon-512-v2.png', 'icon-1024-v2.png'],
      manifest: {
        name: 'Wassup Ukulele',
        short_name: 'Wassup Ukulele',
        lang: 'ko',
        start_url: './',
        scope: './',
        display: 'standalone',
        // 앱 아이콘: 2026. 12. 16. 헤드+코드 점 안(C 무대 조명 색). 시작 화면 색은 C 기준
        background_color: '#0C0D1C',
        theme_color: '#0C0D1C',
        icons: [
          // iOS는 PNG를 쓴다(WebKit 256429: SVG가 있으면 PNG를 안 고르는 경우가 있어 PNG를 앞에 둠, QA r2 신11)
          { src: 'icon-192-v2.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512-v2.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-1024-v2.png', sizes: '1024x1024', type: 'image/png', purpose: 'any' },
          { src: 'icon-v2.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
      workbox: {
        // 7차: 글꼴은 기본 스타일 C 글꼴만 미리 캐시. A·B 글꼴은 처음 쓸 때 아래 runtimeCaching(CacheFirst)으로 캐시
        // 7차 재작업: ♭·♯ 전용 UkeAcc(U-acc-*, 3개 합계 약 3KB)는 세 스타일 공통이라 함께 미리 캐시
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,txt}', 'assets/C-*.woff2', 'assets/U-*.woff2'],
        runtimeCaching: [
          { urlPattern: /\/assets\/[AB]-[^/]+\.woff2$/, handler: 'CacheFirst', options: { cacheName: 'uke-fonts' } },
        ],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  worker: { format: 'es', plugins: () => [licenseCollector()] },
  // 7차 재작업: 글꼴은 작아도(UkeAcc 1KB) data: URL로 넣지 않음 — CSP default-src 'self'가 data: 글꼴을 막고, 파일이어야 미리 캐시됨
  build: { target: 'es2022', sourcemap: false, assetsInlineLimit: (file: string) => (file.endsWith('.woff2') ? false : undefined) },
});
