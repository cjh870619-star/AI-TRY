/** 악보 보기 계산(순수 함수): 조옮김 → (쉬운 코드) → 화면용 줄·코드 목록·쉬운 조 추천 */
import {
  bestShape, chordsOf, formatChord, getMeta, guessKey, parseChord, parseChordPro, recommendEasyKey,
  simplifyChord, transposeChordPro, transposeKey, mapChords, serializeChordPro, type ChordProMeta, type ChordShape,
} from '../music/index.ts';
import type { Song } from '../store/types.ts';
import { buildArrangement } from '../accomp/arrangement.ts';
import { PPQ, type TimeSig } from '../accomp/patterns.ts';
import { normalizeRange } from '../practice/range.ts';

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

// ---------------- 구간 반복(4차 U4) ----------------
/** [시작 마디, 끝 마디](1부터, 끝 포함) */
export type ViewRange = [number, number];
/**
 * 곡별 보기 설정 + 구간. store/types.ts의 Song['view']는 PM 확정 형식이라 바꾸지 않고,
 * 같은 저장 경로(App.changeView → 기본곡은 setSetting('view:<id>'), 가져온 곡은 putSong)에 range를 함께 넣는다.
 */
export type SongViewState = Song['view'] & { range?: ViewRange };

export interface SheetBars {
  barCount: number;
  /** 마디(1부터)와 그 마디에서 시작하는 코드(화면 표기). 시작하는 코드가 없으면 울리고 있는 코드 */
  bars: { n: number; chords: string[] }[];
  /** `${줄 인덱스}:${부분 인덱스}` → 그 코드가 시작하는 마디들, 걸쳐 있는 마디들(후렴 반복이면 여러 개) */
  parts: Map<string, { starts: number[]; covers: number[] }>;
}

/** 최종 ChordPro(조옮김·쉬운 코드 반영)로 반주·연습과 같은 마디 번호를 만든다(같은 buildArrangement 사용) */
export function sheetBars(finalCp: string, timeSig: TimeSig): SheetBars {
  const arr = buildArrangement(finalCp, { timeSig });
  const bt = arr.beatsPerBar * PPQ;
  const bars: SheetBars['bars'] = Array.from({ length: arr.barCount }, (_, i) => ({ n: i + 1, chords: [] }));
  const parts: SheetBars['parts'] = new Map();
  const label = (s: { chord: string | null; source: string }) => (s.chord ? displayChord(s.chord) : s.source);
  for (const s of arr.slots) {
    const first = Math.floor(s.startTick / bt);
    const last = Math.floor((s.startTick + Math.max(1, s.ticks) - 1) / bt);
    const lb = label(s);
    const list = bars[first]!.chords;
    if (list[list.length - 1] !== lb) list.push(lb);
    for (let b = first + 1; b <= last && b < bars.length; b++) if (!bars[b]!.chords.length) bars[b]!.chords.push(label(s));
    const key = `${s.lineIndex}:${s.partIndex}`;
    const p = parts.get(key) ?? { starts: [], covers: [] };
    if (!p.starts.includes(first + 1)) p.starts.push(first + 1);
    for (let b = first; b <= last; b++) if (!p.covers.includes(b + 1)) p.covers.push(b + 1);
    parts.set(key, p);
  }
  return { barCount: arr.barCount, bars, parts };
}

/** 마디 탭: 시작이 없으면 시작으로 잡고(저장 안 함), 있으면 끝으로 구간 확정 */
export function tapBar(pending: number | null, bar: number): { pending: number | null; range: ViewRange | null } {
  if (pending === null) return { pending: bar, range: null };
  return { pending: null, range: [Math.min(pending, bar), Math.max(pending, bar)] };
}

export function withRange(view: SongViewState, range: ViewRange | null): SongViewState {
  const { range: _old, ...rest } = view;
  return range ? { ...rest, range: [range[0], range[1]] } : rest;
}

/** 저장된 구간(곡 마디 수 안으로 맞춤). 없거나 잘못되면 null */
export function viewRange(view: Song['view'], barCount: number): ViewRange | null {
  return normalizeRange((view as SongViewState).range, barCount);
}
