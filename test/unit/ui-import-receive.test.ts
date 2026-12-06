// 가져오기 수신(URL 해시 압축/비압축, 클립보드, 배너 조건, 곡 만들기) 시험. 가짜 가사만 사용.
import { describe, it, expect } from 'vitest';
import { encodeImportHash, importPayload } from '../../src/import/index.ts';
import {
  decodeAnyImportHash, encodeRawImportHash, isImportHash, readClipboardImport, shouldOfferClipboard,
  songFromImport, failureView, RAW_HASH_PREFIX,
} from '../../src/ui/import-receive.ts';

const PAYLOAD = { v: 1 as const, url: 'https://unknown.example.invalid/x', title: '가짜 노래', text: '{title: 가짜 노래}\n{artist: 예시 가수}\n{key: G}\n[G]가나다 [D7]라마바\n[C]사아자 [G]차카\n' };

describe('URL hash', () => {
  it('compressed (#import=) and uncompressed (#importraw=) both decode', async () => {
    const h1 = await encodeImportHash(PAYLOAD);
    const h2 = encodeRawImportHash(PAYLOAD);
    expect(h2.startsWith(RAW_HASH_PREFIX)).toBe(true);
    for (const h of [h1, h2]) {
      expect(isImportHash(h)).toBe(true);
      const r = await decodeAnyImportHash(h);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.payload).toEqual(PAYLOAD);
    }
    expect(isImportHash('#other')).toBe(false);
    expect(isImportHash('')).toBe(false);
  });

  it('broken hashes fail with a reason, never throw', async () => {
    for (const h of ['#import=', '#import=%%%', '#import=AAAA', '#importraw=@@', '#importraw=' + btoa('not json').replace(/=+$/, ''), '#importraw=' + 'A'.repeat(2_000_000)]) {
      const r = await decodeAnyImportHash(h);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.message.length).toBeGreaterThan(0);
    }
  });
});

describe('clipboard', () => {
  it('accepts a copied app URL with hash, JSON payload, or plain sheet text', async () => {
    const url = 'https://app.example.invalid/uke/' + (await encodeImportHash(PAYLOAD));
    for (const t of [url, '  ' + url + '\n', JSON.stringify(PAYLOAD), 'https://app.example.invalid/' + encodeRawImportHash(PAYLOAD)]) {
      const r = await readClipboardImport(t);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.payload.title).toBe('가짜 노래');
    }
    const plain = await readClipboardImport('[C]가나 [G7]다라');
    expect(plain.ok && plain.payload.text).toBe('[C]가나 [G7]다라');
    expect((await readClipboardImport('')).ok).toBe(false);
  });

  it('banner only in home-screen app, when clipboard API exists and not dismissed', () => {
    expect(shouldOfferClipboard({ standalone: true, hasClipboard: true, busy: false })).toBe(true);
    expect(shouldOfferClipboard({ standalone: false, hasClipboard: true, busy: false })).toBe(false);
    expect(shouldOfferClipboard({ standalone: true, hasClipboard: false, busy: false })).toBe(false);
    expect(shouldOfferClipboard({ standalone: true, hasClipboard: true, busy: true })).toBe(false);
  });
});

describe('song from import result', () => {
  it('builds a Song with edits, origin and meta', () => {
    const res = importPayload(PAYLOAD);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const s = songFromImport(res, PAYLOAD, { title: ' 고친 제목 ', artist: '', key: 'A' }, { id: 'id1', now: 123 });
    expect(s).toMatchObject({
      id: 'id1', title: '고친 제목', origin: { kind: 'import', site: 'generic', url: PAYLOAD.url, importedAt: 123, license: 'private-use' },
      meta: { key: 'A', timeSig: '4/4', bpm: 90 }, view: { transpose: 0, easy: false }, updatedAt: 123,
    });
    expect(s.artist).toBeUndefined();
    expect(s.chordpro).toContain('[D7]');
    const s2 = songFromImport(res, PAYLOAD, { title: '', artist: '예시', key: '' }, { id: 'id2', now: 1 });
    expect(s2.title).toBe('가짜 노래');
    expect(s2.artist).toBe('예시');
    expect(s2.meta.key).toBeUndefined();
  });

  it('failure texts follow the design', () => {
    expect(failureView({ ok: false, code: 'bad-encoding', message: 'x' }).title).toContain('잘렸습니다');
    expect(failureView({ ok: false, code: 'no-chords', message: 'x' }).title).toBe('코드를 찾지 못해 저장하지 않았습니다');
    expect(failureView({ ok: false, code: 'too-large', message: 'x' }).detail).toBe('x');
  });
});

import { checkUrl, normalizePayload } from '../../src/import/index.ts';
describe('checkUrl: 쿼리·조각 저장 안 함(보안 검토 중3 ③)', () => {
  it('origin + pathname only', () => {
    expect(checkUrl('https://www.chordtool.com/song/1?token=SECRET&x=1#frag')).toBe('https://www.chordtool.com/song/1');
    expect(checkUrl('https://chordtool.com')).toBe('https://chordtool.com/');
    expect(checkUrl('')).toBe('');
    const r = normalizePayload({ v: 1, url: 'https://a.example/p?session=abc', title: 't', text: '[C]가' });
    expect(r.ok && r.payload.url).toBe('https://a.example/p');
  });
});

import { NONE_HASH_PREFIX } from '../../src/ui/import-receive.ts';
describe("단축어가 악보 영역을 못 찾았을 때('#import-none=', 보안 r2 N2)", () => {
  it('해시·클립보드 모두 no-sheet 실패 + 선택 안내', async () => {
    expect(NONE_HASH_PREFIX).toBe('#import-none=');
    expect(isImportHash('#import-none=no-sheet')).toBe(true);
    for (const r of [await decodeAnyImportHash('#import-none=no-sheet'), await readClipboardImport('https://app.example.invalid/#import-none=no-sheet')]) {
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.code).toBe('no-sheet');
        expect(failureView(r).body).toContain('선택');
      }
    }
    const big = await decodeAnyImportHash('#import-none=too-large');
    expect(!big.ok && big.code).toBe('too-large');
  });
});
