// 실제 코드툴 페이지 구조(2026. 12. 6. 확인): 악보 원본이 숨은 textarea#songChordSource에 `[코드][박]가사` 형식으로 들어 있고,
// 화면 악보는 별도 앱(div.song-chord-app-wrap)이 그림. 가짜 가사만 사용.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import { importPayload } from '../../src/import/index.ts';
import { decodeAnyImportHash } from '../../src/ui/import-receive.ts';
import { shortcutCode } from '../../src/ui/shortcut-code.ts';

const CODE = readFileSync(join(__dirname, '../../docs/shortcut-personal.js'), 'utf8');
const APP = 'https://uke.example.invalid/app/';

async function run(html: string, url: string): Promise<string> {
  const dom = new JSDOM(html, { url, runScripts: 'outside-only' });
  const w = dom.window as unknown as Record<string, unknown> & { eval(s: string): unknown };
  w.TextEncoder = TextEncoder;
  w.CompressionStream = CompressionStream;
  const fn = w.eval(`(function (completion) {\n${shortcutCode(CODE, APP)}\n})`) as (cb: (v: unknown) => void) => void;
  return new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('no completion')), 10000); fn((v) => { clearTimeout(t); res(String(v)); }); });
}

const SOURCE = `(원키 E → 쉬운 키 Em로 표기)

[D][2] [G][2] [Em][2] [Em][2]
[Em][1] [G][1] [C][4] [D][4]

[G][4]가나다라 마바사 아자차
[B7][4]카타 [C][4]파하 가나다
[D][4]라마바[G][4]사아 자차`;

function page(opts: { host?: string; id?: string; tag?: 'textarea' | 'div'; source?: string; secret?: boolean } = {}) {
  const tag = opts.tag ?? 'textarea';
  return `<!doctype html><html><head><title>가나다 노래? 코드 / 가사 / 악보 - 라마바</title></head><body>
<header class="ct-header"><a class="ct-logo"><div class="ct-logo-mark">C</div></a></header>
<main class="ct-main"><div class="ct-container"><h1>가나다 노래?</h1>
<div class="song-chord-card"><h2 class="song-feature-title">코드 악보</h2>
<${tag} id="${opts.id ?? 'songChordSource'}" style="display:none">${opts.source ?? SOURCE}</${tag}>
<div class="song-used-chords"><a class="song-used-chip">D</a><a class="song-used-chip">G</a></div>
<div class="song-chord-app-wrap"><canvas></canvas></div></div>
${opts.secret ? '<textarea name="memo" style="display:none">SECRET-MEMO [C][4]비밀</textarea>' : ''}
</div></main></body></html>`;
}

describe('단축어: 코드툴 숨은 악보 원본(textarea#songChordSource)', () => {
  it('실제 구조의 코드툴 곡 페이지 → 악보 원본을 보내고 앱이 박자까지 해석', async () => {
    const out = await run(page(), 'https://chordtool.com/가수/곡');
    expect(out).not.toContain('#import-none');
    const dec = await decodeAnyImportHash(out.slice(APP.length));
    if (!dec.ok) throw new Error(dec.message);
    expect(dec.payload.text).toContain('[D][2] [G][2]');
    expect(JSON.stringify(dec.payload)).not.toMatch(/song-used-chip|ct-logo/);
    const r = importPayload(dec.payload);
    if (!r.ok) throw new Error(r.message);
    expect(r.chordpro).toMatch(/\{title: 가나다 노래\?\}/);
    expect(r.chordpro).toMatch(/\{artist: 라마바\}/);
    expect(r.chordpro).toMatch(/\{key: Em\}/); // 표기된 쉬운 키(원키 E 아님)
    expect(r.chordpro).toContain('[B7:4]');
  });

  it('다른 사이트의 숨은 textarea는 보내지 않음(코드툴 주소에서만)', async () => {
    expect(await run(page(), 'https://evil.example.invalid/p')).toBe(APP + '#import-none=no-sheet~v3.ct0.ta0.app0.vb0');
  });

  it('id가 다르거나 textarea가 아니면 보내지 않음', async () => {
    expect(await run(page({ id: 'other' }), 'https://chordtool.com/a/b')).toBe(APP + '#import-none=no-sheet~v3.ct1.ta0.app1.vb0');
    expect(await run(page({ tag: 'div' }), 'https://chordtool.com/a/b')).toBe(APP + '#import-none=no-sheet~v3.ct1.ta0.app1.vb0');
  });

  it('[코드][박]이 3개 이하인 원본(악보 아님)은 보내지 않음', async () => {
    expect(await run(page({ source: '메모 [C][4] [G][4] 끝' }), 'https://chordtool.com/a/b')).toBe(APP + '#import-none=no-sheet~v3.ct1.ta2.app1.vb0');
  });

  it('페이지의 다른 숨은 입력칸은 함께 보내지 않음', async () => {
    const out = await run(page({ secret: true }), 'https://chordtool.com/a/b');
    const dec = await decodeAnyImportHash(out.slice(APP.length));
    if (!dec.ok) throw new Error(dec.message);
    expect(JSON.stringify(dec.payload)).not.toContain('SECRET-MEMO');
  });

  it('사용자가 선택한 글이 있으면 여전히 선택한 글만', async () => {
    const dom = page();
    const out = await (async () => {
      const d = new JSDOM(dom, { url: 'https://chordtool.com/a/b', runScripts: 'outside-only' });
      const w = d.window as unknown as Record<string, unknown> & { eval(s: string): unknown; getSelection: () => unknown };
      w.TextEncoder = TextEncoder; w.CompressionStream = CompressionStream;
      w.getSelection = () => ({ toString: () => '[C][4]선택한 글' });
      const fn = w.eval(`(function (completion) {\n${shortcutCode(CODE, APP)}\n})`) as (cb: (v: unknown) => void) => void;
      return new Promise<string>((res) => fn((v) => res(String(v))));
    })();
    const dec = await decodeAnyImportHash(out.slice(APP.length));
    if (!dec.ok) throw new Error(dec.message);
    expect(dec.payload.text).toBe('[C][4]선택한 글');
  });
});

// 화면 악보(실제 구조 2026. 12. 7. 확인): i > span.chord.diagram > span.inner > i.diagram#song_rhythm_play_N(박) / span.chord > span.inner > i.name#song_chord_play_N(코드) + chart
function visiblePage(withSource: boolean) {
  const cell = (n: number, name: string, beat: number, lyric: string) =>
    `<i><span class="chord diagram"><span class="inner"><i class="diagram" id="song_rhythm_play_${n}">${beat}<br></i></span></span>${lyric}<span class="chord"><span class="inner"><i class="name" id="song_chord_play_${n}">${name}</i><chart id="chordList${n}"><i></i></chart></span></span></i>`;
  return `<!doctype html><html><head><title>가나다 노래? 코드 / 가사 / 악보 - 라마바</title></head><body><main><h1>가나다 노래?</h1>
<div class="song-chord-card">${withSource ? '' : ''}
<div class="song-chord-app-wrap"><div class="musicTitle">가나다 노래?</div><div class="subject_form"><p>${cell(0, 'D', 2, '')}${cell(1, 'G', 2, '')}${cell(2, 'Em', 2, '')}${cell(3, 'Em', 2, '')}<br>${cell(4, 'G', 4, '가나다라 ')}${cell(5, 'B7', 4, '마바사')}<br>${cell(6, 'C', 4, '아자차')}</p></div></div>
</div></main></body></html>`;
}

describe('단축어: 코드툴 화면 악보 예비 경로(원본 칸이 없을 때)', () => {
  it('코드 이름·박 수를 번호로 짝지어 [코드][박] 형식으로 보내고 앱이 해석', async () => {
    const out = await run(visiblePage(false), 'https://m.chordtool.com/a/b');
    expect(out).not.toContain('#import-none');
    const dec = await decodeAnyImportHash(out.slice(APP.length));
    if (!dec.ok) throw new Error(dec.message);
    expect(dec.payload.text).toContain('[D][2][G][2][Em][2][Em][2]');
    expect(dec.payload.text).toMatch(/\[G\]\[4\]가나다라/);
    expect(dec.payload.text).not.toMatch(/chordList|song_/);
    const r = importPayload(dec.payload);
    if (!r.ok) throw new Error(r.message);
    expect(r.chordpro).toContain('[B7:4]');
    expect(r.chordpro).toMatch(/\{artist: 라마바\}/);
  });

  it('다른 사이트에서는 이 구조여도 쓰지 않음', async () => {
    expect(await run(visiblePage(false), 'https://evil.example.invalid/p')).toMatch(/#import-none=no-sheet~v3\.ct0/);
  });
});

describe('앱: 단축어 진단값 표시', () => {
  it('새 단축어 진단값은 오류 문구 끝에 붙고, 예전 단축어(진단 없음)는 그렇게 알려 줌', async () => {
    const a = await decodeAnyImportHash('#import-none=no-sheet~v3.ct1.ta0.app0.vb0');
    expect(!a.ok && a.message).toContain('[진단 v3.ct1.ta0.app0.vb0]');
    const b = await decodeAnyImportHash('#import-none=no-sheet');
    expect(!b.ok && b.message).toContain('예전 단축어');
    const c = await decodeAnyImportHash('#import-none=no-sheet~<script>x');
    expect(!c.ok && c.message).not.toContain('<');
  });
});
