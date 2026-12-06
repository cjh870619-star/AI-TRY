/**
 * 수신 어댑터 ① URL 해시: `https://<앱>/#import=<base64url(deflate-raw(JSON))>`
 * 브라우저 내장 CompressionStream/DecompressionStream('deflate-raw')만 사용(사파리 16.4+, Node 18+).
 * 크기 제한: 해시 LIMITS.maxHashChars, 풀린 크기 LIMITS.maxDecodedBytes(넘으면 즉시 중단).
 */
import { normalizePayload } from './payload';
import { fail, LIMITS, type ImportFailure, type ImportPayload } from './types';

export const HASH_PREFIX = '#import=';

function bytesToBase64url(bytes: Uint8Array): string {
  let bin = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) bin += String.fromCharCode(...bytes.subarray(i, i + CH));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64urlToBytes(s: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(s) || s.length % 4 === 1) return null;
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  let bin: string;
  try {
    bin = atob(b64);
  } catch {
    return null;
  }
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipeThrough(stream: CompressionStream | DecompressionStream, input: Uint8Array<ArrayBuffer>, limit: number): Promise<Uint8Array | 'too-large' | 'bad'> {
  const writer = stream.writable.getWriter();
  writer.write(input).catch(() => undefined);
  writer.close().catch(() => undefined);
  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        reader.cancel().catch(() => undefined);
        return 'too-large';
      }
      chunks.push(value);
    }
  } catch {
    return 'bad';
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.byteLength;
  }
  return out;
}

/** 페이로드 → `#import=...` (단축어 쪽 JS도 같은 방식으로 만들면 된다) */
export async function encodeImportHash(payload: ImportPayload): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(payload));
  const out = await pipeThrough(new CompressionStream('deflate-raw'), json, Number.MAX_SAFE_INTEGER);
  if (!(out instanceof Uint8Array)) throw new Error('압축 실패');
  return HASH_PREFIX + bytesToBase64url(out);
}

/** `location.hash`(또는 그 값만) → 검증된 페이로드. 예외를 던지지 않는다 */
export async function decodeImportHash(hash: unknown): Promise<{ ok: true; payload: ImportPayload } | ImportFailure> {
  try {
    if (typeof hash !== 'string') return fail('empty');
    let s = hash.trim();
    const at = s.indexOf(HASH_PREFIX);
    if (at >= 0) s = s.slice(at + HASH_PREFIX.length);
    else if (s.startsWith('#')) s = s.slice(1);
    if (s === '') return fail('empty');
    if (s.length > LIMITS.maxHashChars) return fail('too-large');
    const bytes = base64urlToBytes(s);
    if (!bytes) return fail('bad-encoding', 'base64url 아님');
    let ds: DecompressionStream;
    try {
      ds = new DecompressionStream('deflate-raw');
    } catch {
      return fail('bad-encoding', '압축 해제 미지원');
    }
    const raw = await pipeThrough(ds, bytes, LIMITS.maxDecodedBytes);
    if (raw === 'too-large') return fail('too-large', '압축 해제 크기 초과');
    if (raw === 'bad') return fail('bad-encoding', 'deflate 손상');
    let json: string;
    try {
      json = new TextDecoder('utf-8', { fatal: true }).decode(raw);
    } catch {
      return fail('bad-encoding', 'UTF-8 아님');
    }
    let data: unknown;
    try {
      data = JSON.parse(json);
    } catch {
      return fail('bad-json');
    }
    return normalizePayload(data);
  } catch (e) {
    return fail('parse-error', e instanceof Error ? e.message : undefined);
  }
}
