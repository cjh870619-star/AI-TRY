/**
 * 조옮김과 표기 규칙.
 *
 * 표기 규칙(11_plan 1.4 "조표에 맞춘 ♯/♭"):
 *  - 대상 조가 ♭ 조(F, Bb, Eb, Ab, Db / Dm, Gm, Cm, Fm, Bbm, Ebm)이면 ♭ 표기(C Db D Eb E F Gb G Ab A Bb B)
 *  - ♯ 조(G, D, A, E, B, F# / Em, Bm, F#m, C#m, G#m, D#m)이면 ♯ 표기(C C# D D# E F F# G G# A A# B)
 *  - C·Am·조 정보 없음이면 기본 표기(C C# D Eb E F F# G Ab A Bb B)
 *  - 조 이름 자체는 KEY_MAJOR / KEY_MINOR 표를 쓴다(6반음 떨어진 조는 F#, Ebm).
 *  - 0·±12 반음 이동은 입력을 그대로 돌려준다(+12 = 원본).
 */
import { formatChord, parseChord, parseNote, pcName, type Spelling, type ChordName } from './chordname';
import { parseChordPro, serializeChordPro, mapChords, getMeta, setDirective, chordsOf } from './chordpro';

export const KEY_MAJOR = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
export const KEY_MINOR = ['Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm'] as const;

const FLAT_MAJOR = new Set([5, 10, 3, 8, 1, 6]); // F Bb Eb Ab Db (Gb는 이름이 F#이면 ♯ 처리)
const SHARP_MAJOR = new Set([7, 2, 9, 4, 11]); // G D A E B (+F#은 아래에서 이름으로)
const FLAT_MINOR = new Set([2, 7, 0, 5, 10, 3]); // Dm Gm Cm Fm Bbm Ebm
const SHARP_MINOR = new Set([4, 11, 6, 1, 8]); // Em Bm F#m C#m G#m

export interface ParsedKey {
  pc: number;
  minor: boolean;
  name: string;
}

/** 'C', 'Am', 'F#m', 'Bb', 'E♭m' 등. 해석 불가면 null */
export function parseKey(key: string): ParsedKey | null {
  if (typeof key !== 'string') return null;
  const s = key.trim().replace(/♭/g, 'b').replace(/♯/g, '#');
  const m = /^([A-G][#b]?)(m|min|minor)?$/.exec(s);
  if (!m) return null;
  const n = parseNote(m[1]!);
  if (!n) return null;
  return { pc: n.pc, minor: m[2] !== undefined, name: n.name + (m[2] ? 'm' : '') };
}

/** 조의 표기 방식. 이름에 #/b가 있으면 그 기호를 따르고, 없으면 조표 기준 */
export function keySpelling(key: string): Spelling {
  const k = parseKey(key);
  if (!k) return 'default';
  if (k.name.includes('#')) return 'sharp';
  if (/^[A-G]b/.test(k.name)) return 'flat';
  if (k.minor) {
    if (FLAT_MINOR.has(k.pc)) return 'flat';
    if (SHARP_MINOR.has(k.pc)) return 'sharp';
    return 'default';
  }
  if (FLAT_MAJOR.has(k.pc)) return 'flat';
  if (SHARP_MAJOR.has(k.pc)) return 'sharp';
  return 'default';
}

const mod12 = (n: number) => ((n % 12) + 12) % 12;

export function transposeKey(key: string, semitones: number): string {
  const k = parseKey(key);
  if (!k) return key;
  if (mod12(semitones) === 0) return key;
  const pc = mod12(k.pc + semitones);
  return k.minor ? KEY_MINOR[pc]! : KEY_MAJOR[pc]!;
}

export interface TransposeOptions {
  /** 옮긴 뒤의 조(표기 결정용). 생략하면 기본 표기 */
  key?: string;
}

export function transposeParsed(c: ChordName, semitones: number, spelling: Spelling): ChordName {
  const root = mod12(c.root + semitones);
  const out: ChordName = { root, rootName: pcName(root, spelling), quality: c.quality };
  if (c.bass !== undefined) {
    out.bass = mod12(c.bass + semitones);
    out.bassName = pcName(out.bass, spelling);
  }
  return out;
}

/** 코드 하나를 옮긴다. 해석 불가 코드(N.C. 등)는 그대로 돌려준다 */
export function transposeChord(name: string, semitones: number, opts: TransposeOptions = {}): string {
  if (!Number.isFinite(semitones) || mod12(Math.trunc(semitones)) === 0) return name;
  const c = parseChord(name);
  if (!c) return name;
  const spelling = opts.key ? keySpelling(opts.key) : 'default';
  return formatChord(transposeParsed(c, Math.trunc(semitones), spelling));
}

/** 코드 목록에서 조를 추정한다(첫 코드 기준, 단조 계열이면 단조) */
export function guessKey(chords: readonly string[]): string | undefined {
  for (const name of chords) {
    const c = parseChord(name);
    if (!c) continue;
    const minor = c.quality === 'm' || c.quality === 'm7' || c.quality === 'm6' || c.quality === 'm7b5';
    return minor ? KEY_MINOR[c.root]! : KEY_MAJOR[c.root]!;
  }
  return undefined;
}

/**
 * ChordPro 문서 전체를 옮긴다. {key}가 있으면 갱신하고, 없으면 첫 코드로 조를 추정해 표기만 결정한다.
 * 가사·박 정보·지시어는 그대로 둔다.
 */
export function transposeChordPro(text: string, semitones: number): string {
  if (!Number.isFinite(semitones) || mod12(Math.trunc(semitones)) === 0) return text;
  const n = Math.trunc(semitones);
  const { doc } = parseChordPro(text);
  const meta = getMeta(doc);
  const srcKey = meta.key ?? guessKey(chordsOf(doc));
  const dstKey = srcKey ? transposeKey(srcKey, n) : undefined;
  const out = mapChords(doc, (ch) => transposeChord(ch, n, dstKey ? { key: dstKey } : {}));
  if (meta.key && dstKey) setDirective(out, 'key', dstKey);
  return serializeChordPro(out);
}
