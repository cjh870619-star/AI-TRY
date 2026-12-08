/**
 * 가져오기 파이프라인:
 *   수신(URL 해시 / 클립보드 / 추후 공유 확장) → normalizePayload → 사이트 판별(호스트) → 사이트 파서
 *   → (no-sheet·예외면) 범용 파서 → ChordPro 정리(박 합치기, 코드 이름 정규화, 미인식 코드 목록, 미리보기)
 * 모든 공개 함수는 예외를 던지지 않고 실패 사유({ok:false, code, message})를 돌려준다.
 *
 * 실행 위치(보안 검토 1차 중1·중2, 2차 N1 재작업):
 *   prepareImport  — 메인 스레드. 값 검증만(HTML은 해석하지 않음, DOMParser 미사용)
 *   importPrepared — HTML 토크나이저(html.ts)·해석 전부. Web Worker(worker.ts)에서 시간 제한과 함께 돈다(worker-client.ts)
 *   importPayload  — 위 둘을 이어 부르는 동기 함수(시험·워커 없는 환경용)
 */
import { normalizeChordName } from '../music/chordname';
import { getMeta, mapChords, parseChordPro, serializeChordPro, serializeLine } from '../music/chordpro';
import { parseGeneric, type GenericOptions } from './generic';
import { htmlToTree, type HtmlTree } from './html';
import { normalizePayload } from './payload';
import { defaultRegistry, detectSite, type SiteRegistry } from './registry';
import { countUnescapedOpen } from './text';
import { fail, LIMITS, type ImportFailure, type ImportPayload, type ImportResult, type SheetFormat, type SiteParseResult } from './types';

export * from './types';
export { normalizePayload, checkUrl } from './payload';
export { encodeImportHash, decodeImportHash, HASH_PREFIX } from './hash';
export { parseClipboardText } from './clipboard';
export { createRegistry, defaultRegistry, detectSite, type SiteRegistry } from './registry';
export { chordtoolParser, parseChordtool } from './sites/chordtool';
export { parseGeneric } from './generic';
export { htmlToTree, type HtmlTree, type HNode, type HElement } from './html';

export interface ImportOptions extends GenericOptions {
  registry?: SiteRegistry;
  /**
   * 5차: 개인 가져오기(사이트 전용 해석) 허용 여부. false면
   *  ① 주소가 레지스트리 사이트(코드툴)인 페이로드는 해석하지 않고 'personal-off'
   *  ② 주소가 없거나 다른 사이트여도 결과가 사이트 전용 형식(코드툴 `[코드][박]`)이면 'personal-off'
   *  범용 텍스트(ChordPro·[C] 인라인·가사 위 코드 줄·다른 사이트 <pre>·선택한 글)는 그대로 가져온다.
   * 생략하면 true(4차까지의 동작, 시험·도구용). 앱 화면은 설정값(기본 false)을 늘 명시해 넘긴다.
   */
  personal?: boolean;
}

/** 사이트 전용 형식(개인 가져오기를 켜야 받는 형식) */
const PERSONAL_FORMATS: ReadonlySet<SheetFormat> = new Set<SheetFormat>(['chordtool-inline']);

/** 페이로드 주소가 개인 가져오기 대상 사이트(레지스트리의 사이트 파서가 맡는 주소)인가 */
export function isPersonalSource(payload: Pick<ImportPayload, 'url'>, registry: SiteRegistry = defaultRegistry): boolean {
  return detectSite(registry, payload.url) !== undefined;
}

/** 워커로 보낼 값(검증된 페이로드). tree는 이미 만든 나무가 있을 때만(시험용) */
export interface PreparedImport {
  payload: ImportPayload;
  tree?: HtmlTree;
}

function finalize(r: SiteParseResult & { ok: true }, site: string): ImportResult {
  const tooMany = () => fail('too-large', `코드 ${LIMITS.maxChords}개 초과`);
  // 코드 표기 총수 상한을 해석 전에 싸게 확인(코드툴 [C][4]는 대괄호 2개라 2배까지 허용)
  if (countUnescapedOpen(r.chordpro, LIMITS.maxChords * 2) > LIMITS.maxChords * 2) return tooMany();
  const { doc, issues } = parseChordPro(r.chordpro, { maxLength: LIMITS.maxContentChars * 2 });
  const warnings = [...r.warnings, ...issues.slice(0, 50).map((i) => `${i.line}행: ${i.message}`)];
  if (issues.length > 50) warnings.push(`그 밖의 경고 ${issues.length - 50}개`);
  const unknown = new Set<string>();
  let known = 0;
  let total = 0;
  const out = mapChords(doc, (c) => {
    total++;
    const n = normalizeChordName(c);
    if (n === null) {
      unknown.add(c);
      return c;
    }
    known++;
    return n;
  });
  if (known === 0) return fail('no-chords');
  // 인식·미인식을 합한 코드 표기 수와 고유 미인식 수에 상한(2차 보안 검토 N3)
  if (total > LIMITS.maxChords) return tooMany();
  if (unknown.size > LIMITS.maxUnknownChords) return fail('too-large', `인식하지 못한 코드 ${LIMITS.maxUnknownChords}종 초과`);
  if (out.lines.length > LIMITS.maxLines) return fail('too-large', `${LIMITS.maxLines}줄 초과`);
  const m = getMeta(out);
  const meta: { title?: string; artist?: string; key?: string } = {};
  if (m.title) meta.title = m.title;
  if (m.artist) meta.artist = m.artist;
  if (m.key) meta.key = m.key;
  const preview = out.lines
    .filter((l) => l.kind === 'lyrics' && l.parts.some((p) => p.chord !== undefined))
    .slice(0, 8)
    .map((l) => serializeLine(l));
  return { ok: true, chordpro: serializeChordPro(out), site, format: r.format, meta, unknownChords: [...unknown].slice(0, LIMITS.unknownListMax), unknownTotal: unknown.size, warnings, preview };
}

/** (메인 스레드) 수신 값 검증만. HTML 해석은 하지 않는다 */
export function prepareImport(input: unknown): { ok: true; prepared: PreparedImport } | ImportFailure {
  try {
    const norm = normalizePayload(input);
    if (!norm.ok) return norm;
    if (norm.payload.html !== undefined && norm.payload.html.length > LIMITS.maxHtmlChars)
      return fail('too-large', `HTML ${LIMITS.maxHtmlChars}자 초과`);
    return { ok: true, prepared: { payload: norm.payload } };
  } catch (e) {
    return fail('parse-error', e instanceof Error ? e.message : undefined);
  }
}

/** (어디서나, 워커 포함) 준비된 값 → 악보 결과. DOM을 쓰지 않는다(HTML도 자체 토크나이저) */
export function importPrepared(prepared: PreparedImport, opts: ImportOptions = {}): ImportResult {
  try {
    const { payload } = prepared;
    let tree = prepared.tree;
    if (!tree && payload.html !== undefined) {
      const t = htmlToTree(payload.html);
      if ('ok' in t) return t;
      tree = t;
    }
    const reg = opts.registry ?? defaultRegistry;
    const personal = opts.personal !== false;
    const site = detectSite(reg, payload.url);
    // 개인 가져오기 꺼짐: 사이트 주소면 해석 자체를 하지 않는다(숨은 원본·화면 악보·선택 글 모두)
    if (site && !personal) return fail('personal-off');
    const warnings: string[] = [];
    if (site) {
      let r: SiteParseResult;
      try {
        r = site.parse(payload, tree);
      } catch (e) {
        r = fail('parse-error', e instanceof Error ? e.message : undefined);
      }
      if (r.ok) return finalize(r, site.id);
      if (r.code !== 'no-sheet' && r.code !== 'parse-error') return r;
      warnings.push(`${site.id} 파서 실패(${r.code}) → 범용 파서 사용`);
    }
    const g = parseGeneric(payload, opts, tree);
    if (!g.ok) return g;
    if (!personal && PERSONAL_FORMATS.has(g.format)) return fail('personal-off');
    return finalize({ ...g, warnings: [...warnings, ...g.warnings] }, 'generic');
  } catch (e) {
    return fail('parse-error', e instanceof Error ? e.message : undefined);
  }
}

/** 수신 페이로드(검증 전 값 그대로) → 악보 결과. 메인 스레드 동기 경로(앱 화면은 worker-client의 runImport 사용 권장) */
export function importPayload(input: unknown, opts: ImportOptions = {}): ImportResult {
  const p = prepareImport(input);
  if (!p.ok) return p;
  return importPrepared(p.prepared, opts);
}
