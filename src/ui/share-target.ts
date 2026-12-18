/**
 * 무료판 D3: 갤럭시 공유 메뉴 → 앱 가져오기. manifest share_target(GET, src/pwa-manifest.ts)으로
 * `시작주소?share_title=…&share_text=…&share_url=…` 가 열리면 읽자마자 주소창에서 지우고,
 * 기존 가져오기 해석(receivePayload, 워커 2초 제한·개인 가져오기 규칙)을 그대로 쓴다.
 * 받은 곡은 다른 가져오기와 같이 이 기기에만 저장되고(private-use) 링크 만들기 대상이 아니다.
 */
import { fail, type ImportFailure, type ImportPayload } from '../import/index.ts';
import { SHARE_PARAMS } from '../pwa-manifest.ts';
import { receivePayload, type HistoryLike, type Received, type ReceiveOptions } from './import-receive.ts';

export interface SharedData { title: string; text: string; url: string }

export function isShareQuery(search: string): boolean {
  if (typeof search !== 'string' || search.length < 2) return false;
  const q = new URLSearchParams(search);
  return q.has(SHARE_PARAMS.text) || q.has(SHARE_PARAMS.url) || q.has(SHARE_PARAMS.title);
}

/** 공유 쿼리를 꺼내면서 해석 전에 주소에서 지운다(해시는 남김). 공유가 아니면 null */
export function takeShareQuery(
  loc: { search: string; pathname: string; hash: string } | undefined = globalThis.location,
  hist: HistoryLike | undefined = globalThis.history,
): SharedData | null {
  if (!loc || !isShareQuery(loc.search)) return null;
  const q = new URLSearchParams(loc.search);
  try { hist?.replaceState(null, '', loc.pathname + loc.hash); } catch { /* 주소를 못 바꿔도 해석은 계속 */ }
  return { title: q.get(SHARE_PARAMS.title) ?? '', text: q.get(SHARE_PARAMS.text) ?? '', url: q.get(SHARE_PARAMS.url) ?? '' };
}

const URL_RE = /https?:\/\/\S+/;

/**
 * 공유 값 → 가져오기 페이로드. 크롬의 '글 선택 → 공유'는 글 끝(또는 앞)에 페이지 주소를 붙이고 글을 따옴표로 감싸므로
 * url이 비어 있으면 그 주소를 떼어 url로 쓴다. 악보 글 없이 주소만 오면 no-sheet.
 */
export function shareToPayload(d: SharedData): { ok: true; payload: ImportPayload } | ImportFailure {
  let text = (d.text ?? '').replace(/\r\n?/g, '\n');
  let url = (d.url ?? '').trim();
  const title = (d.title ?? '').trim();
  const lines = text.split('\n');
  // 맨 끝이나 맨 앞 줄이 주소 하나뿐이면 떼어 낸다
  const isUrlLine = (l: string | undefined) => !!l && new RegExp(`^\\s*${URL_RE.source}\\s*$`).test(l);
  while (lines.length && lines[lines.length - 1]!.trim() === '') lines.pop();
  if (isUrlLine(lines[lines.length - 1])) { const u = lines.pop()!.trim(); if (!url) url = u; }
  if (isUrlLine(lines[0])) { const u = lines.shift()!.trim(); if (!url) url = u; }
  text = lines.join('\n').trim();
  // 크롬이 붙이는 따옴표(“…” 또는 "…") 벗기기
  const q = /^["“]([\s\S]*)["”]$/.exec(text);
  if (q) text = q[1]!.trim();
  if (!text) return url || title ? fail('no-sheet', '주소만 공유됨') : fail('empty');
  return { ok: true, payload: { v: 1, url, title, text } };
}

/** 공유 값 → 해석. 페이로드 검증(normalizePayload)부터 기존 경로를 그대로 탄다 */
export async function receiveFromShare(d: SharedData, o: ReceiveOptions = {}): Promise<Received> {
  const p = shareToPayload(d);
  if (!p.ok) return p;
  return receivePayload(p.payload, 'share', o);
}
