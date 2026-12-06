/**
 * 코드툴(chordtool.com) 사이트 파서.
 * 근거: 10_research.md 3-1 — 본문이 `[코드][박 수]가사조각` 인라인 형식, 머리에 제목·원키/남자키/여자키·정보표(가수 등),
 * 뒤쪽에 '이 곡에 사용된 코드' 운지표·가사 전문·연주 가이드·광고 블록.
 * 실제 DOM 태그·클래스명은 미확인이므로 클래스명에 기대지 않고 **텍스트 패턴(`[코드][숫자]`)이 모두 들어 있는 가장 작은 요소**를
 * 악보 블록으로 고른다(연구 권고).
 * 재작업(보안 검토 중2): 요소마다 textContent를 다시 만들던 방식(깊이×본문 크기) 대신, 루트 텍스트를 한 번 만들고
 * 요소별 위치 범위로 '모든 패턴을 덮는 가장 깊은 요소'를 찾는다(선형).
 */
import { isChordToken } from '../../music/chordname';
import { parseKey } from '../../music/transpose';
import { cleanText, findAll, findLabelValue, htmlToTree, isElement, textRanges, treeLines, type HElement, type HtmlTree } from '../html';
import { BEAT_PAIR_RE, capLines, countBeatPairs, countUnescapedOpen, directiveValue } from '../text';
import { inlineLinesToChordPro } from '../generic';
import { fail, LIMITS, type ImportPayload, type SiteParser, type SiteParseResult } from '../types';

const NO_SHEET_TEXT = /아직\s{0,3}코드\s{0,3}악보가\s{0,3}등록되지\s{0,3}않았습니다/;
const SITE_SUFFIX = /\s*[-|–—:·]\s*(코드툴|chord\s*tool).*$/i;
// 공백 상한을 둬 '원키' + 긴 공백에서 되돌아가며 찾지 않게
const KEY_RE = /원키[ \t ]{0,3}[:：]?[ \t ]{0,3}([A-G][#b♯♭]?m?)(?![a-z])/;
// 실제 페이지(2026. 12. 6. 확인): 제목 '곡 코드 / 가사 / 악보 - 가수', 원본 머리 '(원키 E → 쉬운 키 Em로 표기)'.
// 쉬운 키로 옮겨 적은 악보는 그 키가 악보의 실제 키다.
const TITLE_ARTIST_RE = /^(.*?)\s+코드\s{0,3}\/\s{0,3}가사\s{0,3}\/\s{0,3}악보\s{0,3}[-–—]\s{0,3}(.{1,100})$/;
const EASY_KEY_RE = /쉬운[ \t]{0,3}키[ \t]{0,3}[:：]?[ \t]{0,3}([A-G][#b♯♭]?m?)(?![a-z])/;
function splitTitle(raw: string): { title: string; artist?: string } {
  const t = raw.trim();
  const m = TITLE_ARTIST_RE.exec(t);
  return m ? { title: m[1]!.trim(), artist: m[2]!.trim() } : { title: t.replace(SITE_SUFFIX, '').trim() };
}


/** `[코드][박]`이 모두 들어 있는 가장 깊은 요소(선형). 코드가 LIMITS.maxChords를 넘으면 'too-many' */
export function findSheetElement(root: HElement): HElement | null | 'too-many' {
  const { text, ranges } = textRanges(root);
  let first = -1;
  let last = -1;
  let count = 0;
  for (const m of text.matchAll(BEAT_PAIR_RE)) {
    if (!isChordToken(m[1]!)) continue;
    if (++count > LIMITS.maxChords) return 'too-many';
    if (first < 0) first = m.index!;
    last = m.index! + m[0].length;
  }
  if (first < 0) return null;
  let cur = root;
  for (;;) {
    const next = cur.kids.find((k): k is HElement => {
      if (!isElement(k)) return false;
      const r = ranges.get(k)!;
      return r[0] <= first && r[1] >= last;
    });
    if (!next) return cur;
    cur = next;
  }
}

function buildChordPro(meta: { title?: string; artist?: string; key?: string }, lines: string[]): string {
  const head: string[] = [];
  if (meta.title) head.push(`{title: ${directiveValue(meta.title)}}`);
  if (meta.artist) head.push(`{artist: ${directiveValue(meta.artist)}}`);
  if (meta.key) head.push(`{key: ${meta.key}}`);
  if (head.length) head.push('');
  return [...head, ...inlineLinesToChordPro(lines)].join('\n') + '\n';
}

function normKey(s: string | undefined): string | undefined {
  if (!s) return undefined;
  return parseKey(s)?.name;
}

function keyOf(text: string): string | undefined {
  return normKey(EASY_KEY_RE.exec(text)?.[1] ?? KEY_RE.exec(text)?.[1]);
}

function trimBlank(lines: string[]): string[] {
  const out = [...lines];
  while (out.length && out[0] === '') out.shift();
  while (out.length && out[out.length - 1] === '') out.pop();
  return out;
}

/**
 * @param tree payload.html을 메인 스레드에서 미리 나무로 바꾼 것(워커 경로). 없으면 html을 직접 해석(메인 스레드 전용)
 */
export function parseChordtool(payload: ImportPayload, tree?: HtmlTree): SiteParseResult {
  const warnings: string[] = [];
  const warn = (m: string) => warnings.push(m);
  const t0 = splitTitle(payload.title);
  const title0 = t0.title;
  if (payload.html === undefined && !tree) {
    const text = payload.text ?? '';
    if (countUnescapedOpen(text, LIMITS.maxChords * 2 + 1) > LIMITS.maxChords * 2) return fail('too-large', `코드 ${LIMITS.maxChords}개 초과`);
    const pairs = countBeatPairs(text, LIMITS.maxChords + 1);
    if (pairs > LIMITS.maxChords) return fail('too-large', `코드 ${LIMITS.maxChords}개 초과`);
    if (pairs === 0) return NO_SHEET_TEXT.test(text) ? fail('no-chords') : fail('no-sheet');
    const lines = capLines(text.replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim()), warn);
    const key = keyOf(text);
    const sheet = lines.filter((l) => l === '' || countBeatPairs(l) > 0);
    return { ok: true, format: 'chordtool-inline', warnings, chordpro: buildChordPro({ title: title0, artist: t0.artist, key }, trimBlank(sheet)) };
  }
  let t = tree;
  if (!t) {
    const r = htmlToTree(payload.html!);
    if ('ok' in r) return r;
    t = r;
  }
  const body = t.root;
  const sheetEl = findSheetElement(body);
  if (sheetEl === 'too-many') return fail('too-large', `코드 ${LIMITS.maxChords}개 초과`);
  if (!sheetEl) return NO_SHEET_TEXT.test(cleanText(body)) ? fail('no-chords') : fail('no-sheet');
  const title = title0 || cleanText(findAll(body, 'H1')[0]);
  const artist = findLabelValue(body, '가수') ?? t0.artist;
  const key = keyOf(cleanText(body)) ?? normKey(findLabelValue(body, '원키'));
  const lines = capLines(treeLines(sheetEl).map((l) => l.text.trim()), warn);
  if (lines.length > LIMITS.maxLines) return fail('too-large', `${LIMITS.maxLines}줄 초과`);
  return { ok: true, format: 'chordtool-inline', warnings, chordpro: buildChordPro({ title, artist, key }, trimBlank(lines)) };
}

export const chordtoolParser: SiteParser = {
  id: 'chordtool',
  match: (url) => url.hostname === 'chordtool.com' || url.hostname.endsWith('.chordtool.com'),
  parse: parseChordtool,
};
