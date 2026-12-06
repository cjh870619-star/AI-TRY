/**
 * 코드 이름 파싱·정규화·구성음.
 *
 * 지원 범위(11_plan 2.3): 근음 12개 × 성질 16종(장3화음 '' + 15종) + 선택적 /베이스.
 * 별칭(M7, Δ, °, +, ø, m7-5 등)은 표준 이름으로 정규화한다.
 * 숫자만 있는 문자열("4", "12")은 코드가 아니다 — 코드툴 `[C][4]`의 박 수 표기와 구분하기 위함.
 */

/** 장3화음('') + 11_plan의 15종 */
export type Quality =
  | ''
  | 'm'
  | '7'
  | 'm7'
  | 'maj7'
  | '6'
  | 'm6'
  | '9'
  | 'sus2'
  | 'sus4'
  | '7sus4'
  | 'dim'
  | 'dim7'
  | 'aug'
  | 'add9'
  | 'm7b5';

/** 11_plan 2.3에 적힌 15종(장3화음 제외), 문서 순서 그대로 */
export const EXTENDED_QUALITIES: readonly Quality[] = [
  'm', '7', 'm7', 'maj7', '6', 'm6', '9', 'sus2', 'sus4', '7sus4', 'dim', 'dim7', 'aug', 'add9', 'm7b5',
];

/** 사전에 쓰는 16종(장3화음 포함) */
export const QUALITIES: readonly Quality[] = ['', ...EXTENDED_QUALITIES];

/** 근음 기준 반음 간격. 순서 = [근음, 3음(또는 sus음), 5음, 그 밖] */
export const QUALITY_INTERVALS: Readonly<Record<Quality, readonly number[]>> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  '7': [0, 4, 7, 10],
  m7: [0, 3, 7, 10],
  maj7: [0, 4, 7, 11],
  '6': [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  '9': [0, 4, 7, 10, 2],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  '7sus4': [0, 5, 7, 10],
  dim: [0, 3, 6],
  dim7: [0, 3, 6, 9],
  aug: [0, 4, 8],
  add9: [0, 4, 7, 2],
  m7b5: [0, 3, 6, 10],
};

/** 3음이 있는 성질인가(sus 계열은 3음 없음) */
export function hasThird(q: Quality): boolean {
  return !(q === 'sus2' || q === 'sus4' || q === '7sus4');
}

/** 키 정보가 없을 때 쓰는 기본 표기(우쿨렐레 악보에서 흔한 표기) */
export const ROOT_NAMES_DEFAULT = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
export const ROOT_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
/** ♭ 표기. Cb·Fb 같은 이명 표기는 쓰지 않는다(읽기 쉬움 우선). */
export const ROOT_NAMES_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

export type Spelling = 'default' | 'sharp' | 'flat';

export function pcName(pc: number, spelling: Spelling = 'default'): string {
  const i = ((pc % 12) + 12) % 12;
  const table = spelling === 'sharp' ? ROOT_NAMES_SHARP : spelling === 'flat' ? ROOT_NAMES_FLAT : ROOT_NAMES_DEFAULT;
  return table[i]!;
}

export interface ChordName {
  /** 근음 피치 클래스 0(C)~11(B) */
  root: number;
  /** 입력에 쓰인 근음 표기(정규화: ♭→b, ♯→#) */
  rootName: string;
  quality: Quality;
  bass?: number;
  bassName?: string;
}

const LETTER_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** 'C', 'Bb', 'F#', 'E♭' → 피치 클래스와 정규 표기. 아니면 null */
export function parseNote(s: string): { pc: number; name: string } | null {
  const m = /^([A-G])([#b♯♭]?)$/.exec(s);
  if (!m) return null;
  const letter = m[1]!;
  const acc = m[2] === '♯' ? '#' : m[2] === '♭' ? 'b' : (m[2] ?? '');
  let pc = LETTER_PC[letter]!;
  if (acc === '#') pc += 1;
  if (acc === 'b') pc -= 1;
  return { pc: (pc + 12) % 12, name: letter + acc };
}

/** 성질 별칭 → 표준 성질. 대소문자 구분(M7 = maj7, m7 = 단7). */
const QUALITY_ALIASES: Record<string, Quality> = {
  '': '', M: '', maj: '', major: '',
  m: 'm', min: 'm', mi: 'm', '-': 'm', minor: 'm',
  '7': '7', dom7: '7',
  m7: 'm7', min7: 'm7', mi7: 'm7', '-7': 'm7',
  maj7: 'maj7', M7: 'maj7', Maj7: 'maj7', ma7: 'maj7', 'Δ': 'maj7', 'Δ7': 'maj7', '△': 'maj7', '△7': 'maj7',
  '6': '6', M6: '6', maj6: '6',
  m6: 'm6', min6: 'm6', '-6': 'm6',
  '9': '9', dom9: '9',
  sus2: 'sus2',
  sus4: 'sus4', sus: 'sus4',
  '7sus4': '7sus4', '7sus': '7sus4', sus47: '7sus4',
  dim: 'dim', '°': 'dim', o: 'dim', mb5: 'dim', 'm(b5)': 'dim',
  dim7: 'dim7', '°7': 'dim7', o7: 'dim7',
  aug: 'aug', '+': 'aug', '#5': 'aug', '(#5)': 'aug', '+5': 'aug',
  add9: 'add9', add2: 'add9', '(add9)': 'add9',
  m7b5: 'm7b5', 'm7-5': 'm7b5', 'm7(b5)': 'm7b5', 'm7(-5)': 'm7b5', 'ø': 'm7b5', 'ø7': 'm7b5', '-7b5': 'm7b5', min7b5: 'm7b5',
};

const MAX_CHORD_LEN = 24;

/** 코드 이름을 해석한다. 지원하지 않는 형식이면 null(예외 없음). */
export function parseChord(input: string): ChordName | null {
  if (typeof input !== 'string') return null;
  const s = input.trim().replace(/♭/g, 'b').replace(/♯/g, '#');
  if (s.length === 0 || s.length > MAX_CHORD_LEN) return null;
  const m = /^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/.exec(s);
  if (!m) return null;
  const root = parseNote(m[1]!);
  if (!root) return null;
  const suffix = m[2] ?? '';
  // 'C/' 처럼 슬래시만 남은 경우: 정규식에서 suffix에 '/'가 들어간다 → 거부
  if (suffix.includes('/')) return null;
  const quality = QUALITY_ALIASES[suffix];
  if (quality === undefined) return null;
  const out: ChordName = { root: root.pc, rootName: root.name, quality };
  if (m[3] !== undefined) {
    const bass = parseNote(m[3]);
    if (!bass) return null;
    out.bass = bass.pc;
    out.bassName = bass.name;
  }
  return out;
}

// 정규화 결과 기억(가져오기에서 같은 코드 이름을 수만 번 해석하므로). 크기 상한을 넘으면 비운다
const NAME_CACHE_MAX = 4096;
const nameCache = new Map<string, string | null>();

export function isChordToken(s: string): boolean {
  return normalizeChordName(s) !== null;
}

export interface FormatOptions {
  /** 지정하면 피치 클래스로 표기를 다시 고른다. 생략하면 입력 표기를 유지 */
  spelling?: Spelling;
  /** b/#를 ♭/♯로 출력(화면 표시용). ChordPro 저장은 ASCII 권장 */
  unicode?: boolean;
}

export function formatChord(c: ChordName, opts: FormatOptions = {}): string {
  const rootName = opts.spelling ? pcName(c.root, opts.spelling) : c.rootName;
  let s = rootName + c.quality;
  if (c.bass !== undefined) {
    const bassName = opts.spelling ? pcName(c.bass, opts.spelling) : (c.bassName ?? pcName(c.bass));
    s += '/' + bassName;
  }
  if (opts.unicode) s = toUnicodeAccidentals(s);
  return s;
}

/** 'Bbm7' → 'B♭m7'. 성질 안의 b5(m7b5)는 바꾸지 않는다. */
export function toUnicodeAccidentals(name: string): string {
  return name.replace(/(^|\/)([A-G])([#b])/g, (_all, pre: string, letter: string, acc: string) =>
    pre + letter + (acc === '#' ? '♯' : '♭'),
  );
}

/** 표준 이름으로 정규화. 해석 불가면 null */
export function normalizeChordName(s: string): string | null {
  if (typeof s !== 'string') return null;
  const hit = nameCache.get(s);
  if (hit !== undefined) return hit;
  const c = parseChord(s);
  const out = c ? formatChord(c) : null;
  if (s.length <= MAX_CHORD_LEN + 8) {
    if (nameCache.size >= NAME_CACHE_MAX) nameCache.clear();
    nameCache.set(s, out);
  }
  return out;
}

/** 구성음 피치 클래스(근음부터 QUALITY_INTERVALS 순서). 분수 코드 베이스는 포함하지 않음 */
export function chordTones(c: ChordName): number[] {
  return QUALITY_INTERVALS[c.quality].map((iv) => (c.root + iv) % 12);
}

/** 사전에 올리는 192개 이름(기본 표기 근음 12 × 성질 16) */
export function dictionaryChordNames(): string[] {
  const out: string[] = [];
  for (const r of ROOT_NAMES_DEFAULT) for (const q of QUALITIES) out.push(r + q);
  return out;
}
