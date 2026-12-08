// docs/shortcut-personal.js(개인 가져오기용 iOS 단축어 v3, 4차 docs/shortcut.js와 같은 코드)를 jsdom 가짜 페이지에서 실행하고,
// 그 결과 주소를 앱 디코더가 풀어 같은 악보가 나오는지 확인한다. 가짜 HTML 구조·가짜 가사만 사용.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import { importPayload } from '../../src/import/index.ts';
import { decodeAnyImportHash, readClipboardImport, RAW_HASH_PREFIX } from '../../src/ui/import-receive.ts';
import { shortcutCode } from '../../src/ui/shortcut-code.ts';

const ROOT = join(__dirname, '../..');
const CODE = readFileSync(join(ROOT, 'docs/shortcut-personal.js'), 'utf8');
const FX = join(ROOT, 'test/music/fixtures/import/chordtool');
const APP = 'https://uke.example.invalid/app/';

async function runShortcut(html: string, url: string, opts: { compression?: boolean } = {}): Promise<string> {
  const dom = new JSDOM(html, { url, runScripts: 'outside-only' });
  const w = dom.window as unknown as Record<string, unknown> & { eval(s: string): unknown };
  w.TextEncoder = TextEncoder;
  if (opts.compression !== false) w.CompressionStream = CompressionStream;
  else delete w.CompressionStream;
  const code = shortcutCode(CODE, APP);
  const fn = w.eval(`(function (completion) {\n${code}\n})`) as (cb: (v: unknown) => void) => void;
  return new Promise<string>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('completion 호출 없음')), 10_000);
    fn((v) => { clearTimeout(t); resolve(String(v)); });
  });
}

describe('docs/shortcut-personal.js', () => {
  it('개인용 코드 = 4차 공개 단축어(git d8e4476 docs/shortcut.js)와 같은 내용', async () => {
    const { execFileSync } = await import('node:child_process');
    let v4 = '';
    try { v4 = execFileSync('git', ['show', 'd8e4476:docs/shortcut.js'], { cwd: ROOT, encoding: 'utf8' }); } catch { return; } // 얕은 복제 등 기록이 없으면 건너뜀
    expect(CODE).toBe(v4);
  });

  it('B 상한 300,000자와 같은 값, 코드툴 가짜 5종은 악보 영역만 보내 상한보다 훨씬 작음', async () => {
    expect(CODE).toContain('var MAX_HTML = 300000;');
    for (const n of readdirSync(FX).filter((f) => f.endsWith('.input.html'))) {
      const out = await runShortcut(readFileSync(join(FX, n), 'utf8'), 'https://www.chordtool.com/song/1');
      const dec = await decodeAnyImportHash(out.slice(APP.length));
      expect(dec.ok && dec.payload.html!.length).toBeLessThan(3000);
    }
  });

  it('has the placeholder and no network calls', () => {
    expect(CODE).toContain("'__APP_URL__'");
    expect(CODE).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|eval\(|new Function|cloneNode|importNode|innerHTML|outerHTML|createElement/);
    expect(shortcutCode(CODE, APP)).toContain(`'${APP}'`);
    expect(shortcutCode(CODE, "x'y")).toContain("'x\\'y'");
  });

  const names = readdirSync(FX).filter((f) => f.endsWith('.input.html')).map((f) => f.replace('.input.html', '')).sort();
  for (const n of names) {
    for (const compression of [true, false]) {
      it(`${n} (${compression ? '압축' : '비압축, iOS 16.4 미만'}) → 앱 디코더 → 같은 악보`, async () => {
        const html = readFileSync(join(FX, `${n}.input.html`), 'utf8');
        const pageUrl = 'https://www.chordtool.com/song/00000';
        const out = await runShortcut(html, pageUrl + '?token=URL-QUERY-TOKEN#frag', { compression });
        expect(out.startsWith(APP + (compression ? '#import=' : RAW_HASH_PREFIX))).toBe(true);
        const dec = await decodeAnyImportHash(out.slice(APP.length));
        if (!dec.ok) throw new Error(dec.message);
        expect(dec.payload.url).toBe(pageUrl); // 쿼리·조각 제거
        expect(dec.payload.html).not.toMatch(/<script|onerror|<iframe/i);
        const got = importPayload(dec.payload);
        const title = new JSDOM(html).window.document.title;
        const want = importPayload({ v: 1, url: pageUrl, title, html });
        if (!got.ok || !want.ok) throw new Error('import failed');
        expect(got.site).toBe('chordtool');
        expect(got.chordpro).toBe(want.chordpro);
        // 홈 화면 앱 경로: 같은 주소를 클립보드에 복사한 경우
        const clip = await readClipboardImport(out);
        expect(clip.ok).toBe(true);
      });
    }
  }

  it('보안: 숨은 요소·주석·편집 중 글·광고는 빠지고, 페이지 요소를 복제하지 않는다', async () => {
    const html = `<!doctype html><html><head><title>가짜 노래 - 코드툴</title><style>.gone{display:none}</style></head><body>
      <div class="user">user-visible-name</div><!-- COMMENT-SECRET -->
      <div hidden>HIDDEN-PROFILE-EMAIL</div><div class="gone">DISPLAY-NONE-PHONE</div><div aria-hidden="true">ARIA-HIDDEN-X</div>
      <div contenteditable="true">EDITABLE-DRAFT-TEXT</div><img src="https://img.example/eager.png">
      <h1>가짜 노래</h1><table><tr><th>가수</th><td>가짜가수</td></tr></table>
      <div class="sheet">[C][4]가나다라 <span style="display:none">SHEET-HIDDEN</span>[G7][4]마바사<br>[F][2]아자 [C][2]차카</div>
      <div class="ad">[광고] AD-TEXT</div></body></html>`;
    const dom = new JSDOM(html, { url: 'https://www.chordtool.com/song/1?probe=1', runScripts: 'outside-only' });
    const w = dom.window as unknown as Record<string, unknown> & { eval(s: string): unknown; Node: { prototype: Record<string, unknown> }; Document: { prototype: Record<string, unknown> } };
    w.TextEncoder = TextEncoder; w.CompressionStream = CompressionStream;
    const forbid = () => { throw new Error('페이지 요소 복제·생성 금지'); };
    w.Node.prototype.cloneNode = forbid; w.Document.prototype.importNode = forbid; w.Document.prototype.createElement = forbid;
    const fn = w.eval(`(function (completion) {\n${shortcutCode(CODE, APP)}\n})`) as (cb: (v: unknown) => void) => void;
    const out = await new Promise<string>((res) => fn((v) => res(String(v))));
    const dec = await decodeAnyImportHash(out.slice(APP.length));
    if (!dec.ok) throw new Error(dec.message);
    const sent = JSON.stringify(dec.payload);
    for (const secret of ['user-visible-name', 'COMMENT-SECRET', 'HIDDEN-PROFILE-EMAIL', 'DISPLAY-NONE-PHONE', 'ARIA-HIDDEN-X', 'EDITABLE-DRAFT-TEXT', 'eager.png', 'SHEET-HIDDEN', 'AD-TEXT', 'probe'])
      expect(sent, secret).not.toContain(secret);
    expect(dec.payload.url).toBe('https://www.chordtool.com/song/1');
    const r = importPayload(dec.payload);
    expect(r.ok && r.chordpro).toContain('{artist: 가짜가수}');
    expect(r.ok && r.chordpro).toContain('[G7:4]마바사');
  });

  // 보안 r2 N2: 비밀 값을 심은 가짜 페이지(jsdom에서 판정 가능한 것. 크기·위치 기반 숨김은 크롬 e2e에서)
  async function sendFrom(html: string, url = 'https://site.example/p?id=1', opts: { select?: string } = {}) {
    const dom = new JSDOM(html, { url, runScripts: 'outside-only', pretendToBeVisual: true });
    const w = dom.window as unknown as Record<string, unknown> & { eval(s: string): unknown; document: Document };
    w.TextEncoder = TextEncoder; w.CompressionStream = CompressionStream;
    if (opts.select) {
      const el = [...w.document.querySelectorAll('*')].find((e) => e.children.length === 0 && e.textContent === opts.select)!;
      const r = w.document.createRange(); r.selectNodeContents(el);
      (dom.window.getSelection()!).addRange(r);
    }
    const fn = w.eval(`(function (completion) {\n${shortcutCode(CODE, APP)}\n})`) as (cb: (v: unknown) => void) => void;
    return new Promise<string>((res) => fn((v) => res(String(v))));
  }
  const SECRETS_GENERIC = `<!doctype html><html><head><title>가짜 노래 - 홍길동님</title></head><body>
    <header>SECRET-HEADER-USERNAME</header><div class="uid-CLASS-UID">C       G7
가나다라 마바사</div><div class="comment">COMMENT-AUTHOR: 좋아요</div>
    <div inert>INERT-TEXT</div><details><summary>더보기</summary>DETAILS-CLOSED</details></body></html>`;

  it('N2 ⓐ: 코드툴식도 <pre>도 없는 사이트 → 본문을 보내지 않고 #import-none=no-sheet', async () => {
    const out = await sendFrom(SECRETS_GENERIC);
    expect(out).toBe(APP + '#import-none=no-sheet~v3.ct0.ta0.app0.vb0');
    const r = await decodeAnyImportHash(out.slice(APP.length));
    expect(!r.ok && r.code).toBe('no-sheet');
  });

  it('N2: 사용자가 선택한 글이 있으면 그 글자만(text)', async () => {
    const out = await sendFrom(SECRETS_GENERIC.replace('<div class="uid-CLASS-UID">C       G7\n가나다라 마바사</div>', '<p>[C]가나다 [G7]라마바</p>'), undefined, { select: '[C]가나다 [G7]라마바' });
    const dec = await decodeAnyImportHash(out.slice(APP.length));
    if (!dec.ok) throw new Error(dec.message);
    expect(dec.payload.text).toBe('[C]가나다 [G7]라마바');
    expect(dec.payload.html).toBeUndefined();
    expect(JSON.stringify(dec.payload)).not.toMatch(/SECRET|COMMENT|INERT|DETAILS|CLASS-UID/);
  });

  it('N2 ⓑ·B 상한: 보낼 HTML이 30만 자 넘으면 innerText 대체 없이 #import-none=too-large', async () => {
    const big = `<!doctype html><html><body><pre>${'C   G7\n가나다라\n'.repeat(26000)}</pre><div contenteditable>EDITABLE</div><div aria-hidden="true">ARIA-HIDDEN</div></body></html>`;
    expect(await sendFrom(big)).toBe(APP + '#import-none=too-large~v3.ct0.ta0.app0.vb0');
  });

  it('N2: <pre>만 보낼 때도 inert·닫힌 details·opacity 0 안의 글은 빠짐', async () => {
    const html = `<!doctype html><html><body><header>SECRET-HEADER</header><pre>C       G7
가나다라 마바사<span inert>INERT-IN-PRE</span><span style="opacity:0">OPACITY0</span></pre>
      <details><summary>열기</summary><pre>DETAILS-PRE</pre></details></body></html>`;
    const dec = await decodeAnyImportHash((await sendFrom(html)).slice(APP.length));
    if (!dec.ok) throw new Error(dec.message);
    expect(dec.payload.html).toContain('가나다라');
    for (const sec of ['SECRET-HEADER', 'INERT-IN-PRE', 'OPACITY0', 'DETAILS-PRE']) expect(dec.payload.html, sec).not.toContain(sec);
  });

  it("N2 ⓒ: 코드툴식 — '가수'는 값 글자만, '원키'는 악보 앞 한 줄만(부모 영역·댓글 제외)", async () => {
    const html = `<!doctype html><html><head><title>가짜 노래 - 코드툴</title></head><body>
      <h1>가짜 노래</h1>
      <div class="profile"><span>PROFILE-IN-PARENT 010-1234-5678</span><table><tr><th>가수</th><td>가짜가수</td></tr><tr><th>작사</th><td>WRITER-SECRET</td></tr></table></div>
      <div class="keys">원키 : C / 남자키 : C</div>
      <div class="sheet">[C][4]가나다라 [G7][4]마바사<br>[F][2]아자 [C][2]차카</div>
      <div class="comments"><p><b>COMMENTER-NAME</b> 원키로 치니까 좋네요 COMMENT-BODY</p></div></body></html>`;
    const dec = await decodeAnyImportHash((await sendFrom(html, 'https://www.chordtool.com/song/9?x=1')).slice(APP.length));
    if (!dec.ok) throw new Error(dec.message);
    const sent = JSON.stringify(dec.payload);
    for (const sec of ['PROFILE-IN-PARENT', '010-1234', 'WRITER-SECRET', 'COMMENTER-NAME', 'COMMENT-BODY']) expect(sent, sec).not.toContain(sec);
    const r = importPayload(dec.payload);
    if (!r.ok) throw new Error(r.message);
    expect(r.chordpro).toContain('{artist: 가짜가수}');
    expect(r.chordpro).toContain('{key: C}');
    expect(r.chordpro).toContain('[G7:4]마바사');
  });

  it('generic page (lyrics with chords above) also round-trips', async () => {
    const html = '<!doctype html><html><head><title>가짜 범용</title></head><body><pre>C       G7\n가나다라 마바사아\nF    C\n자차카타 파하</pre></body></html>';
    const out = await runShortcut(html, 'https://unknown.example.invalid/p');
    const dec = await decodeAnyImportHash(out.slice(APP.length));
    expect(dec.ok).toBe(true);
    if (dec.ok) {
      const r = importPayload(dec.payload);
      expect(r.ok && r.chordpro).toContain('[G7]');
    }
  });
});
