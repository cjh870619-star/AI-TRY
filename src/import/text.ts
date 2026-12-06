/**
 * 범용 텍스트 도구: 코드 줄 판별, 화면 폭, 가사 위 코드 줄 합치기, 구간 이름, 안전한 줄 이스케이프.
 */
import { isChordToken } from '../music/chordname';

/** 코드툴식 `[코드][박]` 패턴 */
// 사이 공백은 4칸까지만(무제한 \s*는 긴 공백에서 되돌아가며 찾음)
export const BEAT_PAIR_RE = /\[([^\[\]\n]{1,16})\][ \t]{0,4}\[(\d{1,2})\]/g;

/** limit에 닿으면 더 세지 않고 멈춘다(큰 입력에서 상한 판정만 필요할 때) */
export function countBeatPairs(s: string, limit = Infinity): number {
  let n = 0;
  for (const m of s.matchAll(BEAT_PAIR_RE)) if (isChordToken(m[1]!) && ++n >= limit) break;
  return n;
}

/** `[X]`(X가 코드, `:박` 허용) 개수 */
export function countBracketChords(s: string, limit = Infinity): number {
  let n = 0;
  for (const m of s.matchAll(/\[([^\[\]\n]{1,24})\]/g)) {
    const inner = m[1]!.replace(/:\d{1,2}(?:\.\d{1,2})?$/, '');
    if (isChordToken(inner) && ++n >= limit) break;
  }
  return n;
}

/** 동아시아 넓은 글자 = 2칸(고정폭 글꼴 기준) */
export function charWidth(cp: number, wide = 2): number {
  if (
    (cp >= 0x1100 && cp <= 0x115f) ||
    (cp >= 0x2e80 && cp <= 0xa4cf) ||
    (cp >= 0xac00 && cp <= 0xd7a3) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe30 && cp <= 0xfe4f) ||
    (cp >= 0xff00 && cp <= 0xff60) ||
    (cp >= 0xffe0 && cp <= 0xffe6) ||
    (cp >= 0x20000 && cp <= 0x3fffd)
  )
    return wide;
  return 1;
}

const SEPARATOR = /^(\|{1,2}|\/|-|–|—|:|%|\(|\)|…|\.{2,}|\|:|:\|)$/;
const REPEAT = /^\(?[x×]\d{1,2}\)?$/i;
const NO_CHORD = /^(N\.?C\.?)$/i;

export interface ChordToken {
  col: number;
  name: string;
}

/** 코드만 있는 줄이면 코드 토큰(열 위치 포함), 아니면 null */
export function chordLineTokens(line: string, wide = 2): ChordToken[] | null {
  if (line.trim() === '') return null;
  const tokens: ChordToken[] = [];
  let col = 0;
  let i = 0;
  const chars = Array.from(line);
  let chordCount = 0;
  while (i < chars.length) {
    if (/\s/.test(chars[i]!)) {
      col += 1;
      i++;
      continue;
    }
    const startCol = col;
    let tok = '';
    while (i < chars.length && !/\s/.test(chars[i]!)) {
      tok += chars[i];
      col += charWidth(chars[i]!.codePointAt(0)!, wide);
      i++;
    }
    if (SEPARATOR.test(tok) || REPEAT.test(tok)) continue;
    const bare = tok.replace(/^\((.*)\)$/, '$1');
    if (NO_CHORD.test(bare)) {
      tokens.push({ col: startCol, name: 'N.C.' });
      continue;
    }
    if (!isChordToken(bare)) return null;
    tokens.push({ col: startCol, name: bare });
    chordCount++;
  }
  return chordCount > 0 ? tokens : null;
}

/** ChordPro 가사 글자 이스케이프 */
export function escapeLyric(s: string): string {
  return s.replace(/[\\[\]]/g, (c) => '\\' + c);
}

/** 줄머리 '{' '#'가 지시어·주석으로 해석되지 않게 */
export function guardLineStart(s: string): string {
  return s.replace(/^(\s*)([{#])/, '$1\\$2');
}

/** 원문 한 줄을 '가사 줄'로 안전하게(대괄호는 그대로 두어 인라인 코드로 읽히게) */
export function guardInlineLine(s: string): string {
  return guardLineStart(s.replace(/\\/g, '\\\\'));
}

/** 지시어 값으로 안전하게 */
export function directiveValue(s: string): string {
  return s.replace(/[\r\n{}]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** 가사 위 코드 줄 합치기: 코드 열 위치를 가사 글자 위치로 옮겨 인라인 ChordPro 줄을 만든다 */
export function mergeChordsIntoLyric(tokens: ChordToken[], lyric: string, wide = 2): string {
  const chars = Array.from(lyric);
  const starts: number[] = [];
  let col = 0;
  for (const ch of chars) {
    starts.push(col);
    col += charWidth(ch.codePointAt(0)!, wide);
  }
  const at = new Map<number, string[]>();
  const tail: string[] = [];
  // 코드 토큰은 열 순서이므로 가사 위치를 한 방향으로만 옮긴다(선형 — findIndex 반복은 2차 시간)
  const sorted = [...tokens].sort((a, b) => a.col - b.col);
  let k = 0;
  for (const t of sorted) {
    while (k < chars.length && starts[k]! + charWidth(chars[k]!.codePointAt(0)!, wide) <= t.col) k++;
    // 코드가 단어 사이 공백 위에 있으면 다음 단어 첫 글자로
    let j = k;
    while (j < chars.length && /\s/.test(chars[j]!)) j++;
    if (j >= chars.length) tail.push(t.name);
    else at.set(j, [...(at.get(j) ?? []), t.name]);
  }
  let out = '';
  chars.forEach((ch, idx) => {
    for (const name of at.get(idx) ?? []) out += `[${name}]`;
    out += escapeLyric(ch);
  });
  if (tail.length) out += (out === '' || /\s$/.test(lyric) ? '' : ' ') + tail.map((n) => `[${n}]`).join(' ');
  return guardLineStart(out);
}

/** 대괄호 없는 구간 이름 줄(1절, 후렴, Verse 2, Chorus: …) */
const SECTION_LABEL = /^(\d+\s*절|후렴\s*\d*|간주|전주|후주|브릿지|브리지|코러스|인트로|아웃트로|엔딩|(?:verse|chorus|bridge|intro|outro|interlude|pre-?chorus|ending|solo)(?:\s*\d+)?)\s*:?$/i;

/** 구간 이름이면 이름, 아니면 null. `[Verse 1]` 같은 대괄호 줄은 내용이 코드가 아닐 때만 */
export function sectionLabel(line: string): string | null {
  const t = line.trim();
  if (t.length > 44) return null; // 구간 이름은 짧다(긴 줄에 정규식을 돌리지 않음)
  const br = /^\[([^\[\]]{1,40})\]$/.exec(t);
  if (br) return !isChordToken(br[1]!) && !/^\d/.test(br[1]!) ? br[1]!.trim() : null;
  if (SECTION_LABEL.test(t)) return t.replace(/:$/, '').trim();
  return null;
}

/** 한 줄 최대 글자 수. 넘는 줄은 이 길이 안에서 공백 기준으로 나눈다 */
export const MAX_LINE_CHARS = 2000;

/** 긴 줄 나누기(선형). 나눈 줄이 있으면 warn에 한 번 알린다 */
export function capLines(lines: string[], warn?: (m: string) => void): string[] {
  const out: string[] = [];
  let split = 0;
  for (const line of lines) {
    if (line.length <= MAX_LINE_CHARS) {
      out.push(line);
      continue;
    }
    split++;
    let rest = line;
    while (rest.length > MAX_LINE_CHARS) {
      let cut = rest.lastIndexOf(' ', MAX_LINE_CHARS);
      if (cut < MAX_LINE_CHARS / 2) cut = MAX_LINE_CHARS;
      out.push(rest.slice(0, cut).trimEnd());
      rest = rest.slice(cut).trimStart();
    }
    if (rest) out.push(rest);
  }
  if (split && warn) warn(`${MAX_LINE_CHARS}자를 넘는 줄 ${split}개를 나눴습니다`);
  return out;
}

/**
 * `{이름}` / `{이름: 값}` / `{이름 값}` 줄인가(되돌아가기 없는 판별 — 보안 검토 중1).
 * 이전 정규식 /^\s*\{[A-Za-z_][\w-]*(?:\s*:[^\n]*|\s+[^\n]*)?\}\s*$/ 는 '{a' + 공백 N + 'x'에서 2차 시간.
 */
export function isDirectiveLine(line: string): boolean {
  const t = line.trim();
  if (t.length < 3 || t[0] !== '{' || t[t.length - 1] !== '}') return false;
  const c = t.charCodeAt(1);
  const isNameStart = (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
  if (!isNameStart) return false;
  let i = 2;
  for (; i < t.length - 1; i++) {
    const d = t.charCodeAt(i);
    const isName = (d >= 65 && d <= 90) || (d >= 97 && d <= 122) || (d >= 48 && d <= 57) || d === 95 || d === 45;
    if (!isName) break;
  }
  if (i === t.length - 1) return true; // {name}
  const next = t[i]!;
  return next === ':' || /\s/.test(next);
}

/** 이스케이프되지 않은 '[' 개수(limit을 넘으면 거기서 멈춤). 코드 표기 총수 상한을 해석 전에 싸게 확인 */
export function countUnescapedOpen(s: string, limit: number): number {
  let n = 0;
  for (let i = s.indexOf('['); i !== -1; i = s.indexOf('[', i + 1)) {
    if (i > 0 && s.charCodeAt(i - 1) === 92 /* \\ */) continue;
    if (++n > limit) break;
  }
  return n;
}
