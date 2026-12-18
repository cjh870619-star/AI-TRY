/**
 * 가져오기 수신 연결(P2-7): URL 해시(압축 #import= / 비압축 #importraw=), 클립보드, 결과 → Song.
 * 비압축 경로는 CompressionStream이 없는 iOS 16.4 미만 단축어용. 해석은 src/import가 한다.
 *
 * 재작업(보안 검토 중1·하6):
 *  - takeImportHash: 해시를 읽자마자 history.replaceState로 지운 뒤 해석(새로 고침해도 같은 해석이 반복되지 않음)
 *  - receiveFromHash / receiveFromClipboard: 해석은 Web Worker에서 제한 시간 2초(worker-client.runImport)
 *  - previewSource: 미리보기 출처 표시는 payload.url의 호스트(URL 해석 결과)와 받은 경로로만 계산
 */
import {
  decodeImportHash, fail, HASH_PREFIX, LIMITS, normalizePayload, parseClipboardText,
  type FailureCode, type ImportFailure, type ImportPayload, type ImportSuccess,
} from '../import/index.ts';
import { runImport, type RunImportOptions } from '../import/worker-client.ts';
import type { Song, TimeSig } from '../store/types.ts';
import { currentPlatform, sendSheetHowTo, type Platform } from './device.ts';

export const RAW_HASH_PREFIX = '#importraw=';
type Decoded = { ok: true; payload: ImportPayload } | ImportFailure;

/** 단축어가 보낼 악보 영역을 찾지 못했을 때 붙이는 해시(`#import-none=no-sheet|too-large`, 보안 r2 N2) */
export const NONE_HASH_PREFIX = '#import-none=';

export function isImportHash(hash: string): boolean {
  return typeof hash === 'string' && (hash.includes(HASH_PREFIX) || hash.includes(RAW_HASH_PREFIX) || hash.includes(NONE_HASH_PREFIX));
}

function b64url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** 비압축 해시 만들기(시험·단축어 참고용) */
export function encodeRawImportHash(p: ImportPayload): string {
  return RAW_HASH_PREFIX + b64url(new TextEncoder().encode(JSON.stringify(p)));
}

function decodeRaw(s: string): Decoded {
  if (s === '') return fail('empty');
  if (s.length > LIMITS.maxHashChars) return fail('too-large');
  if (!/^[A-Za-z0-9_-]+$/.test(s) || s.length % 4 === 1) return fail('bad-encoding', 'base64url 아님');
  let bin: string;
  try {
    bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  } catch {
    return fail('bad-encoding', 'base64url 아님');
  }
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  let json: string;
  try {
    json = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return fail('bad-encoding', 'UTF-8 아님');
  }
  let data: unknown;
  try { data = JSON.parse(json); } catch { return fail('bad-json'); }
  return normalizePayload(data);
}

/** location.hash 또는 그 해시가 든 주소 → 페이로드. 예외 없음 */
export async function decodeAnyImportHash(hash: string): Promise<Decoded> {
  try {
    if (typeof hash !== 'string') return fail('empty');
    const none = hash.indexOf(NONE_HASH_PREFIX);
    if (none >= 0) {
      const rest = hash.slice(none + NONE_HASH_PREFIX.length).trim();
      const tilde = rest.indexOf('~');
      const why = tilde >= 0 ? rest.slice(0, tilde) : rest;
      // 단축어 진단값(판·사이트·원본·화면 악보 박 수). 예전 단축어는 없음 → 새 단축어로 바꾸라는 신호
      const d = tilde >= 0 ? rest.slice(tilde + 1).replace(/[^a-z0-9.]/gi, '').slice(0, 60) : '';
      const tag = d ? ` [진단 ${d}]` : ' [진단 없음: 예전 단축어]';
      return why === 'too-large' ? fail('too-large', '단축어: 악보 부분이 너무 큼' + tag) : fail('no-sheet', '단축어가 악보 부분을 찾지 못함' + tag);
    }
    const raw = hash.indexOf(RAW_HASH_PREFIX);
    if (raw >= 0) return decodeRaw(hash.slice(raw + RAW_HASH_PREFIX.length).trim());
    return await decodeImportHash(hash);
  } catch (e) {
    return fail('parse-error', e instanceof Error ? e.message : undefined);
  }
}

/** 클립보드 글: 앱 주소#import=… (단축어가 복사) / JSON 페이로드 / 일반 악보 텍스트 */
export async function readClipboardImport(text: unknown): Promise<Decoded> {
  if (typeof text !== 'string') return fail('empty');
  const t = text.trim();
  if (!/\s/.test(t) && isImportHash(t)) return decodeAnyImportHash(t);
  return parseClipboardText(text);
}

/** 해시 지우기에 필요한 최소 모양(시험에서 가짜 주입) */
export interface LocationLike { hash: string; pathname: string; search: string }
export interface HistoryLike { replaceState(data: unknown, unused: string, url?: string): void }

/**
 * 가져오기 해시를 꺼내면서 **해석 전에** 주소에서 지운다. 가져오기 해시가 아니면 null(주소 그대로).
 * 해석이 오래 걸리거나 앱이 멈춰 새로 고쳐도 같은 링크를 다시 해석하지 않는다.
 */
export function takeImportHash(
  loc: LocationLike | undefined = globalThis.location,
  hist: HistoryLike | undefined = globalThis.history,
): string | null {
  if (!loc) return null;
  const hash = loc.hash;
  if (!isImportHash(hash)) return null;
  try {
    hist?.replaceState(null, '', loc.pathname + loc.search);
  } catch {
    /* 주소를 못 바꿔도 해석은 계속(한 번만 부르는 쪽 책임) */
  }
  return hash;
}

/** share = 갤럭시 공유 메뉴(무료판 D3, ./share-target.ts) */
export type ReceiveChannel = 'link' | 'clipboard' | 'paste' | 'share';
/**
 * 실패 중 'personal-off'(개인 가져오기 꺼짐)만 retry에 받은 페이로드를 담는다:
 * 설정에서 켠 뒤 같은 내용을 다시 보내지 않고 [다시 가져오기]로 이어 가기 위함(메모리에만, 저장하지 않음).
 */
export type ReceiveFailure = ImportFailure & { retry?: { payload: ImportPayload; channel: ReceiveChannel } };
export type Received = { ok: true; payload: ImportPayload; result: ImportSuccess; channel: ReceiveChannel } | ReceiveFailure;

/** 수신 옵션. personalImport = 설정의 개인 가져오기(앱은 늘 명시. 생략하면 허용 — 4차까지 동작, 시험용) */
export type ReceiveOptions = RunImportOptions & { personalImport?: boolean };

async function finishReceive(d: Decoded, channel: ReceiveChannel, o: ReceiveOptions): Promise<Received> {
  if (!d.ok) return d;
  const { personalImport, ...rest } = o;
  const result = await runImport(d.payload, personalImport === undefined ? rest : { ...rest, personal: personalImport });
  if (!result.ok) return result.code === 'personal-off' ? { ...result, retry: { payload: d.payload, channel } } : result;
  return { ok: true, payload: d.payload, result, channel };
}

/** 이미 검증된 페이로드를 다시 해석(개인 가져오기를 켠 뒤 [다시 가져오기]). 값 검증부터 다시 한다 */
export async function receivePayload(payload: unknown, channel: ReceiveChannel, o: ReceiveOptions = {}): Promise<Received> {
  return finishReceive(normalizePayload(payload), channel, o);
}

/** 주소의 가져오기 해시 → (해시 먼저 지움) → 해독 → 워커 해석. 가져오기 해시가 없으면 null */
export async function receiveFromHash(
  o: ReceiveOptions & { location?: LocationLike; history?: HistoryLike } = {},
): Promise<Received | null> {
  const hash = takeImportHash(o.location ?? globalThis.location, o.history ?? globalThis.history);
  if (hash === null) return null;
  return finishReceive(await decodeAnyImportHash(hash), 'link', o);
}

/** 클립보드 글 → 해독 → 워커 해석 */
export async function receiveFromClipboard(text: unknown, o: ReceiveOptions = {}): Promise<Received> {
  return finishReceive(await readClipboardImport(text), 'clipboard', o);
}

/** 붙여넣기 화면 글 → 워커 해석 */
export async function receiveFromPaste(text: string, o: ReceiveOptions = {}): Promise<Received> {
  return finishReceive(normalizePayload({ v: 1, url: '', title: '', text }), 'paste', o);
}

/**
 * 미리보기 출처 표시(보안 검토 하6). 페이로드의 제목·site 값은 쓰지 않고 url을 URL로 해석한 호스트만 쓴다.
 * 링크(#import=)는 누구나 만들 수 있으므로 받은 경로를 함께 보여 주도록 caution을 준다.
 */
export function previewSource(payload: Pick<ImportPayload, 'url'>, channel: ReceiveChannel): { host: string; label: string; caution: string | null } {
  let host = '';
  try {
    const u = new URL(payload.url);
    if ((u.protocol === 'http:' || u.protocol === 'https:') && !u.username && !u.password) host = u.hostname;
  } catch {
    host = '';
  }
  const label = host || (channel === 'paste' ? '직접 붙여넣음' : '주소 없음');
  const caution = channel === 'link'
    ? '링크로 받은 내용입니다. 내가 보낸 것이 아니면 저장하지 마세요.'
    : channel === 'share'
      ? '공유로 받은 내용입니다. 내가 공유한 것이 아니면 저장하지 마세요.'
      : null;
  return { host, label, caution };
}

/** 홈 화면 앱(사파리 탭과 저장소가 따로)에서만 배너를 띄운다. 클립보드는 사용자가 누를 때만 읽는다 */
export function shouldOfferClipboard(o: { standalone: boolean; hasClipboard: boolean; busy: boolean }): boolean {
  return o.standalone && o.hasClipboard && !o.busy;
}

export function isStandalone(w: Window | undefined = globalThis.window): boolean {
  if (!w) return false;
  const nav = w.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  try { return w.matchMedia?.('(display-mode: standalone)').matches ?? false; } catch { return false; }
}

const TIME_SIGS: TimeSig[] = ['4/4', '3/4', '6/8'];

export function newId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return 's' + Date.now().toString(36) + Math.random().toString(36).slice(2);
}

/** 미리보기에서 고친 제목·가수·키(입력칸 초기값 = 인식 결과)를 반영해 저장할 곡을 만든다 */
export function songFromImport(
  res: ImportSuccess,
  payload: ImportPayload,
  edits: { title: string; artist: string; key: string },
  o: { id?: string; now?: number } = {},
): Song {
  const now = o.now ?? Date.now();
  const title = edits.title.trim() || res.meta.title || payload.title || '제목 없는 곡';
  // 가수·키는 미리보기 입력칸 값이 최종값(지우면 없음). 제목은 비우면 받은 제목
  const artist = edits.artist.trim();
  const key = edits.key.trim();
  const time = /\{time:\s*([^}]+)\}/.exec(res.chordpro)?.[1]?.trim();
  const tempo = Number(/\{tempo:\s*(\d{2,3})\s*\}/.exec(res.chordpro)?.[1]);
  const timeSig: TimeSig = TIME_SIGS.includes(time as TimeSig) ? (time as TimeSig) : '4/4';
  const song: Song = {
    id: o.id ?? newId(),
    title: title.slice(0, 300),
    origin: { kind: 'import', site: res.site, url: payload.url, importedAt: now, license: 'private-use' },
    chordpro: res.chordpro,
    meta: { timeSig, bpm: tempo >= 40 && tempo <= 200 ? tempo : 90, strumPatternId: timeSig === '3/4' ? 'waltz34' : 'basic44' },
    view: { transpose: 0, easy: false },
    updatedAt: now,
  };
  if (artist) song.artist = artist.slice(0, 300);
  if (key) song.meta.key = key.slice(0, 8);
  return song;
}

const FAIL_TEXT: Partial<Record<FailureCode, { title: string; body: string }>> = {
  'personal-off': { title: '개인 가져오기가 꺼져 있습니다', body: '설정 → 개인 가져오기를 켜면 개인 연습용으로 가져올 수 있습니다. 코드 사이트 주소에서 보낸 글은 직접 선택한 글도 받지 않습니다.' },
  timeout: { title: '악보를 읽는 데 너무 오래 걸려 멈췄습니다', body: '받은 내용이 지나치게 크거나 이상합니다. 곡 페이지 하나만 연 상태에서 다시 보내 주세요.' },
  'bad-encoding': { title: '받은 내용이 잘렸습니다', body: '곡 페이지에서 다시 보내 주세요. 계속되면 단축어를 다시 만들어 주세요.' },
  'bad-json': { title: '받은 내용이 잘렸습니다', body: '곡 페이지에서 다시 보내 주세요.' },
  'too-large': { title: '받은 내용이 너무 큽니다', body: '곡 페이지 하나만 연 상태에서 다시 보내 주세요.' },
  empty: { title: '받은 내용이 비어 있습니다', body: '곡 페이지가 다 열린 뒤 다시 보내 주세요.' },
  'no-chords': { title: '코드를 찾지 못해 저장하지 않았습니다', body: '받은 글에 [C]나 가사 위 코드 줄이 없습니다. 곡 페이지 전체가 열린 상태에서 다시 보내 주세요.' },
  'no-sheet': { title: '악보 부분을 찾지 못했습니다', body: "사파리에서 코드와 가사가 있는 부분을 길게 눌러 선택한 뒤 다시 '우쿨렐레로 보내기'를 누르세요. 선택한 부분만 보냅니다." },
  'unsupported-version': { title: '단축어가 오래되었습니다', body: '단축어 설정 방법을 보고 다시 만들어 주세요.' },
};

/** 무료판 D2·D3: 갤럭시는 단축어 대신 공유 메뉴로 보내므로 단축어·사파리 안내를 공유 메뉴 안내로 바꾼다 */
const ANDROID_FAIL_TEXT: Partial<Record<FailureCode, { title: string; body: string }>> = {
  'bad-encoding': { title: '받은 내용이 잘렸습니다', body: '곡 페이지에서 다시 공유해 주세요.' },
  'no-sheet': { title: '악보 부분을 찾지 못했습니다', body: sendSheetHowTo({ os: 'android', browser: 'chrome' }) },
  'no-chords': { title: '코드를 찾지 못해 저장하지 않았습니다', body: "받은 글에 [C]나 가사 위 코드 줄이 없습니다. 페이지 주소만 공유하면 악보가 오지 않습니다. 코드와 가사 부분을 길게 눌러 선택한 뒤 '공유'를 누르세요." },
  'unsupported-version': { title: '받은 내용의 형식이 오래되었습니다', body: '곡 페이지에서 다시 공유해 주세요.' },
};

export function failureView(f: ImportFailure, platform: Platform = currentPlatform()): { title: string; body: string; detail: string } {
  const t = (platform.os === 'android' ? ANDROID_FAIL_TEXT[f.code] : undefined) ?? FAIL_TEXT[f.code] ?? { title: '가져오지 못했습니다', body: '받은 내용을 읽을 수 없습니다. 다시 보내 주세요.' };
  return { ...t, detail: f.message };
}
