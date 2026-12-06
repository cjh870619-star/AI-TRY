// 수동 브라우저 확인(재작업): 실제 크롬에서 가져오기 워커·시간 제한·재현 링크 처리 시간.
// 실행: (app에서) npx vite --port 4277 --strictPort &  →  node test/music/browser-import-worker.mjs
import { chromium } from '@playwright/test';
const BASE = process.env.BASE ?? 'http://localhost:4277/';
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome' });
const page = await browser.newPage();
await page.goto(BASE);
const out = await page.evaluate(async () => {
  const wc = await import('/src/import/worker-client.ts');
  const rc = await import('/src/ui/import-receive.ts');
  const res = {};
  // 1) 실제 워커로 정상 해석
  let t = performance.now();
  const ok = await wc.runImport({ v: 1, url: 'https://chordtool.com/x', title: '가짜', html: '<div>[C][4]가나 [G7][4]다라</div>' });
  res.normal = { ok: ok.ok, site: ok.site, ms: Math.round(performance.now() - t) };
  // 2) 보안 검토 재현 입력(공백 20만, 이전 크롬 28초) — 해석 시간과 메인 스레드 최대 정지 시간
  const mk = (text) => ({ v: 1, url: '', title: 'x', text });
  for (const [name, p] of [
    ['directive-200k', mk('C\n가\n{a' + ' '.repeat(200000) + 'x')],
    ['trailing-space-200k', mk('[C]가\na' + ' '.repeat(200000) + 'b')],
    ['deep500-60k', { v: 1, url: 'https://chordtool.com/x', title: 'x', html: '<div>'.repeat(500) + '[C][4]가'.repeat(60000) + '</div>'.repeat(500) }],
  ]) {
    let maxGap = 0; let last = performance.now(); let run = true;
    const tick = () => { const n = performance.now(); maxGap = Math.max(maxGap, n - last); last = n; if (run) setTimeout(tick, 0); };
    setTimeout(tick, 0);
    t = performance.now();
    const r = await wc.runImport(p);
    run = false;
    res[name] = { ok: r.ok, code: r.code, ms: Math.round(performance.now() - t), maxMainThreadGapMs: Math.round(maxGap) };
  }
  // 3) 끝나지 않는 워커 → 2초 뒤 timeout
  t = performance.now();
  const hang = await wc.runImport(mk('[C]가'), { createWorker: () => new Worker('/test/music/hang-worker.js') });
  res.hang = { code: hang.code, ms: Math.round(performance.now() - t) };
  // 4) 해시 수신: 해석 전에 주소에서 지워지는가
  const hash = await (await import('/src/import/index.ts')).encodeImportHash(mk('C\n가\n{a' + ' '.repeat(200000) + 'x'));
  history.replaceState(null, '', location.pathname + hash);
  const pending = rc.receiveFromHash();
  res.hashClearedBeforeParse = location.hash === '';
  const rr = await pending;
  res.hashResult = rr && (rr.ok ? 'ok' : rr.code);
  res.linkLength = (location.origin + location.pathname + hash).length;
  return res;
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
