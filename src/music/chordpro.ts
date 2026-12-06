/**
 * ChordPro 파서·직렬화(자체 구현, ChordSheetJS 코드 미사용).
 *
 * 지원:
 *  - 지시어 `{name}` `{name: value}` (짧은 이름 t, st, c, ci, cb, soc, eoc, sov, eov, sob, eob, sot, eot, sog, eog는 긴 이름으로 정규화)
 *  - 메타: title, subtitle, artist, composer, lyricist, album, year, key, time, tempo, capo
 *  - 구간: start_of_<이름> / end_of_<이름> (chorus, verse, bridge, tab, grid …). tab·grid 안은 원문 그대로(raw)
 *  - 인라인 코드 `[C]`, 박 정보 확장 `[C:4]`(앱 고유 확장: 해당 코드가 4박 지속)
 *  - 코드툴식 `[C][4]` → `[C:4]`로 합침(숫자 대괄호는 코드로 보지 않음). 떨어진 `[4]`는 버리고 issue 기록
 *  - `#` 주석 줄, 빈 줄, 역슬래시 이스케이프(\[ \] \\ 줄머리 \{ \#)
 *
 * 파서는 예외를 던지지 않는다. 문제는 issues 배열로 돌려준다.
 */

export type SectionName = string;

export interface LyricPart {
  chord?: string;
  /** 박 수(코드툴 `[4]` 또는 `[C:4]`). 0 < beats ≤ 64 */
  beats?: number;
  text: string;
}

export type ChordProLine =
  | { kind: 'directive'; name: string; value?: string }
  | { kind: 'lyrics'; parts: LyricPart[]; section?: SectionName }
  | { kind: 'comment'; text: string }
  | { kind: 'raw'; text: string; section: SectionName }
  | { kind: 'empty' };

export interface ChordProDoc {
  lines: ChordProLine[];
}

export interface ParseIssue {
  line: number; // 1부터
  code: 'unclosed-bracket' | 'bad-directive' | 'stray-beats' | 'bad-beats' | 'too-long' | 'unclosed-section';
  message: string;
}

export interface ParseOptions {
  /** 입력 최대 길이(문자). 넘으면 줄 경계에서 자르고 issue 'too-long'. 기본 1,000,000 */
  maxLength?: number;
}

export interface SerializeOptions {
  /** false면 `[C:4]`의 박 정보를 빼고 표준 ChordPro로 쓴다. 기본 true */
  beats?: boolean;
}

export const DIRECTIVE_ALIASES: Readonly<Record<string, string>> = {
  t: 'title',
  st: 'subtitle',
  c: 'comment',
  ci: 'comment_italic',
  cb: 'comment_box',
  soc: 'start_of_chorus',
  eoc: 'end_of_chorus',
  sov: 'start_of_verse',
  eov: 'end_of_verse',
  sob: 'start_of_bridge',
  eob: 'end_of_bridge',
  sot: 'start_of_tab',
  eot: 'end_of_tab',
  sog: 'start_of_grid',
  eog: 'end_of_grid',
};

export const META_DIRECTIVES = [
  'title', 'subtitle', 'artist', 'composer', 'lyricist', 'album', 'year', 'key', 'time', 'tempo', 'capo',
] as const;
export type MetaName = (typeof META_DIRECTIVES)[number];
export type ChordProMeta = Partial<Record<MetaName, string>>;

const RAW_SECTIONS = new Set(['tab', 'grid']);
/** issues 최대 개수(악성 입력에서 경고 객체가 수십만 개 쌓이지 않게) */
export const MAX_ISSUES = 100;
const MAX_BEATS = 64;
const BEATS_RE = /^\d{1,2}(?:\.\d{1,2})?$/;

function parseBeats(s: string): number | null {
  if (!BEATS_RE.test(s)) return null;
  const n = Number(s);
  return n > 0 && n <= MAX_BEATS ? n : null;
}

/** `[...]` 내용 → 코드와 박. `C:4` → {chord:'C', beats:4} */
function splitChordToken(content: string): { chord: string; beats?: number } {
  const i = content.lastIndexOf(':');
  if (i > 0) {
    const b = parseBeats(content.slice(i + 1));
    if (b !== null) return { chord: content.slice(0, i), beats: b };
  }
  return { chord: content };
}

function parseDirective(inner: string): { name: string; value?: string } | null {
  const m = /^\s*([A-Za-z_][A-Za-z0-9_-]*)\s*(?::\s*|\s+|$)([\s\S]*)$/.exec(inner);
  if (!m) return null;
  let name = m[1]!.toLowerCase();
  name = DIRECTIVE_ALIASES[name] ?? name;
  const value = (m[2] ?? '').trim();
  return value ? { name, value } : { name };
}

function parseLyricLine(line: string, lineNo: number, issues: ParseIssue[]): LyricPart[] {
  const parts: LyricPart[] = [];
  let cur: LyricPart = { text: '' };
  let started = false; // cur가 parts에 들어갈 가치가 있는지
  const push = () => {
    if (started || cur.chord !== undefined) parts.push(cur);
  };
  let i = 0;
  // 직전 토큰이 코드 대괄호였고 그 뒤 글자가 아직 없는가(숫자 대괄호 합치기용)
  let justChord = false;
  // 다음 ']' 위치 기억(매번 줄 끝까지 다시 찾으면 '[' N개에서 2차 시간)
  let closeAt = -2;
  while (i < line.length) {
    const ch = line[i]!;
    if (ch === '\\' && i + 1 < line.length) {
      cur.text += line[i + 1];
      started = true;
      justChord = false;
      i += 2;
      continue;
    }
    if (ch === '[') {
      if (closeAt !== -1 && closeAt <= i) closeAt = line.indexOf(']', i + 1);
      const close = closeAt;
      // close 앞에 다른 '['가 있는가: close까지만 찾는다(선형 합계)
      const nextOpen = close === -1 ? -1 : line.indexOf('[', i + 1);
      if (close === -1 || (nextOpen !== -1 && nextOpen < close) || close === i + 1) {
        issues.length < MAX_ISSUES && issues.push({ line: lineNo, code: 'unclosed-bracket', message: `${i + 1}번째 글자의 '['가 닫히지 않음` });
        cur.text += '[';
        started = true;
        justChord = false;
        i += 1;
        continue;
      }
      const content = line.slice(i + 1, close);
      i = close + 1;
      const asBeats = parseBeats(content.trim());
      if (asBeats !== null) {
        // 숫자 대괄호: 바로 앞이 코드면 그 코드의 박 수, 아니면 버림
        if (justChord && cur.chord !== undefined && cur.beats === undefined && cur.text === '') {
          cur.beats = asBeats;
        } else {
          issues.length < MAX_ISSUES && issues.push({ line: lineNo, code: 'stray-beats', message: `코드 없이 떨어진 박 표기 [${content}]를 버림` });
        }
        justChord = false;
        continue;
      }
      push();
      const tok = splitChordToken(content);
      cur = tok.beats !== undefined ? { chord: tok.chord, beats: tok.beats, text: '' } : { chord: tok.chord, text: '' };
      started = true;
      justChord = true;
      continue;
    }
    cur.text += ch;
    started = true;
    justChord = false;
    i += 1;
  }
  push();
  return parts;
}

export function parseChordPro(input: string, opts: ParseOptions = {}): { doc: ChordProDoc; issues: ParseIssue[] } {
  const issues: ParseIssue[] = [];
  const doc: ChordProDoc = { lines: [] };
  if (typeof input !== 'string') return { doc, issues };
  const maxLength = opts.maxLength ?? 1_000_000;
  let text = input;
  if (text.length > maxLength) {
    const cut = text.lastIndexOf('\n', maxLength);
    text = text.slice(0, cut > 0 ? cut + 1 : maxLength);
    issues.length < MAX_ISSUES && issues.push({ line: 0, code: 'too-long', message: `입력이 ${maxLength}자를 넘어 뒷부분을 버림` });
  }
  text = text.replace(/\r\n?/g, '\n');
  if (text.endsWith('\n')) text = text.slice(0, -1);
  if (text === '') return { doc, issues };
  const rawLines = text.split('\n');

  let section: SectionName | undefined;
  rawLines.forEach((line, idx) => {
    const lineNo = idx + 1;
    const trimmed = line.trim();

    // 지시어
    if (trimmed.startsWith('{')) {
      if (trimmed.endsWith('}') && trimmed.length >= 2) {
        const d = parseDirective(trimmed.slice(1, -1));
        if (d) {
          if (d.name.startsWith('start_of_')) section = d.name.slice('start_of_'.length);
          else if (d.name.startsWith('end_of_')) section = undefined;
          doc.lines.push({ kind: 'directive', ...d });
          return;
        }
      }
      if (!(section && RAW_SECTIONS.has(section))) {
        issues.length < MAX_ISSUES && issues.push({ line: lineNo, code: 'bad-directive', message: '지시어 형식이 아니어서 가사로 처리' });
      }
    }

    if (section && RAW_SECTIONS.has(section)) {
      doc.lines.push({ kind: 'raw', text: line, section });
      return;
    }
    if (line === '') {
      doc.lines.push({ kind: 'empty' });
      return;
    }
    if (trimmed.startsWith('#')) {
      doc.lines.push({ kind: 'comment', text: line });
      return;
    }
    const parts = parseLyricLine(line, lineNo, issues);
    doc.lines.push(section ? { kind: 'lyrics', parts, section } : { kind: 'lyrics', parts });
  });
  if (section) issues.length < MAX_ISSUES && issues.push({ line: rawLines.length, code: 'unclosed-section', message: `{start_of_${section}}이 닫히지 않음` });
  return { doc, issues };
}

function escapeText(s: string): string {
  return s.replace(/[\\[\]]/g, (c) => '\\' + c);
}

function serializeLyrics(parts: LyricPart[], beats: boolean): string {
  let out = '';
  for (const p of parts) {
    if (p.chord !== undefined) {
      out += '[' + p.chord + (beats && p.beats !== undefined ? ':' + String(p.beats) : '') + ']';
    }
    out += escapeText(p.text);
  }
  // 줄머리 '{' '#'는 지시어·주석으로 오인되지 않게 이스케이프
  return out.replace(/^(\s*)([{#])/, '$1\\$2');
}

export function serializeLine(line: ChordProLine, opts: SerializeOptions = {}): string {
  switch (line.kind) {
    case 'directive':
      return line.value !== undefined && line.value !== '' ? `{${line.name}: ${line.value}}` : `{${line.name}}`;
    case 'lyrics':
      return serializeLyrics(line.parts, opts.beats !== false);
    case 'comment':
    case 'raw':
      return line.text;
    case 'empty':
      return '';
  }
}

export function serializeChordPro(doc: ChordProDoc, opts: SerializeOptions = {}): string {
  if (doc.lines.length === 0) return '';
  return doc.lines.map((l) => serializeLine(l, opts)).join('\n') + '\n';
}

export function getMeta(doc: ChordProDoc): ChordProMeta {
  const meta: ChordProMeta = {};
  for (const l of doc.lines) {
    if (l.kind !== 'directive' || l.value === undefined) continue;
    const name = l.name as MetaName;
    if ((META_DIRECTIVES as readonly string[]).includes(name) && meta[name] === undefined) meta[name] = l.value;
  }
  return meta;
}

/** 첫 지시어 값을 바꾸고, 없으면 문서 앞쪽 지시어 묶음 끝에 추가한다(문서를 직접 바꿈) */
export function setDirective(doc: ChordProDoc, name: string, value: string): void {
  const existing = doc.lines.find((l) => l.kind === 'directive' && l.name === name);
  if (existing && existing.kind === 'directive') {
    existing.value = value;
    return;
  }
  let at = 0;
  for (; at < doc.lines.length; at++) {
    const l = doc.lines[at]!;
    if (l.kind !== 'directive' || l.name.startsWith('start_of_') || l.name.startsWith('end_of_')) break;
  }
  doc.lines.splice(at, 0, { kind: 'directive', name, value });
}

/** 등장 순서대로 코드 이름 목록(중복 포함) */
export function chordsOf(doc: ChordProDoc): string[] {
  const out: string[] = [];
  for (const l of doc.lines) if (l.kind === 'lyrics') for (const p of l.parts) if (p.chord !== undefined) out.push(p.chord);
  return out;
}

/** 모든 코드에 fn을 적용한 새 문서(원본 불변) */
export function mapChords(doc: ChordProDoc, fn: (chord: string) => string): ChordProDoc {
  return {
    lines: doc.lines.map((l) => {
      if (l.kind !== 'lyrics') return { ...l };
      const parts = l.parts.map((p) => (p.chord !== undefined ? { ...p, chord: fn(p.chord) } : { ...p }));
      return l.section ? { kind: 'lyrics', parts, section: l.section } : { kind: 'lyrics', parts };
    }),
  };
}

/** 미리보기용: 코드를 뺀 가사 줄 텍스트 */
export function lyricText(line: ChordProLine): string {
  return line.kind === 'lyrics' ? line.parts.map((p) => p.text).join('') : '';
}
