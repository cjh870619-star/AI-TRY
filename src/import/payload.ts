import { fail, LIMITS, type ImportFailure, type ImportPayload } from './types';

// 제어 문자·폭 없는 문자·양방향 덮어쓰기 문자(제목용: 줄바꿈·탭도 공백으로)
const TITLE_STRIP = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F​-‏‪-‮⁦-⁩﻿]/g;
const CONTENT_STRIP = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F‪-‮⁦-⁩﻿]/g;

export function cleanTitle(s: string): string {
  return s.replace(/[\t\r\n]+/g, ' ').replace(TITLE_STRIP, '').trim();
}

export function cleanContent(s: string): string {
  return s.replace(CONTENT_STRIP, '');
}

function isPlainObject(x: unknown): x is Record<string, unknown> {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return false;
  const proto = Object.getPrototypeOf(x);
  return proto === Object.prototype || proto === null;
}

/** http/https 주소만 허용. '' 허용 */
export function checkUrl(url: string): string | ImportFailure {
  const u = url.trim();
  if (u === '') return '';
  if (u.length > LIMITS.maxUrlChars) return fail('bad-url', '주소가 너무 김');
  let parsed: URL;
  try {
    parsed = new URL(u);
  } catch {
    return fail('bad-url');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return fail('bad-url');
  // 사용자정보(user:pass@)가 든 주소는 받지 않는다(출처 표시 속이기·비밀번호 저장 방지, 보안 검토 하6)
  if (parsed.username !== '' || parsed.password !== '') return fail('bad-url', '사용자정보 포함 주소');
  // 쿼리(?…)·조각(#…)은 저장하지 않는다: 세션 토큰 등이 곡 원본 주소로 남지 않게(보안 검토 중3 ③, 개발팀 C)
  return parsed.origin + parsed.pathname;
}

/**
 * 외부에서 온 값을 검증해 ImportPayload로 만든다. 알려진 필드만 새 객체에 복사한다(프로토타입 오염 방지).
 */
export function normalizePayload(x: unknown): { ok: true; payload: ImportPayload } | ImportFailure {
  if (!isPlainObject(x)) return fail('bad-payload', '객체가 아님');
  if (x.v !== 1) return fail('unsupported-version');
  const url = x.url ?? '';
  const title = x.title ?? '';
  if (typeof url !== 'string' || typeof title !== 'string') return fail('bad-payload', 'url/title은 문자열');
  const html = x.html;
  const text = x.text;
  if ((html !== undefined && typeof html !== 'string') || (text !== undefined && typeof text !== 'string'))
    return fail('bad-payload', 'html/text는 문자열');
  if (title.length > LIMITS.maxTitleChars) return fail('bad-payload', '제목이 너무 김');
  const checked = checkUrl(url);
  if (typeof checked !== 'string') return checked;
  const hasHtml = typeof html === 'string' && html.trim() !== '';
  const hasText = typeof text === 'string' && text.trim() !== '';
  if (!hasHtml && !hasText) return fail('empty');
  if ((hasHtml && html.length > LIMITS.maxContentChars) || (hasText && text.length > LIMITS.maxContentChars))
    return fail('too-large');
  const payload: ImportPayload = { v: 1, url: checked, title: cleanTitle(title) };
  if (hasHtml) payload.html = cleanContent(html);
  if (hasText) payload.text = cleanContent(text);
  return { ok: true, payload };
}
