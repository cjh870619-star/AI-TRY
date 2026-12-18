import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  importPayload,
  normalizePayload,
  encodeImportHash,
  decodeImportHash,
  parseClipboardText,
  createRegistry,
  defaultRegistry,
  chordtoolParser,
  detectSite,
  LIMITS,
  type SiteParser,
} from '../../src/import';

const fx = (p: string) => join(__dirname, 'fixtures/import', p);
const read = (p: string) => readFileSync(fx(p), 'utf8');

// 외부 요청·스크립트 실행 감시
let fetchSpy: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchSpy = vi.fn(() => {
    throw new Error('외부 요청 금지');
  });
  vi.stubGlobal('fetch', fetchSpy);
  vi.stubGlobal('XMLHttpRequest', vi.fn(() => {
    throw new Error('외부 요청 금지');
  }));
  delete (globalThis as Record<string, unknown>).__pwned;
});
afterEach(() => {
  expect(fetchSpy).not.toHaveBeenCalled();
  expect((globalThis as Record<string, unknown>).__pwned).toBeUndefined();
  vi.unstubAllGlobals();
});

describe('코드툴 가짜 구조 HTML 5개 → 기대 ChordPro', () => {
  const names = readdirSync(fx('chordtool')).filter((f) => f.endsWith('.input.html')).map((f) => f.replace('.input.html', '')).sort();
  it('픽스처 5개', () => expect(names.length).toBe(5));
  for (const n of names) {
    it(n, () => {
      const r = importPayload({
        v: 1,
        url: 'https://chordtool.com/song/00000',
        title: read(`chordtool/${n}.title.txt`),
        html: read(`chordtool/${n}.input.html`),
      });
      if (!r.ok) throw new Error(`${r.code}: ${r.message}`);
      expect(r.site).toBe('chordtool');
      expect(r.format).toBe('chordtool-inline');
      expect(r.chordpro).toBe(read(`chordtool/${n}.expected.cho`));
      expect(r.unknownChords).toEqual([]);
    });
  }

  it('떨어진 박 표기는 경고로 남긴다(04)', () => {
    const r = importPayload({ v: 1, url: 'https://chordtool.com/x', title: 't', html: read('chordtool/04-pre-waltz.input.html') });
    expect(r.ok && r.warnings.some((w) => w.includes('[2]'))).toBe(true);
  });

  it('미리보기: 제목·가수·키·처음 8줄', () => {
    const r = importPayload({ v: 1, url: 'https://www.chordtool.com/song/1', title: '', html: read('chordtool/02-p-sections.input.html') });
    if (!r.ok) throw new Error(r.message);
    expect(r.meta).toEqual({ title: '가짜 노래 둘', artist: '연습 밴드', key: 'G' });
    expect(r.preview.length).toBeLessThanOrEqual(8);
    expect(r.preview[0]).toBe('[G:4]도레미파 [Em:4]솔라시도');
  });

  it('"아직 코드 악보가 등록되지 않았습니다" 페이지는 no-chords', () => {
    const html = '<html><body><h1>가짜</h1><div>아직 코드 악보가 등록되지 않았습니다</div><p>[광고]</p></body></html>';
    const r = importPayload({ v: 1, url: 'https://chordtool.com/song/2', title: '가짜', html });
    expect(r).toMatchObject({ ok: false, code: 'no-chords' });
  });
});

describe('범용 형식 5개 → 기대 ChordPro', () => {
  const names = readdirSync(fx('generic')).filter((f) => f.endsWith('.payload.json')).map((f) => f.replace('.payload.json', '')).sort();
  const formats: Record<string, string> = {
    '01-chordpro-paste': 'chordpro',
    '02-cow-korean': 'chords-over-words',
    '03-chordtool-text': 'chordtool-inline',
    '04-cow-english': 'chords-over-words',
    '05-html-pre': 'chords-over-words',
  };
  it('픽스처 5개', () => expect(names.length).toBe(5));
  for (const n of names) {
    it(n, () => {
      const r = importPayload(JSON.parse(read(`generic/${n}.payload.json`)));
      if (!r.ok) throw new Error(`${r.code}: ${r.message}`);
      expect(r.site).toBe('generic');
      expect(r.format).toBe(formats[n]);
      expect(r.chordpro).toBe(read(`generic/${n}.expected.cho`));
    });
  }

  it('인식 못 한 코드 목록', () => {
    const r = importPayload({ v: 1, url: '', title: '', text: '[C]가 [Hm7]나 [N.C.]다\n' });
    expect(r.ok && r.unknownChords).toEqual(['Hm7', 'N.C.']);
  });
});

describe('수신 어댑터 — URL 해시', () => {
  it('왕복(deflate-raw + base64url)', async () => {
    const p = { v: 1 as const, url: 'https://chordtool.com/song/1', title: '가짜', html: read('chordtool/01-div-br.input.html') };
    const hash = await encodeImportHash(p);
    expect(hash.startsWith('#import=')).toBe(true);
    expect(hash).toMatch(/^#import=[A-Za-z0-9_-]+$/);
    const back = await decodeImportHash(hash);
    expect(back).toEqual({ ok: true, payload: p });
    // 압축 효과
    expect(hash.length).toBeLessThan(p.html.length);
  });
  it('해시 없이 값만 줘도 된다', async () => {
    const hash = await encodeImportHash({ v: 1, url: '', title: '', text: '[C]가' });
    expect((await decodeImportHash(hash.slice('#import='.length))).ok).toBe(true);
  });
});

describe('수신 어댑터 — 클립보드', () => {
  it('JSON 페이로드', () => {
    const r = parseClipboardText(JSON.stringify({ v: 1, url: 'https://chordtool.com/a', title: '가짜', html: '<p>[C][4]가</p>' }));
    expect(r.ok && r.payload.url).toBe('https://chordtool.com/a');
  });
  it('일반 텍스트(사용자가 직접 복사한 악보)는 text 페이로드', () => {
    const r = parseClipboardText('C   G\n가나 다라\n');
    expect(r).toEqual({ ok: true, payload: { v: 1, url: '', title: '', text: 'C   G\n가나 다라\n' } });
  });
  it('{로 시작하는 ChordPro 텍스트는 JSON 실패 시 텍스트로', () => {
    const r = parseClipboardText('{title: 가짜}\n[C]가\n');
    expect(r.ok && r.payload.text).toBe('{title: 가짜}\n[C]가\n');
  });
});

describe('사이트 판별·플러그인 레지스트리', () => {
  it('호스트로 판별(서브도메인 포함, 비슷한 이름 제외)', () => {
    expect(detectSite(defaultRegistry, 'https://chordtool.com/x')?.id).toBe('chordtool');
    expect(detectSite(defaultRegistry, 'https://m.chordtool.com/x')?.id).toBe('chordtool');
    expect(detectSite(defaultRegistry, 'https://notchordtool.com/x')).toBeUndefined();
    expect(detectSite(defaultRegistry, 'https://chordtool.com.evil.invalid/x')).toBeUndefined();
    expect(detectSite(defaultRegistry, '')).toBeUndefined();
  });
  it('플러그인 추가가 쉽다(가짜 사이트 파서 등록)', () => {
    const fake: SiteParser = {
      id: 'fake-site',
      match: (u) => u.hostname === 'fake.invalid',
      parse: () => ({ ok: true, chordpro: '[C]가짜\n', format: 'chordpro', warnings: [] }),
    };
    const reg = createRegistry([chordtoolParser, fake]);
    const r = importPayload({ v: 1, url: 'https://fake.invalid/1', title: '', text: 'x' }, { registry: reg });
    expect(r.ok && r.site).toBe('fake-site');
  });
  it('사이트 파서가 구조를 못 찾으면(no-sheet) 범용 파서로 넘어간다', () => {
    const html = '<pre>C    G\n가나 다라</pre>';
    const r = importPayload({ v: 1, url: 'https://chordtool.com/odd', title: '', html });
    expect(r.ok && r.site).toBe('generic');
  });
  it('사이트 파서가 예외를 던져도 실패 사유로 바뀐다', () => {
    const bad: SiteParser = { id: 'bad', match: () => true, parse: () => { throw new Error('boom'); } };
    const r = importPayload({ v: 1, url: 'https://x.invalid/', title: '', text: '[C]가' }, { registry: createRegistry([bad]) });
    expect(r.ok).toBe(true); // 범용 파서로 계속
  });
});

describe('손상·악성 입력 — 예외 없이 실패 사유', () => {
  const bomb = async () => {
    // 압축하면 작지만 풀면 LIMITS.maxDecodedBytes를 넘는 입력
    const big = new Uint8Array(LIMITS.maxDecodedBytes + 1024).fill(0x20);
    const cs = new CompressionStream('deflate-raw');
    const w = cs.writable.getWriter();
    void w.write(big);
    void w.close();
    const bytes = new Uint8Array(await new Response(cs.readable).arrayBuffer());
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return '#import=' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  const b64 = (s: string) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const deflate = async (s: string) => {
    const cs = new CompressionStream('deflate-raw');
    const w = cs.writable.getWriter();
    void w.write(new TextEncoder().encode(s));
    void w.close();
    let bin = '';
    for (const b of new Uint8Array(await new Response(cs.readable).arrayBuffer())) bin += String.fromCharCode(b);
    return '#import=' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };

  const cases: [string, () => Promise<unknown>, string][] = [
    ['1 빈 해시', () => decodeImportHash(''), 'empty'],
    ['2 값 없는 해시', () => decodeImportHash('#import='), 'empty'],
    ['3 잘못된 base64 문자', () => decodeImportHash('#import=@@@!!$$'), 'bad-encoding'],
    ['4 base64는 맞지만 deflate 아님', () => decodeImportHash('#import=' + b64('\xff\xfe\xfd garbage')), 'bad-encoding'],
    ['5 압축 폭탄(풀면 한도 초과)', async () => decodeImportHash(await bomb()), 'too-large'],
    ['6 거대 해시', () => decodeImportHash('#import=' + 'A'.repeat(LIMITS.maxHashChars + 1)), 'too-large'],
    ['7 JSON 아님', async () => decodeImportHash(await deflate('not json {')), 'bad-json'],
    ['8 버전 다름', async () => decodeImportHash(await deflate('{"v":2,"url":"","title":"","text":"[C]"}')), 'unsupported-version'],
    ['9 배열 페이로드', async () => decodeImportHash(await deflate('[1,2,3]')), 'bad-payload'],
    ['10 javascript: URL', async () => importPayload({ v: 1, url: 'javascript:alert(1)', title: '', text: '[C]가' }), 'bad-url'],
    ['11 스크립트 태그 안에만 코드', async () => importPayload({ v: 1, url: 'https://chordtool.com/1', title: '', html: '<script>globalThis.__pwned=1;"[C][4]가나"</script><img src=x onerror="globalThis.__pwned=1"><style>[C][4]</style>' }), 'no-chords'],
    ['12 null 페이로드', async () => importPayload(null), 'bad-payload'],
    ['13 html·text 둘 다 없음', async () => importPayload({ v: 1, url: '', title: '' }), 'empty'],
    ['14 거대 클립보드', async () => parseClipboardText('가'.repeat(LIMITS.maxContentChars + 1)), 'too-large'],
    ['15 공백뿐인 클립보드', async () => parseClipboardText('   \n\t  '), 'empty'],
    ['16 숫자 대괄호뿐', async () => importPayload({ v: 1, url: '', title: '', text: '[4][4]가나 [2]다' }), 'no-chords'],
    ['17 코드 없는 일반 글', async () => importPayload({ v: 1, url: '', title: '', text: '그냥 가짜 문장입니다.\n둘째 줄.' }), 'no-chords'],
    ['18 문자열 아닌 필드', async () => importPayload({ v: 1, url: 42, title: [], text: {} }), 'bad-payload'],
    ['19 너무 긴 제목', async () => importPayload({ v: 1, url: '', title: 'x'.repeat(LIMITS.maxTitleChars + 1), text: '[C]가' }), 'bad-payload'],
    ['20 깊게 중첩된 HTML', async () => importPayload({ v: 1, url: 'https://chordtool.com/d', title: '', html: '<div>'.repeat(5000) + '가나' + '</div>'.repeat(5000) }), 'no-chords'],
  ];
  for (const [name, run, code] of cases) {
    // 20번(깊은 중첩)은 Node용 jsdom 파서가 느려(약 4~5초) 시간 한도를 넉넉히 둔다
    it(name, { timeout: 30_000 }, async () => {
      let r: unknown;
      await expect((async () => { r = await run(); })()).resolves.toBeUndefined();
      expect(r).toMatchObject({ ok: false, code });
      expect(typeof (r as { message: string }).message).toBe('string');
    });
  }

  it('__proto__ 키로 프로토타입 오염 안 됨', () => {
    const r = parseClipboardText('{"v":1,"url":"","title":"","text":"[C]가","__proto__":{"polluted":1}}');
    expect(r.ok).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.keys(r.ok ? r.payload : {})).toEqual(['v', 'url', 'title', 'text']);
  });

  it('normalizePayload는 알려진 필드만 복사하고 제어 문자를 지운다', () => {
    const r = normalizePayload({ v: 1, url: ' https://chordtool.com/a ', title: '가\u0000짜‮', html: '<p>x</p>', extra: 'x' });
    expect(r).toEqual({ ok: true, payload: { v: 1, url: 'https://chordtool.com/a', title: '가짜', html: '<p>x</p>' } });
  });
});

describe('정적 점검 — 소스에 외부 요청·동적 실행 코드 없음', () => {
  const walk = (d: string): string[] =>
    readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
  it('fetch/XMLHttpRequest/WebSocket/eval/new Function/innerHTML/document.write 미사용', () => {
    const files = walk(join(__dirname, '../../src')).filter((f) => f.endsWith('.ts'));
    for (const f of files) {
      const src = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
      expect(src, f).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|WebSocket|\beval\s*\(|new\s+Function|innerHTML|outerHTML|document\.write|importScripts/);
      // D9: 외부 전송은 이용 통계 한 곳(동의한 경우만, src/analytics/index.ts)뿐
      if (!f.replace(/\\/g, '/').endsWith('src/analytics/index.ts')) expect(src, f).not.toMatch(/sendBeacon/);
    }
    const sends = files.filter((f) => /sendBeacon/.test(readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')));
    expect(sends.map((f) => f.replace(/\\/g, '/').split('/src/')[1])).toEqual(['analytics/index.ts']);
  });
});
