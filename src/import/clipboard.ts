/**
 * 수신 어댑터 ② 클립보드: 홈 화면 웹앱에서 '클립보드에서 가져오기' 버튼(사용자 제스처) 안에서
 * navigator.clipboard.readText()로 읽은 문자열을 넘긴다.
 * - 단축어가 복사한 JSON `{v:1,url,title,html}` → 검증
 * - 그 밖의 텍스트(사용자가 직접 복사한 악보) → `{v:1,url:'',title:'',text}`
 */
import { normalizePayload } from './payload';
import { fail, LIMITS, type ImportFailure, type ImportPayload } from './types';

export function parseClipboardText(input: unknown): { ok: true; payload: ImportPayload } | ImportFailure {
  try {
    if (typeof input !== 'string' || input.trim() === '') return fail('empty');
    // JSON 이스케이프 여유분 포함 상한
    if (input.length > LIMITS.maxContentChars + 10_000) return fail('too-large');
    const t = input.trim();
    if (t.startsWith('{') && t.endsWith('}')) {
      let data: unknown;
      try {
        data = JSON.parse(t);
      } catch {
        data = undefined; // ChordPro 지시어로 시작하는 텍스트일 수 있음
      }
      if (data !== undefined) return normalizePayload(data);
    }
    return normalizePayload({ v: 1, url: '', title: '', text: input });
  } catch (e) {
    return fail('parse-error', e instanceof Error ? e.message : undefined);
  }
}
