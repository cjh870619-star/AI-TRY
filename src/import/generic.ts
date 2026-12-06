/**
 * 범용 파서: 사이트를 모르거나 사이트 파서가 구조를 못 찾았을 때.
 * 판별 순서
 *  1) 코드툴식 `[C][4]`가 있으면 → chordtool-inline
 *  2) ChordPro 지시어 `{...}` 또는 인라인 코드 `[C]`가 있으면 → chordpro
 *  3) 코드만 있는 줄이 있으면 → chords-over-words(가사 위 코드 줄)
 *  4) 아니면 실패(no-chords)
 * HTML이면 코드가 들어 있는 <pre>를 우선 쓰고, 없으면 본문 전체 텍스트를 쓴다.
 * 모든 단계는 입력 길이에 선형(보안 검토 중1): 되돌아가기 정규식 대신 isDirectiveLine·trimEnd, 한 줄 2,000자 상한.
 */
import { parseChordPro, serializeChordPro, getMeta, setDirective } from '../music/chordpro';
import { findAll, htmlToTree, treeLines, type HtmlTree } from './html';
import {
  capLines,
  chordLineTokens,
  countBeatPairs,
  countUnescapedOpen,
  countBracketChords,
  directiveValue,
  guardInlineLine,
  isDirectiveLine,
  mergeChordsIntoLyric,
  sectionLabel,
} from './text';
import { fail, LIMITS, type ImportFailure, type ImportPayload, type SiteParseResult } from './types';

export interface GenericOptions {
  /** 한글 등 넓은 글자의 칸 수(가사 위 코드 줄 정렬용). 기본 2 */
  wideCharWidth?: number;
}

/** HTML 나무에서 악보 후보 텍스트 줄 */
export function treeToSheetLines(tree: HtmlTree): string[] {
  let best: string[] | null = null;
  let bestScore = 0;
  for (const pre of findAll(tree.root, 'PRE')) {
    const lines = capLines(treeLines(pre).map((l) => l.text));
    let score = countBracketChords(lines.join("\n"), LIMITS.maxChords + 1);
    for (const l of lines) if (chordLineTokens(l) !== null) score++;
    if (score > bestScore) {
      best = lines;
      bestScore = score;
    }
  }
  if (best) return best;
  return treeLines(tree.root).map((l) => l.text);
}

/** (메인 스레드 전용) HTML 문자열에서 악보 후보 줄 */
export function htmlToSheetLines(html: string): string[] | ImportFailure {
  const tree = htmlToTree(html);
  return 'ok' in tree ? tree : treeToSheetLines(tree);
}

function header(title: string): string[] {
  const t = directiveValue(title);
  return t ? [`{title: ${t}}`, ''] : [];
}

/** 코드툴식 줄 목록 → ChordPro 본문 줄(구간 이름은 {comment}) */
export function inlineLinesToChordPro(lines: string[]): string[] {
  return lines.map((l) => {
    if (l.trim() === '') return '';
    if (countBracketChords(l) === 0 && countBeatPairs(l) === 0) {
      const label = sectionLabel(l);
      if (label) return `{comment: ${directiveValue(label)}}`;
    }
    return guardInlineLine(l);
  });
}

export function cowLinesToChordPro(lines: string[], wide: number): string[] {
  const out: string[] = [];
  // 한 줄 판별을 한 번만(다음 줄 검사 때 다시 계산하지 않음)
  const tok = lines.map((l) => chordLineTokens(l, wide));
  const lab = lines.map((l) => sectionLabel(l));
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (line.trim() === '') {
      out.push('');
      continue;
    }
    const label = lab[i];
    if (label) {
      out.push(`{comment: ${directiveValue(label)}}`);
      continue;
    }
    const tokens = tok[i];
    if (!tokens) {
      out.push(mergeChordsIntoLyric([], line.trim(), wide));
      continue;
    }
    const next = lines[i + 1];
    if (next !== undefined && next.trim() !== '' && !tok[i + 1] && !lab[i + 1]) {
      // 코드 줄과 가사 줄의 공통 들여쓰기를 함께 지운다
      const indent = Math.min(line.search(/\S/), next.search(/\S/));
      const shifted = tokens.map((t) => ({ ...t, col: t.col - indent }));
      out.push(mergeChordsIntoLyric(shifted, next.slice(indent).trimEnd(), wide));
      i++;
    } else {
      out.push(tokens.map((t) => `[${t.name}]`).join(' '));
    }
  }
  return out;
}

/**
 * @param tree payload.html을 메인 스레드에서 미리 나무로 바꾼 것(워커 경로). 없으면 html을 직접 해석(메인 스레드 전용)
 */
export function parseGeneric(payload: ImportPayload, opts: GenericOptions = {}, tree?: HtmlTree): SiteParseResult {
  const wide = opts.wideCharWidth ?? 2;
  const warnings: string[] = [];
  let lines: string[];
  if (payload.text !== undefined) {
    lines = payload.text.replace(/\r\n?/g, '\n').split('\n');
  } else if (tree) {
    lines = treeToSheetLines(tree);
  } else if (payload.html !== undefined) {
    const l = htmlToSheetLines(payload.html);
    if (!Array.isArray(l)) return l;
    lines = l;
  } else return fail('empty');
  if (lines.length > LIMITS.maxLines * 4) return fail('too-large', `${LIMITS.maxLines}줄 초과`);
  // 코드 표기 총수 상한(인식·미인식 합계, 2차 보안 검토 N3)을 줄 단위 처리 전에 싸게 확인
  {
    let open = 0;
    for (const l of lines) {
      open += countUnescapedOpen(l, LIMITS.maxChords * 2 + 1);
      if (open > LIMITS.maxChords * 2) return fail('too-large', `코드 ${LIMITS.maxChords}개 초과`);
    }
  }
  lines = capLines(
    lines.map((l) => l.replace(/\t/g, '    ').trimEnd()),
    (m) => warnings.push(m),
  );
  if (lines.length > LIMITS.maxLines) return fail('too-large', `${LIMITS.maxLines}줄 초과`);
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  const all = lines.join('\n');
  const tooMany = () => fail('too-large', `코드 ${LIMITS.maxChords}개 초과`);
  if (countBracketChords(all, LIMITS.maxChords + 1) > LIMITS.maxChords) return tooMany();

  if (countBeatPairs(all, 1) > 0) {
    return { ok: true, format: 'chordtool-inline', warnings, chordpro: [...header(payload.title), ...inlineLinesToChordPro(lines)].join('\n') + '\n' };
  }
  if (countBracketChords(all, 1) > 0 || lines.some(isDirectiveLine)) {
    const { doc } = parseChordPro(all + '\n');
    if (!getMeta(doc).title && payload.title) setDirective(doc, 'title', directiveValue(payload.title));
    return { ok: true, format: 'chordpro', warnings, chordpro: serializeChordPro(doc) };
  }
  let cowChords = 0;
  for (const l of lines) {
    cowChords += chordLineTokens(l, wide)?.length ?? 0;
    if (cowChords > LIMITS.maxChords) return tooMany();
  }
  if (cowChords > 0) {
    return { ok: true, format: 'chords-over-words', warnings, chordpro: [...header(payload.title), ...cowLinesToChordPro(lines, wide)].join('\n') + '\n' };
  }
  return fail('no-chords');
}
