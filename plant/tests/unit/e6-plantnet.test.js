// E6 Pl@ntNet 연동 — 모의 응답으로 2-6 오류표 동작 확인
import { describe, it, expect, vi } from 'vitest';
import { identify, sanitizeResponse, nextKst9am, PLANTNET_HOST } from '../../src/lib/plantnet.js';
import okFixture from '../../src/fixtures/plantnet-demo.json';

const img = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' });
const res = (status, body) => ({
  ok: status >= 200 && status < 300, status,
  json: async () => (typeof body === 'string' ? JSON.parse(body) : body),
});
const base = (over = {}) => ({ apiKey: 'TESTKEY', lang: 'en', online: true, timeoutMs: 200, now: () => new Date('2026-12-12T01:00:00Z'), ...over });

describe('E6 요청 형식', () => {
  it('엔드포인트·쿼리·FormData(이미지 수 = organs 수)', async () => {
    const fetch = vi.fn(async () => res(200, okFixture));
    const r = await identify({ images: [img(), img()], organs: ['flower', 'entire'] }, base({ fetch }));
    expect(r.ok).toBe(true);
    const [url, init] = fetch.mock.calls[0];
    const u = new URL(url);
    expect(u.origin).toBe(`https://${PLANTNET_HOST}`);
    expect(PLANTNET_HOST).toBe('my-api.plantnet.org');
    expect(u.pathname).toBe('/v2/identify/all');
    expect(u.searchParams.get('api-key')).toBe('TESTKEY');
    expect(u.searchParams.get('lang')).toBe('en');
    expect(u.searchParams.get('nb-results')).toBe('5');
    expect(u.searchParams.get('detailed')).toBe('true');
    expect(init.method).toBe('POST');
    expect(init.body.getAll('images').length).toBe(2);
    expect(init.body.getAll('organs')).toEqual(['flower', 'auto']); // 'entire'는 허용값 아님 → auto
  });
  it('사진 6장 이상이면 앞 5장만 보냄', async () => {
    const fetch = vi.fn(async () => res(200, okFixture));
    await identify({ images: Array.from({ length: 7 }, img), organs: [] }, base({ fetch }));
    expect(fetch.mock.calls[0][1].body.getAll('images').length).toBe(5);
    expect(fetch.mock.calls[0][1].body.getAll('organs').length).toBe(5);
  });
});

describe('E6 응답·오류 처리(2-6)', () => {
  it('200: 결과 정리 + 남은 횟수', async () => {
    const r = await identify({ images: [img()], organs: [] }, base({ fetch: async () => res(200, { ...okFixture, remainingIdentificationRequests: 42 }) }));
    expect(r.ok).toBe(true);
    expect(r.results[0]).toMatchObject({ sci: 'Epipremnum aureum', genus: 'Epipremnum' });
    expect(typeof r.results[0].score).toBe('number');
    expect(r.remaining).toBe(42);
    expect(r.remainingLow).toBe(true);
  });
  it('404 → notfound', async () => {
    const r = await identify({ images: [img()] }, base({ fetch: async () => res(404, { message: 'Species not found' }) }));
    expect(r).toMatchObject({ ok: false, kind: 'notfound' });
  });
  it('429 → limit, 다음 한국시각 09:00까지 막기', async () => {
    const r = await identify({ images: [img()] }, base({ fetch: async () => res(429, {}) }));
    expect(r).toMatchObject({ ok: false, kind: 'limit', blockedUntil: '2026-12-13T00:00:00.000Z' });
  });
  it.each([401, 403])('%i → unavailable', async (s) => {
    const r = await identify({ images: [img()] }, base({ fetch: async () => res(s, {}) }));
    expect(r).toMatchObject({ ok: false, kind: 'unavailable' });
  });
  it.each([500, 502, 418])('%i → server', async (s) => {
    const r = await identify({ images: [img()] }, base({ fetch: async () => res(s, {}) }));
    expect(r).toMatchObject({ ok: false, kind: 'server' });
  });
  it('20초(여기선 200ms) 시간 초과 → timeout, 요청 취소', async () => {
    let aborted = false;
    const fetch = (url, init) => new Promise((_, rej) => init.signal.addEventListener('abort', () => { aborted = true; rej(new DOMException('aborted', 'AbortError')); }));
    const r = await identify({ images: [img()] }, base({ fetch, timeoutMs: 50 }));
    expect(r).toMatchObject({ ok: false, kind: 'timeout' });
    expect(aborted).toBe(true);
  });
  it('오프라인(navigator.onLine=false) → 전송 안 함', async () => {
    const fetch = vi.fn();
    const r = await identify({ images: [img()] }, base({ fetch, online: false }));
    expect(r).toMatchObject({ ok: false, kind: 'offline' });
    expect(fetch).not.toHaveBeenCalled();
  });
  it('네트워크 오류(fetch TypeError) → offline', async () => {
    const r = await identify({ images: [img()] }, base({ fetch: async () => { throw new TypeError('Failed to fetch'); } }));
    expect(r).toMatchObject({ ok: false, kind: 'offline' });
  });
  it('키가 비어 있으면 notConfigured, 전송 안 함', async () => {
    const fetch = vi.fn();
    const r = await identify({ images: [img()] }, base({ fetch, apiKey: '' }));
    expect(r).toMatchObject({ ok: false, kind: 'notConfigured' });
    expect(fetch).not.toHaveBeenCalled();
  });
  it('하루 한도로 막힌 동안은 전송 안 함', async () => {
    const fetch = vi.fn();
    const r = await identify({ images: [img()] }, base({ fetch, blockedUntil: '2026-12-13T00:00:00.000Z' }));
    expect(r).toMatchObject({ ok: false, kind: 'limit' });
    expect(fetch).not.toHaveBeenCalled();
  });
  it('사진 0장 → invalid', async () => {
    const r = await identify({ images: [] }, base({ fetch: vi.fn() }));
    expect(r).toMatchObject({ ok: false, kind: 'invalid' });
  });
  it('200인데 JSON 형식이 깨짐 → server', async () => {
    const r = await identify({ images: [img()] }, base({ fetch: async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('x'); } }) }));
    expect(r).toMatchObject({ ok: false, kind: 'server' });
  });
});

describe('E6 응답 검증(외부 입력)', () => {
  it('형식이 맞지 않는 항목은 버리고, 점수가 0~1 밖이면 버리고, 문자열 길이 제한', () => {
    const r = sanitizeResponse({
      results: [
        { score: 0.97, species: { scientificNameWithoutAuthor: 'Epipremnum aureum', genus: { scientificNameWithoutAuthor: 'Epipremnum' }, family: { scientificNameWithoutAuthor: 'Araceae' }, commonNames: ['Pothos', 3, '<b>x</b>'] } },
        { score: 'high', species: { scientificNameWithoutAuthor: 'X y' } },
        { score: 0.2, species: { scientificNameWithoutAuthor: 'A'.repeat(500) } },
        { score: 0.1 },
        null,
      ],
      remainingIdentificationRequests: '12',
    });
    expect(r.results.length).toBe(1);
    expect(r.results[0]).toEqual({ sci: 'Epipremnum aureum', genus: 'Epipremnum', family: 'Araceae', score: 0.97, commonNames: ['Pothos', '<b>x</b>'] });
    expect(r.remaining).toBe(null);
  });
  it('results가 배열이 아니면 null', () => {
    expect(sanitizeResponse({ results: 'x' })).toBe(null);
    expect(sanitizeResponse(null)).toBe(null);
  });
});

describe('E6 시연 모드(모의 응답)', () => {
  it('fetch 없이 fixture로 답함', async () => {
    const fetch = vi.fn();
    const r = await identify({ images: [img()] }, base({ fetch, apiKey: '', mock: 'demo', mockDelayMs: 0 }));
    expect(r.ok).toBe(true);
    expect(r.results.length).toBeGreaterThanOrEqual(3);
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each(['notfound', 'limit', 'unavailable', 'server', 'timeout'])('시연 오류 %s', async (k) => {
    const r = await identify({ images: [img()] }, base({ apiKey: '', mock: k, mockDelayMs: 0 }));
    expect(r).toMatchObject({ ok: false, kind: k });
  });
});

describe('E6 한국시각 09:00', () => {
  it.each([
    ['2026-12-11T23:59:00Z', '2026-12-12T00:00:00.000Z'], // KST 08:59 → 오늘 09:00
    ['2026-12-12T00:00:00Z', '2026-12-13T00:00:00.000Z'], // KST 09:00 → 내일 09:00
    ['2026-12-12T14:00:00Z', '2026-12-13T00:00:00.000Z'], // KST 23:00 → 내일 09:00
  ])('%s → %s', (now, exp) => expect(nextKst9am(new Date(now)).toISOString()).toBe(exp));
});
