/**
 * HTML 읽기 — DOMParser 없이 자체 선형 토크나이저로 가벼운 나무(HNode)를 만든다(2차 보안 검토 N1, 검토 수정안 ②).
 *  - 1차 재작업에서는 메인 스레드 DOMParser로 나무를 만들었으나, HTML 표준의 '서식 요소 재구성'·adoption agency 때문에
 *    짧은 링크로도 DOMParser가 수십 초 멈출 수 있었다(검토 실측 1,314자 11.9초). DOMParser를 쓰지 않으면 그 알고리즘이 없다.
 *  - 이제 HTML 해석 전체가 Web Worker 안(시간 제한 2초)에서 돈다. 메인 스레드는 HTML을 해석하지 않는다.
 *  - 토크나이저는 정규식 없이 한 번 훑는다: 속성·주석·doctype은 버리고, script/style 등은 내용째 버린다.
 *    나무 만들기는 스택 하나(잘못 중첩된 닫는 태그는 위쪽 64칸 안에서만 찾고 없으면 무시), 깊이·요소 수 상한.
 *  - 문자 참조는 숫자 참조와 자주 쓰는 이름 참조만 푼다(그 밖의 이름 참조는 글자 그대로).
 * 결과를 화면에 다시 넣지 않는다(innerHTML 재삽입 금지). 스크립트 실행·리소스 로드는 원리상 없다(DOM을 만들지 않음).
 */
import { fail, LIMITS, type ImportFailure } from './types';

/** 텍스트는 string, 요소는 {tag(대문자), kids} */
export type HNode = string | HElement;
export interface HElement {
  tag: string;
  kids: HNode[];
}
export interface HtmlTree {
  root: HElement;
  elements: number;
}

/** 나무에 넣지 않고 내용째 버리는 컨테이너 요소(대문자) */
const DROP = new Set(['TEMPLATE', 'OBJECT', 'SVG', 'MATH', 'CANVAS', 'VIDEO', 'AUDIO', 'BUTTON', 'SELECT', 'FRAMESET', 'MAP']);
/** 태그만 무시(내용은 부모에 그대로) */
const TRANSPARENT = new Set(['HTML', 'BODY', 'HEAD']);
/** 빈 요소(닫는 태그 없음). BR만 나무에 남긴다 */
const VOID = new Set(['AREA', 'BASE', 'BR', 'COL', 'EMBED', 'HR', 'IMG', 'INPUT', 'LINK', 'META', 'PARAM', 'SOURCE', 'TRACK', 'WBR', 'FRAME', 'KEYGEN']);

const BLOCK = new Set([
  'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'BODY', 'CAPTION', 'DD', 'DETAILS', 'DIV', 'DL', 'DT', 'FIELDSET', 'FIGCAPTION',
  'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HR', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE',
  'SECTION', 'SUMMARY', 'TABLE', 'TBODY', 'TD', 'TFOOT', 'TH', 'THEAD', 'TR', 'UL', 'HTML',
]);
const PRE = new Set(['PRE', 'LISTING', 'PLAINTEXT', 'XMP']);

/** 나무 요소 수 상한(넘으면 too-large) */
export const MAX_ELEMENTS = LIMITS.maxElements;
/** 나무 깊이 상한. 더 깊은 요소는 '투명'하게(자식만 위 요소에 붙임) */
export const MAX_DEPTH = 256;
/** 닫는 태그 짝을 찾을 때 스택 위쪽에서 보는 칸 수(잘못 중첩된 입력에서 2차 시간 방지) */
const END_TAG_SEARCH = 64;

/** 시작 태그가 열릴 때 스택 맨 위에서 자동으로 닫는 요소(HTML의 암묵적 닫기 중 자주 쓰는 것만) */
const AUTO_CLOSE: Record<string, readonly string[]> = {
  LI: ['LI'], DT: ['DT', 'DD'], DD: ['DT', 'DD'], TD: ['TD', 'TH'], TH: ['TD', 'TH'], TR: ['TR', 'TD', 'TH'],
  OPTION: ['OPTION'], P: ['P'],
};
/** 이 블록 요소가 열리면 맨 위의 열린 <p>를 닫는다 */
const CLOSES_P = new Set(['ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'DETAILS', 'DIV', 'DL', 'FIELDSET', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HR', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'TABLE', 'UL']);

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: '\u00a0', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", middot: '·', hellip: '…', ndash: '–', mdash: '—',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', sharp: '♯', flat: '♭', natur: '♮', times: '×', copy: '©', reg: '®',
  laquo: '«', raquo: '»', bull: '•', deg: '°', shy: '',
};

/** 문자 참조 풀기(선형, 양이 정해진 정규식) */
export function decodeEntities(s: string): string {
  if (s.indexOf('&') === -1) return s;
  return s.replace(/&(#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-zA-Z]{2,8});?/g, (all, body: string) => {
    if (body[0] === '#') {
      const cp = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return '\ufffd';
      return String.fromCodePoint(cp);
    }
    const v = NAMED_ENTITIES[body];
    return v === undefined ? all : v;
  });
}

/** HTML 문자열 → 나무(선형). 워커 안에서 돈다. 상한을 넘으면 too-large */
export function htmlToTree(html: string): HtmlTree | ImportFailure {
  const root: HElement = { tag: 'BODY', kids: [] };
  // 스택 칸: node = 실제 요소(또는 버림 컨테이너), attach = 자식을 붙일 곳, name = 태그 이름
  type Slot = { name: string; attach: HElement | null };
  const stack: Slot[] = [{ name: 'BODY', attach: root }];
  const top = () => stack[stack.length - 1]!;
  let elements = 1;
  let pendingPreNewline = false;
  const r = scanHtml(html, {
    text(t) {
      const tgt = top().attach;
      if (!tgt) return;
      let txt = t;
      if (pendingPreNewline) {
        // <pre> 바로 다음 줄바꿈 하나는 무시(HTML 규칙)
        if (txt.startsWith('\r\n')) txt = txt.slice(2);
        else if (txt[0] === '\n') txt = txt.slice(1);
        pendingPreNewline = false;
      }
      if (txt) tgt.kids.push(decodeEntities(txt));
    },
    start(lower) {
      pendingPreNewline = false;
      const tag = lower.toUpperCase();
      if (TRANSPARENT.has(tag)) return;
      if (VOID.has(tag)) {
        if (tag === 'BR') {
          const tgt = top().attach;
          if (tgt) {
            tgt.kids.push({ tag: 'BR', kids: [] });
            elements++;
          }
        }
        return;
      }
      const auto = AUTO_CLOSE[tag];
      while (stack.length > 1 && auto && auto.includes(top().name)) stack.pop();
      if (CLOSES_P.has(tag) && stack.length > 1 && top().name === 'P') stack.pop();
      const parent = top().attach;
      if (DROP.has(tag) || !parent) {
        stack.push({ name: tag, attach: null });
        return;
      }
      if (stack.length > MAX_DEPTH) {
        stack.push({ name: tag, attach: parent }); // 투명: 같은 부모에 계속 붙임
        return;
      }
      const el: HElement = { tag, kids: [] };
      parent.kids.push(el);
      elements++;
      stack.push({ name: tag, attach: el });
      if (PRE.has(tag)) pendingPreNewline = true;
    },
    end(lower) {
      pendingPreNewline = false;
      const tag = lower.toUpperCase();
      if (TRANSPARENT.has(tag) || VOID.has(tag)) return;
      const lim = Math.max(1, stack.length - END_TAG_SEARCH);
      for (let k = stack.length - 1; k >= lim; k--) {
        if (stack[k]!.name === tag) {
          stack.length = k;
          return;
        }
      }
    },
  });
  if (r) return r;
  return { root, elements };
}

export function isElement(n: HNode | undefined): n is HElement {
  return typeof n === 'object' && n !== null;
}

/** 요소 목록(문서 순서) */
export function findAll(root: HElement, tag: string): HElement[] {
  const out: HElement[] = [];
  const stack: HNode[] = [root];
  while (stack.length) {
    const n = stack.pop()!;
    if (!isElement(n)) continue;
    if (n.tag === tag) out.push(n);
    for (let i = n.kids.length - 1; i >= 0; i--) stack.push(n.kids[i]!);
  }
  return out;
}

/** textContent와 같음 */
export function treeText(root: HNode): string {
  if (!isElement(root)) return root;
  const parts: string[] = [];
  const stack: HNode[] = [root];
  while (stack.length) {
    const n = stack.pop()!;
    if (!isElement(n)) parts.push(n);
    else for (let i = n.kids.length - 1; i >= 0; i--) stack.push(n.kids[i]!);
  }
  return parts.join('');
}

/** 요소 텍스트(공백 정리) */
export function cleanText(el: HNode | null | undefined): string {
  return el == null ? '' : treeText(el).replace(/\s+/g, ' ').trim();
}

/**
 * 요소마다 루트 텍스트 안의 [시작, 끝) 위치를 한 번에 계산한다(선형).
 * 텍스트는 treeText(root)와 같다.
 */
export function textRanges(root: HElement): { text: string; ranges: Map<HElement, [number, number]> } {
  const parts: string[] = [];
  const ranges = new Map<HElement, [number, number]>();
  let off = 0;
  const stack: { n: HNode; exit: boolean }[] = [{ n: root, exit: false }];
  while (stack.length) {
    const { n, exit } = stack.pop()!;
    if (!isElement(n)) {
      parts.push(n);
      off += n.length;
      continue;
    }
    if (exit) {
      ranges.get(n)![1] = off;
      continue;
    }
    ranges.set(n, [off, off]);
    stack.push({ n, exit: true });
    for (let i = n.kids.length - 1; i >= 0; i--) stack.push({ n: n.kids[i]!, exit: false });
  }
  return { text: parts.join(''), ranges };
}

export interface TextLine {
  text: string;
  /** <pre> 안에서 온 줄(앞쪽 공백 보존) */
  pre: boolean;
}

/**
 * 요소의 텍스트를 '화면에 보이는 줄' 단위로 뽑는다.
 * 블록 요소 경계 = 줄바꿈(빈 줄 안 만듦), <br> = 강제 줄바꿈, <pre> 안은 공백·줄바꿈 보존.
 */
export function treeLines(root: HNode): TextLine[] {
  const lines: TextLine[] = [];
  let cur = { text: '', pre: false, touched: false };
  const soft = () => {
    if (cur.touched) lines.push({ text: cur.text, pre: cur.pre });
    cur = { text: '', pre: false, touched: false };
  };
  const hard = () => {
    lines.push({ text: cur.text, pre: cur.pre });
    cur = { text: '', pre: false, touched: false };
  };
  let preDepth = 0;
  const stack: { node: HNode; exit: boolean }[] = [{ node: root, exit: false }];
  while (stack.length) {
    const { node, exit } = stack.pop()!;
    if (!isElement(node)) {
      if (preDepth > 0) {
        const segs = node.split(/\r\n?|\n/);
        segs.forEach((seg, i) => {
          if (i > 0) hard();
          cur.text += seg;
          cur.pre = true;
          cur.touched = true;
        });
      } else {
        const t = node.replace(/[\t\n\r\f ]+/g, ' ');
        // 블록 사이 공백만 있는 텍스트는 줄을 만들지 않는다(브라우저 렌더링과 같게)
        if (t && !(t === ' ' && !cur.touched)) {
          cur.text += t;
          cur.touched = true;
        }
      }
      continue;
    }
    const tag = node.tag;
    if (exit) {
      if (PRE.has(tag)) {
        preDepth--;
        soft();
      } else if (BLOCK.has(tag)) soft();
      continue;
    }
    if (tag === 'BR') {
      hard();
      continue;
    }
    if (PRE.has(tag)) {
      soft();
      preDepth++;
    } else if (BLOCK.has(tag)) soft();
    stack.push({ node, exit: true });
    for (let i = node.kids.length - 1; i >= 0; i--) stack.push({ node: node.kids[i]!, exit: false });
  }
  soft();
  // 정리: nbsp → 공백, pre 줄은 끝 공백만(trimEnd — 정규식 /\s+$/는 2차 시간), 그 밖은 양쪽 공백 제거,
  // 빈 줄 연속은 하나로, 앞뒤 빈 줄 제거
  const out: TextLine[] = [];
  for (const l of lines) {
    let text = l.text.replace(/ /g, ' ');
    text = l.pre ? text.trimEnd() : text.trim();
    if (text === '' && (out.length === 0 || out[out.length - 1]!.text === '')) continue;
    out.push({ text, pre: l.pre });
  }
  while (out.length && out[out.length - 1]!.text === '') out.pop();
  return out;
}

/** 라벨(예: '가수')만 든 잎 요소의 다음 형제 요소 텍스트. 선형 */
export function findLabelValue(root: HElement, label: string): string | undefined {
  const stack: HElement[] = [root];
  while (stack.length) {
    const el = stack.pop()!;
    const kids = el.kids;
    for (let i = 0; i < kids.length; i++) {
      const k = kids[i];
      if (!isElement(k)) continue;
      const leaf = !k.kids.some(isElement);
      // 잎의 글자 수가 라벨보다 훨씬 길면 정리하지 않고 건너뜀
      if (leaf && k.kids.length && k.kids.reduce((n, x) => n + (x as string).length, 0) <= label.length + 16 &&
          cleanText(k).replace(/[:：]$/, '') === label) {
        for (let j = i + 1; j < kids.length; j++) {
          const sib = kids[j];
          if (isElement(sib)) {
            const v = cleanText(sib);
            if (v) return v;
            break;
          }
        }
      }
    }
    for (let i = kids.length - 1; i >= 0; i--) {
      const k = kids[i];
      if (isElement(k)) stack.push(k);
    }
  }
  return undefined;
}


// ── 토크나이저(선형, 정규식 없음) ─────────────────────────────────────────────────────────

/** 서식 요소(HTML 표준의 formatting elements) — 개수는 정보용으로만 센다 */
const FORMATTING = new Set(['a', 'b', 'big', 'code', 'em', 'font', 'i', 'nobr', 's', 'small', 'strike', 'strong', 'tt', 'u']);
/** 내용째 버리는 요소(원문 텍스트로 해석되어 안의 '<'가 태그가 아님) */
const RAW_DROP = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'iframe', 'noembed', 'noframes', 'noscript', 'plaintext']);

const isAsciiLetter = (c: number) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
const isSpace = (c: number) => c === 32 || c === 9 || c === 10 || c === 12 || c === 13;

/** 태그 이름 뒤에서 '>'까지 속성을 건너뛴다(따옴표 값 안의 '>'는 무시). 반환: '>' 다음 위치, 없으면 -1 */
function skipAttributes(s: string, i: number): number {
  const n = s.length;
  while (i < n) {
    const c = s.charCodeAt(i);
    if (c === 62 /* > */) return i + 1;
    if (isSpace(c) || c === 47 /* / */) {
      i++;
      continue;
    }
    i++; // 속성 이름
    while (i < n) {
      const d = s.charCodeAt(i);
      if (isSpace(d) || d === 47 || d === 62 || d === 61 /* = */) break;
      i++;
    }
    while (i < n && isSpace(s.charCodeAt(i))) i++;
    if (i < n && s.charCodeAt(i) === 61) {
      i++;
      while (i < n && isSpace(s.charCodeAt(i))) i++;
      const q = s.charCodeAt(i);
      if (q === 34 || q === 39) {
        const end = s.indexOf(q === 34 ? '"' : "'", i + 1);
        if (end === -1) return -1;
        i = end + 1;
      } else {
        while (i < n) {
          const d = s.charCodeAt(i);
          if (isSpace(d) || d === 62) break;
          i++;
        }
      }
    }
  }
  return -1;
}

export interface ScanHandlers {
  text(t: string): void;
  /** 시작 태그(소문자 이름). 속성은 넘기지 않는다 */
  start(name: string): void;
  end(name: string): void;
}

/**
 * HTML을 한 번 훑으며 글자·시작 태그·닫는 태그를 알린다(선형).
 * 속성·주석·doctype·처리 지시는 버리고, RAW_DROP 요소는 내용째 버린다. 상한: 길이, 시작 태그 수.
 */
export function scanHtml(html: string, h: ScanHandlers): ImportFailure | null {
  if (html.length > LIMITS.maxHtmlChars) return fail('too-large', `HTML ${LIMITS.maxHtmlChars}자 초과`);
  const n = html.length;
  let lower: string | null = null;
  let tags = 0;
  let i = 0;
  while (i < n) {
    const lt = html.indexOf('<', i);
    if (lt === -1) {
      h.text(html.slice(i));
      break;
    }
    if (lt > i) h.text(html.slice(i, lt));
    i = lt;
    if (html.startsWith('<!--', i)) {
      const end = html.indexOf('-->', i + 4);
      i = end === -1 ? n : end + 3;
      continue;
    }
    const c1 = html.charCodeAt(i + 1);
    if (c1 === 33 /* ! */ || c1 === 63 /* ? */) {
      const end = html.indexOf('>', i + 2);
      i = end === -1 ? n : end + 1;
      continue;
    }
    const isEnd = c1 === 47; /* / */
    const nameStart = isEnd ? i + 2 : i + 1;
    if (!isAsciiLetter(html.charCodeAt(nameStart))) {
      h.text('<'); // 태그가 아닌 '<'는 글자
      i++;
      continue;
    }
    let j = nameStart;
    while (j < n) {
      const d = html.charCodeAt(j);
      if (isSpace(d) || d === 47 || d === 62) break;
      j++;
    }
    const name = html.slice(nameStart, j).toLowerCase();
    const after = skipAttributes(html, j);
    if (after === -1) break; // '>' 없이 끝난 태그는 HTML 파서도 버린다
    if (isEnd) {
      h.end(name);
      i = after;
      continue;
    }
    if (RAW_DROP.has(name)) {
      lower ??= html.toLowerCase();
      let k = after;
      let close = -1;
      for (;;) {
        const at = lower.indexOf('</' + name, k);
        if (at === -1) break;
        const d = lower.charCodeAt(at + 2 + name.length);
        if (Number.isNaN(d) || isSpace(d) || d === 47 || d === 62) {
          close = at;
          break;
        }
        k = at + 2;
      }
      if (close === -1) break;
      const end = skipAttributes(html, close + 2 + name.length);
      i = end === -1 ? n : end;
      continue;
    }
    if (++tags > LIMITS.maxElements) return fail('too-large', `요소 ${LIMITS.maxElements}개 초과`);
    h.start(name);
    i = after;
  }
  return null;
}

export type SanitizeResult = { ok: true; html: string; tags: number; formatting: number } | ImportFailure;

/** 속성·주석·스크립트류를 지운 HTML(검사·디버그용, 나무 만들기와 같은 토크나이저) */
export function sanitizeHtml(html: string): SanitizeResult {
  const out: string[] = [];
  let tags = 0;
  let formatting = 0;
  const r = scanHtml(html, {
    text: (t) => out.push(t),
    start: (name) => {
      tags++;
      if (FORMATTING.has(name)) formatting++;
      out.push(`<${name}>`);
    },
    end: (name) => out.push(`</${name}>`),
  });
  if (r) return r;
  return { ok: true, html: out.join(''), tags, formatting };
}

/** 길이·요소 수 상한만 확인. 실패 사유 또는 null */
export function precheckHtml(html: string): ImportFailure | null {
  const r = sanitizeHtml(html);
  return r.ok ? null : r;
}
