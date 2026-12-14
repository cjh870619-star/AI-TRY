// E6 Pl@ntNet 판별 API 클라이언트 (11_plan 2-1·2-6). 외부 전송은 이 파일의 fetch 1곳뿐.
import demo from '../fixtures/plantnet-demo.json';
import low from '../fixtures/plantnet-low.json';

export const PLANTNET_HOST = 'my-api.plantnet.org';
export const ORGANS = ['auto', 'flower', 'leaf', 'fruit'];
const ALLOWED_ORGANS = new Set(['auto', 'flower', 'leaf', 'fruit', 'bark']);
export const MAX_PHOTOS = 5;
export const TIMEOUT_MS = 20000; // [가정]
export const REMAINING_LOW = 50;

/** 다음 한국시각 09:00(= UTC 자정) */
export function nextKst9am(now = new Date()) {
  const t = now.getTime();
  const d = new Date(t);
  const midnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  return new Date(midnight + 86400000);
}

const str = (v, max = 120) => (typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : null);

/** 외부 응답 검증: 형식이 맞는 항목만 남김. 형식이 틀리면 null */
export function sanitizeResponse(body) {
  if (!body || typeof body !== 'object' || !Array.isArray(body.results)) return null;
  const results = [];
  for (const r of body.results.slice(0, 20)) {
    // 점수는 0~1만 받음(범위 밖·무한대는 버림 — 잘라서 '가능성 높음 100%'로 보이지 않게)
    if (!r || typeof r !== 'object' || typeof r.score !== 'number' || !(r.score >= 0 && r.score <= 1)) continue;
    const sp = r.species;
    const sci = str(sp?.scientificNameWithoutAuthor);
    if (!sci) continue;
    results.push({
      sci,
      genus: str(sp.genus?.scientificNameWithoutAuthor) || sci.split(' ')[0],
      family: str(sp.family?.scientificNameWithoutAuthor) || '',
      score: r.score,
      commonNames: Array.isArray(sp.commonNames) ? sp.commonNames.map((c) => str(c, 80)).filter(Boolean).slice(0, 3) : [],
    });
  }
  const rem = body.remainingIdentificationRequests;
  return {
    results,
    remaining: Number.isInteger(rem) && rem >= 0 ? rem : null,
    version: str(body.version, 40) || '',
  };
}

function ok(clean) {
  return { ok: true, results: clean.results, remaining: clean.remaining, remainingLow: clean.remaining !== null && clean.remaining < REMAINING_LOW, version: clean.version };
}
const fail = (kind, extra = {}) => ({ ok: false, kind, ...extra });

const MOCKS = { demo, low };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param {{images: Blob[], organs?: string[]}} q
 * @param {{apiKey, lang, online, fetch, timeoutMs, now, blockedUntil, mock, mockDelayMs}} o
 * @returns 성공 {ok:true, results, remaining, remainingLow} / 실패 {ok:false, kind}
 *   kind: notConfigured | invalid | offline | limit | timeout | notfound | unavailable | server
 */
export async function identify(q, o = {}) {
  const now = (o.now || (() => new Date()))();
  const images = (q.images || []).slice(0, MAX_PHOTOS);
  if (!images.length) return fail('invalid');
  if (o.online === false) return fail('offline');
  if (o.blockedUntil && new Date(o.blockedUntil) > now) return fail('limit', { blockedUntil: o.blockedUntil });

  if (o.mock) {
    await sleep(o.mockDelayMs ?? 900);
    if (MOCKS[o.mock]) return ok(sanitizeResponse(MOCKS[o.mock]));
    if (o.mock === 'limit') return fail('limit', { blockedUntil: nextKst9am(now).toISOString() });
    if (['notfound', 'unavailable', 'server', 'timeout'].includes(o.mock)) return fail(o.mock);
    return ok(sanitizeResponse(demo));
  }
  if (!o.apiKey) return fail('notConfigured');

  const organs = images.map((_, i) => {
    const g = (q.organs || [])[i];
    return ALLOWED_ORGANS.has(g) ? g : 'auto';
  });
  const fd = new FormData();
  images.forEach((b, i) => fd.append('images', b, `photo${i + 1}.jpg`));
  organs.forEach((g) => fd.append('organs', g));
  const u = new URL(`https://${PLANTNET_HOST}/v2/identify/all`);
  u.searchParams.set('api-key', o.apiKey);
  u.searchParams.set('lang', o.lang || 'en');
  u.searchParams.set('nb-results', '5');
  u.searchParams.set('detailed', 'true');
  u.searchParams.set('include-related-images', 'false');
  u.searchParams.set('no-reject', 'false');

  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, o.timeoutMs ?? TIMEOUT_MS);
  let res;
  try {
    res = await (o.fetch || globalThis.fetch)(u.toString(), { method: 'POST', body: fd, signal: ctrl.signal, credentials: 'omit' });
  } catch (e) {
    clearTimeout(timer);
    if (timedOut) return fail('timeout');
    return fail('offline');
  }
  clearTimeout(timer);
  if (res.status === 404) return fail('notfound');
  if (res.status === 429) return fail('limit', { blockedUntil: nextKst9am(now).toISOString() });
  if (res.status === 401 || res.status === 403) {
    console.warn('[plant-note] Pl@ntNet 키 또는 허용 도메인 문제', res.status);
    return fail('unavailable');
  }
  if (!res.ok) return fail('server', { status: res.status });
  let body;
  try { body = await res.json(); } catch { return fail('server'); }
  // referrerPolicy는 지정하지 않음(브라우저 기본값: 다른 출처에는 주소의 출처 부분만 보냄). Pl@ntNet 허용 도메인 검사 대비(QA 중5)
  const clean = sanitizeResponse(body);
  if (!clean) return fail('server');
  if (!clean.results.length) return fail('notfound');
  return ok(clean);
}
