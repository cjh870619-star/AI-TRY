/** 악보 보기 계산(순수 함수): 조옮김 → (쉬운 코드) → 화면용 줄·코드 목록·쉬운 조 추천 */
import {
  bestShape, chordsOf, formatChord, getMeta, guessKey, parseChord, parseChordPro, recommendEasyKey,
  simplifyChord, transposeChordPro, transposeKey, mapChords, serializeChordPro, type ChordProMeta, type ChordShape,
} from '../music/index.ts';

export const TRANSPOSE_MIN = -6;
export const TRANSPOSE_MAX = 6;

export function clampTranspose(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(TRANSPOSE_MIN, Math.min(TRANSPOSE_MAX, Math.trunc(n)));
}

/** 화면 표기: Bbm7 → B♭m7. 해석 못 하면 그대로 */
export function displayChord(name: string): string {
  const c = parseChord(name);
  return c ? formatChord(c, { unicode: true }) : name;
}

export interface SheetChord {
  /** 최종 코드(조옮김·쉬운 코드 적용 후, ASCII) */
  name: string;
  display: string;
  /** 조옮김만 적용한 코드 */
  original: string;
  /** 쉬운 코드로 바뀜(점선 밑줄) */
  easy: boolean;
}

export type SheetLine =
  | { kind: 'section'; text: string }
  /** src = ChordPro 문서 lines 인덱스(반주 onPosition.lineIndex와 같은 기준) */
  | { kind: 'lyrics'; src: number; parts: { chord?: SheetChord; beats?: number; text: string }[] }
  | { kind: 'raw'; text: string }
  | { kind: 'empty' };

export interface SheetView {
  lines: SheetLine[];
  /** 곡에 나오는 코드(등장 순, 중복 제거)와 첫 운지(사전에 없으면 undefined) */
  chords: (SheetChord & { shape?: ChordShape })[];
  key: { from?: string; to?: string };
  /** 쉬운 조 추천(조옮김 값). 필요 없거나 이미 그 값이면 null */
  recommend: { shift: number; key?: string } | null;
  meta: ChordProMeta;
}

const SECTION_LABEL: Record<string, string> = { chorus: '후렴', verse: '절', bridge: '브리지', tab: '타브', grid: '마디표' };
const COMMENT_DIRECTIVES = new Set(['comment', 'comment_italic', 'comment_box', 'highlight']);

export function buildSheet(chordpro: string, view: { transpose: number; easy: boolean }): SheetView {
  const transpose = clampTranspose(view.transpose);
  const text = typeof chordpro === 'string' ? chordpro : '';
  const origDoc = parseChordPro(text).doc;
  const origMeta = getMeta(origDoc);
  const shifted = transposeChordPro(text, transpose);
  const { doc } = parseChordPro(shifted);
  const meta = getMeta(doc);

  const mk = (c: string): SheetChord => {
    const name = view.easy ? simplifyChord(c).name : c;
    return { name, display: displayChord(name), original: c, easy: name !== c };
  };

  const lines: SheetLine[] = [];
  doc.lines.forEach((l, src) => {
    if (l.kind === 'directive') {
      if (COMMENT_DIRECTIVES.has(l.name) && l.value) lines.push({ kind: 'section', text: l.value });
      else if (l.name.startsWith('start_of_')) {
        const s = l.name.slice('start_of_'.length);
        lines.push({ kind: 'section', text: l.value || SECTION_LABEL[s] || s });
      }
    } else if (l.kind === 'lyrics') {
      lines.push({
        kind: 'lyrics',
        src,
        parts: l.parts.map((p) => {
          const o: { chord?: SheetChord; beats?: number; text: string } = { text: p.text };
          if (p.chord !== undefined) o.chord = mk(p.chord);
          if (p.beats !== undefined) o.beats = p.beats;
          return o;
        }),
      });
    } else if (l.kind === 'raw') lines.push({ kind: 'raw', text: l.text });
    else if (l.kind === 'empty') lines.push({ kind: 'empty' });
  });

  const seen = new Set<string>();
  const chords: SheetView['chords'] = [];
  for (const c of chordsOf(doc)) {
    const sc = mk(c);
    if (seen.has(sc.name)) continue;
    seen.add(sc.name);
    const shape = bestShape(sc.name);
    chords.push(shape ? { ...sc, shape } : sc);
  }

  // 쉬운 조 추천: 원래 조 기준 반음 이동량 = 조옮김 값
  let recommend: SheetView['recommend'] = null;
  const baseChords = chordsOf(origDoc).map((c) => (view.easy ? simplifyChord(c).name : c));
  if (baseChords.length) {
    const rec = recommendEasyKey(baseChords);
    if (rec.needed && rec.shift !== transpose) {
      const k = origMeta.key ?? guessKey(baseChords);
      recommend = k ? { shift: rec.shift, key: transposeKey(k, rec.shift) } : { shift: rec.shift };
    }
  }

  const from = origMeta.key ?? guessKey(chordsOf(origDoc));
  const key: SheetView['key'] = {};
  if (from) { key.from = from; key.to = transpose ? transposeKey(from, transpose) : from; }
  return { lines, chords, key, recommend, meta };
}

/** 반주 등에 넘길 최종 ChordPro(조옮김 + 쉬운 코드 반영) */
export function finalChordPro(chordpro: string, view: { transpose: number; easy: boolean }): string {
  const shifted = transposeChordPro(chordpro, clampTranspose(view.transpose));
  if (!view.easy) return shifted;
  return serializeChordPro(mapChords(parseChordPro(shifted).doc, (c) => simplifyChord(c).name));
}
