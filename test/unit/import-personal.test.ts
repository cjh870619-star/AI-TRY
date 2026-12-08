// 5차 U4(개발팀 K): 개인 가져오기 꺼짐/켜짐에 따른 가져오기 분기. 가사는 모두 가짜 문구.
// 개인용 단축어 v3(docs/shortcut-personal.js)가 보내는 페이로드 형태:
//  - 코드툴 곡 페이지: { v:1, url:'https://chordtool.com/…'(또는 www.), title, text: 숨은 원본(textarea#songChordSource) 또는 화면 악보로 만든 `[코드][박]가사` }
//  - 코드툴처럼 [C][4] 악보 블록이 있는 페이지: { html: 악보 블록 + 제목·가수·원키 }
//  - 그 밖의 사이트: { html: 보이는 <pre> 블록 }, 선택한 글: { text: 선택 글 }
import { describe, it, expect } from 'vitest';
import { importPayload, isPersonalSource, type ImportResult } from '../../src/import/index.ts';
import { handleImportMessage, runImport } from '../../src/import/worker-client.ts';
import { failureView, receiveFromPaste, receivePayload } from '../../src/ui/import-receive.ts';

const CT_SOURCE = '(원키 E → 쉬운 키 Em로 표기)\n\n[G][4]가나다라 마바사\n[B7][4]카타 [C][4]파하 가나다\n[D][4]라마바[G][4]사아 자차';
const CT_TEXT = { v: 1, url: 'https://chordtool.com/song/12', title: '가나다 노래 코드 / 가사 / 악보 - 라마바', text: CT_SOURCE };
const CT_WWW = { ...CT_TEXT, url: 'https://www.chordtool.com/song/12' };
const CT_HTML = { v: 1, url: 'https://chordtool.com/song/1', title: '가짜 - 코드툴', html: '<h1>가짜</h1><div class="sheet">[C][4]가나 [G7][4]다라<br>[F][4]마바 [C][4]사아</div>' };
const CT_SELECTION = { v: 1, url: 'https://chordtool.com/song/3', title: '가짜', text: '[C]가나다 [G7]라마바\n[F]사아자 [C]차카' };
const BEAT_NO_URL = { v: 1, url: '', title: '', text: '[C][4]가나다 [G7][4]라마바\n[F][4]사아자 [C][4]차카' };
const INLINE = { v: 1, url: '', title: '', text: '{title: 가짜 인라인}\n[C]가나다라 [Am]마바사\n[F]아자차 [G7]카타파' };
const COW = { v: 1, url: '', title: '', text: 'C        Am\n가나다라 마바사\nF        G7\n아자차카 타파하' };
const OTHER_PRE = { v: 1, url: 'https://unknown.example.invalid/s/1', title: '가짜', html: '<pre>C        G\n가나다라 마바사\nF        C\n아자차카 타파하</pre>' };
const OTHER_SELECTION = { v: 1, url: 'https://unknown.example.invalid/s/2', title: '가짜', text: '[C]가나다 [G]라마바' };

const off = (p: unknown) => importPayload(p, { personal: false });
const on = (p: unknown) => importPayload(p, { personal: true });
const code = (r: ImportResult) => (r.ok ? 'ok' : r.code);

describe('개인 가져오기 판별(isPersonalSource)', () => {
  it('코드툴 주소(chordtool.com·하위 도메인)면 개인 가져오기 대상', () => {
    expect(isPersonalSource({ url: CT_TEXT.url })).toBe(true);
    expect(isPersonalSource({ url: CT_WWW.url })).toBe(true);
    expect(isPersonalSource({ url: 'https://m.chordtool.com/x' })).toBe(true);
  });
  it('다른 주소·빈 주소·흉내 낸 주소는 아님', () => {
    expect(isPersonalSource({ url: '' })).toBe(false);
    expect(isPersonalSource({ url: OTHER_PRE.url })).toBe(false);
    expect(isPersonalSource({ url: 'https://chordtool.com.example.invalid/x' })).toBe(false);
    expect(isPersonalSource({ url: 'https://notchordtool.com/x' })).toBe(false);
  });
});

describe('꺼짐: 코드툴 전용 해석을 쓰지 않음', () => {
  it('단축어 v3의 코드툴 원본 text 페이로드 → personal-off', () => {
    expect(code(off(CT_TEXT))).toBe('personal-off');
    expect(code(off(CT_WWW))).toBe('personal-off');
  });
  it('코드툴 악보 블록 HTML 페이로드 → personal-off', () => {
    expect(code(off(CT_HTML))).toBe('personal-off');
  });
  it('코드툴 페이지에서 선택한 글도 → personal-off(주소가 코드툴)', () => {
    expect(code(off(CT_SELECTION))).toBe('personal-off');
  });
  it('주소 없이 붙여 넣은 [코드][박] 원본 형식 → personal-off', () => {
    expect(code(off(BEAT_NO_URL))).toBe('personal-off');
  });
  it('안내 문구: 설정 → 개인 가져오기', () => {
    const r = off(CT_TEXT);
    if (r.ok) throw new Error('거부되어야 함');
    const v = failureView(r);
    expect(v.title).toContain('개인 가져오기');
    expect(v.body).toBe('설정 → 개인 가져오기를 켜면 개인 연습용으로 가져올 수 있습니다. 코드 사이트 주소에서 보낸 글은 직접 선택한 글도 받지 않습니다.');
  });
});

describe('꺼짐에서도 범용 텍스트 가져오기는 동작', () => {
  it('[C] 인라인', () => {
    const r = off(INLINE);
    expect(r.ok && r.format).toBe('chordpro');
    expect(r.ok && r.site).toBe('generic');
  });
  it('가사 위 코드 줄', () => {
    expect((r => r.ok && r.format)(off(COW))).toBe('chords-over-words');
  });
  it('다른 사이트의 <pre>·선택한 글', () => {
    expect(code(off(OTHER_PRE))).toBe('ok');
    expect(code(off(OTHER_SELECTION))).toBe('ok');
  });
});

describe('켜짐: 기존과 똑같이 동작', () => {
  it('옵션 없음(기존 호출) = 켜짐 결과', () => {
    for (const p of [CT_TEXT, CT_WWW, CT_HTML, CT_SELECTION, BEAT_NO_URL, INLINE, COW, OTHER_PRE]) expect(on(p)).toEqual(importPayload(p));
  });
  it('코드툴 원본 → 코드툴 파서·박 정보', () => {
    const r = on(CT_TEXT);
    expect(r.ok && r.site).toBe('chordtool');
    expect(r.ok && r.format).toBe('chordtool-inline');
    expect(r.ok && r.chordpro).toContain('[G:4]가나다라');
  });
});

describe('워커 경로에도 설정 전달', () => {
  it('handleImportMessage: personal false → personal-off', () => {
    const out = handleImportMessage({ id: 3, prepared: { payload: CT_TEXT }, personal: false });
    expect(out).toMatchObject({ id: 3, result: { ok: false, code: 'personal-off' } });
    expect(handleImportMessage({ id: 4, prepared: { payload: CT_TEXT } }).result.ok).toBe(true);
  });
  it('runImport(워커 없음): personal false → personal-off, true → ok', async () => {
    expect(code(await runImport(CT_TEXT, { personal: false, createWorker: () => null }))).toBe('personal-off');
    expect(code(await runImport(CT_TEXT, { personal: true, createWorker: () => null }))).toBe('ok');
  });
  it('runImport(워커): 메시지에 personal 실림', async () => {
    const posted: unknown[] = [];
    const w = {
      onmessage: null as ((ev: MessageEvent) => unknown) | null, onerror: null,
      postMessage(m: unknown) { posted.push(m); setTimeout(() => this.onmessage?.({ data: handleImportMessage(structuredClone(m)) } as MessageEvent), 0); },
      terminate() {},
    };
    expect(code(await runImport(CT_TEXT, { personal: false, createWorker: () => w }))).toBe('personal-off');
    expect(posted[0]).toMatchObject({ personal: false });
  });
});

describe('수신 연결(import-receive)', () => {
  it('붙여넣기: 꺼짐에서 인라인 텍스트 ok, [코드][박] 원본은 거부하고 다시 가져올 페이로드를 돌려줌', async () => {
    const ok = await receivePayload(INLINE, 'paste', { personalImport: false, createWorker: () => null });
    expect(ok.ok).toBe(true);
    const r = await receiveFromPaste(BEAT_NO_URL.text, { personalImport: false, createWorker: () => null });
    expect(r).toMatchObject({ ok: false, code: 'personal-off', retry: { channel: 'paste', payload: { text: BEAT_NO_URL.text } } });
  });
  it('켜고 다시 가져오기(retry 페이로드) → 성공', async () => {
    const r = await receivePayload(CT_TEXT, 'link', { personalImport: false, createWorker: () => null });
    if (r.ok || !r.retry) throw new Error('retry가 있어야 함');
    const again = await receivePayload(r.retry.payload, r.retry.channel, { personalImport: true, createWorker: () => null });
    expect(again.ok && again.result.site).toBe('chordtool');
    expect(again.ok && again.channel).toBe('link');
  });
  it('다른 실패에는 retry 없음', async () => {
    const r = await receivePayload({ v: 1, url: '', title: '', text: '가나다 라마바' }, 'paste', { personalImport: false, createWorker: () => null });
    expect(r).toMatchObject({ ok: false, code: 'no-chords' });
    expect((r as { retry?: unknown }).retry).toBeUndefined();
  });
});
