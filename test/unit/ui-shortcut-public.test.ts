// 5차 재작업: 공개용 단축어(docs/shortcut.js)는 선택한 글과 보이는 <pre>만 읽는다.
// 특정 사이트 분기·사이트 이름·숨은 원본 읽기가 없어야 한다. 개인용(docs/shortcut-personal.js)은 ui-shortcut.test.ts에서 시험.
// 가짜 HTML 구조·가짜 가사만 사용.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import { importPayload } from '../../src/import/index.ts';
import { decodeAnyImportHash, readClipboardImport, RAW_HASH_PREFIX } from '../../src/ui/import-receive.ts';
import { shortcutCode } from '../../src/ui/shortcut-code.ts';

const ROOT = join(__dirname, '../..');
const CODE = readFileSync(join(ROOT, 'docs/shortcut.js'), 'utf8');
const APP = 'https://uke.example.invalid/app/';
const SITE_NAMES = /코드툴|chordtool|songChordSource/i;

async function send(html: string, url = 'https://site.example.invalid/p?id=1', opts: { select?: string; compression?: boolean } = {}) {
  const dom = new JSDOM(html, { url, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window as unknown as Record<string, unknown> & { eval(s: string): unknown; document: Document };
  w.TextEncoder = TextEncoder;
  if (opts.compression !== false) w.CompressionStream = CompressionStream;
  else delete w.CompressionStream;
  if (opts.select) {
    const el = [...w.document.querySelectorAll('*')].find((e) => e.children.length === 0 && e.textContent === opts.select)!;
    const r = w.document.createRange(); r.selectNodeContents(el);
    dom.window.getSelection()!.addRange(r);
  }
  const fn = w.eval(`(function (completion) {\n${shortcutCode(CODE, APP)}\n})`) as (cb: (v: unknown) => void) => void;
  return new Promise<string>((res, rej) => { const t = setTimeout(() => rej(new Error('completion 호출 없음')), 10_000); fn((v) => { clearTimeout(t); res(String(v)); }); });
}

// 코드 사이트처럼 숨은 원본 textarea와 [C][4] 악보 블록이 있는 가짜 페이지
const SITE_LIKE = `<!doctype html><html><head><title>가짜 노래</title></head><body>
  <h1>가짜 노래</h1><table><tr><th>가수</th><td>가짜가수</td></tr></table><div>원키 : C</div>
  <textarea id="songChordSource" style="display:none">[G][4]HIDDEN-SOURCE 가나다 [D][4]라마 [C][4]바사 [G][4]아자</textarea>
  <div class="song-chord-app-wrap"><i id="song_rhythm_play_1">4</i><i class="name" id="song_chord_play_1">G</i>VISIBLE-APP</div>
  <div class="sheet">[C][4]SHEET-BLOCK 가나 [G7][4]다라<br>[F][4]마바 [C][4]사아</div></body></html>`;

describe('docs/shortcut.js (공개용)', () => {
  it('특정 사이트 이름·분기·숨은 원본 id가 코드(주석 포함)에 없음', () => {
    expect(CODE).not.toMatch(SITE_NAMES);
    expect(CODE).not.toMatch(/hostname|song_rhythm_play|song-chord-app|원키|가수/);
  });

  it('자리표시자, 네트워크 요청·요소 복제 없음, 상한 300,000자', () => {
    expect(CODE).toContain("'__APP_URL__'");
    expect(CODE).toContain('var MAX_HTML = 300000;');
    expect(CODE).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|eval\(|new Function|cloneNode|importNode|innerHTML|outerHTML|createElement/);
  });

  it('선택한 글이 있으면 그 글자만(text), 주소는 쿼리 제외', async () => {
    const html = '<!doctype html><html><body><header>SECRET-HEADER</header><p>[C]가나다 [G7]라마바</p><div class="c">COMMENT</div></body></html>';
    const out = await send(html, undefined, { select: '[C]가나다 [G7]라마바' });
    const dec = await decodeAnyImportHash(out.slice(APP.length));
    if (!dec.ok) throw new Error(dec.message);
    expect(dec.payload.text).toBe('[C]가나다 [G7]라마바');
    expect(dec.payload.html).toBeUndefined();
    expect(dec.payload.url).toBe('https://site.example.invalid/p');
    expect(JSON.stringify(dec.payload)).not.toMatch(/SECRET|COMMENT/);
  });

  for (const compression of [true, false]) {
    it(`보이는 <pre>만 html로 보냄 → 앱이 가사 위 코드로 읽음 (${compression ? '압축' : '비압축'})`, async () => {
      const html = `<!doctype html><html><head><title>가짜 범용</title></head><body><header>SECRET-HEADER</header>
        <pre>C       G7\n가나다라 마바사아<span inert>INERT-IN-PRE</span><span style="opacity:0">OPACITY0</span>\nF    C\n자차카타 파하</pre>
        <details><summary>열기</summary><pre>DETAILS-PRE</pre></details><!-- COMMENT-SECRET --></body></html>`;
      const out = await send(html, 'https://unknown.example.invalid/p?token=X#f', { compression });
      expect(out.startsWith(APP + (compression ? '#import=' : RAW_HASH_PREFIX))).toBe(true);
      const dec = await decodeAnyImportHash(out.slice(APP.length));
      if (!dec.ok) throw new Error(dec.message);
      expect(dec.payload.url).toBe('https://unknown.example.invalid/p');
      for (const sec of ['SECRET-HEADER', 'INERT-IN-PRE', 'OPACITY0', 'DETAILS-PRE', 'COMMENT-SECRET', 'token']) expect(JSON.stringify(dec.payload), sec).not.toContain(sec);
      const r = importPayload(dec.payload, { personal: false });
      expect(r.ok && r.chordpro).toContain('[G7]');
      expect((await readClipboardImport(out)).ok).toBe(true);
    });
  }

  it('사이트식 페이지: 숨은 원본·화면 악보 앱·[C][4] 악보 블록·제목·가수·원키를 읽지 않고 no-sheet', async () => {
    const out = await send(SITE_LIKE, 'https://some-site.example.invalid/song/1');
    expect(out).toBe(APP + '#import-none=no-sheet~p1');
    const r = await decodeAnyImportHash(out.slice(APP.length));
    expect(!r.ok && r.code).toBe('no-sheet');
  });

  it('사이트식 페이지라도 사용자가 선택한 글은 그 글자만 보냄(숨은 원본은 안 보냄)', async () => {
    const page = SITE_LIKE.replace('<h1>가짜 노래</h1>', '<h1>가짜 노래</h1><p>[C]가나다 [G7]라마바</p>');
    const out = await send(page, 'https://some-site.example.invalid/song/1', { select: '[C]가나다 [G7]라마바' });
    const dec = await decodeAnyImportHash(out.slice(APP.length));
    if (!dec.ok) throw new Error(dec.message);
    expect(dec.payload.text).toBe('[C]가나다 [G7]라마바');
    expect(JSON.stringify(dec.payload)).not.toMatch(/HIDDEN-SOURCE|VISIBLE-APP|SHEET-BLOCK|가짜가수/);
  });

  it('<pre>도 선택도 없으면 본문을 보내지 않고 no-sheet, 30만 자 넘으면 too-large', async () => {
    expect(await send('<!doctype html><html><body><div>C  G7\n가나다라</div></body></html>')).toBe(APP + '#import-none=no-sheet~p1');
    const big = `<!doctype html><html><body><pre>${'C   G7\n가나다라\n'.repeat(26000)}</pre></body></html>`;
    expect(await send(big)).toBe(APP + '#import-none=too-large~p1');
  });

  it('요소를 복제·생성하지 않음', async () => {
    const html = '<!doctype html><html><body><pre>C       G7\n가나다라 마바사</pre><img src="https://img.example.invalid/x.png"></body></html>';
    const dom = new JSDOM(html, { url: 'https://site.example.invalid/', runScripts: 'outside-only' });
    const w = dom.window as unknown as Record<string, unknown> & { eval(s: string): unknown; Node: { prototype: Record<string, unknown> }; Document: { prototype: Record<string, unknown> } };
    w.TextEncoder = TextEncoder; w.CompressionStream = CompressionStream;
    const forbid = () => { throw new Error('페이지 요소 복제·생성 금지'); };
    w.Node.prototype.cloneNode = forbid; w.Document.prototype.importNode = forbid; w.Document.prototype.createElement = forbid;
    const fn = w.eval(`(function (completion) {\n${shortcutCode(CODE, APP)}\n})`) as (cb: (v: unknown) => void) => void;
    const out = await new Promise<string>((res) => fn((v) => res(String(v))));
    const dec = await decodeAnyImportHash(out.slice(APP.length));
    expect(dec.ok && dec.payload.html).toContain('가나다라');
  });
});

describe('docs/shortcut-guide.md', () => {
  const guide = readFileSync(join(ROOT, 'docs/shortcut-guide.md'), 'utf8');
  const PERSONAL = readFileSync(join(ROOT, 'docs/shortcut-personal.js'), 'utf8');
  const cut = guide.indexOf('## 10. 개인 가져오기를 켠 경우');

  it('4장 코드 = 공개용 docs/shortcut.js 전체, 개인용 절 코드 = docs/shortcut-personal.js 전체', () => {
    const blocks = [...guide.matchAll(/```js\n([\s\S]*?)\n```/g)].map((m) => m[1]);
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toBe(CODE.trimEnd());
    expect(blocks[1]).toBe(PERSONAL.trimEnd());
    expect(guide.indexOf(blocks[1]!)).toBeGreaterThan(cut);
  });

  it('사이트 이름은 개인용 절(10장)에만', () => {
    expect(cut).toBeGreaterThan(0);
    expect(guide.slice(0, cut)).not.toMatch(SITE_NAMES);
    expect(guide.slice(cut)).toMatch(/코드툴/);
  });
});
