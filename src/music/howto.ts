/**
 * 코드 잡는 법(손가락 설명) 자동 생성 — 개발팀 G(U2).
 *
 * 입력: 코드 이름 + ChordShape(frets·fingers·barre·baseFret) + 튜닝.
 * 출력: 단계별 문장(운지 데이터만으로 만든다 — 그림과 어긋날 수 없게), 잡기 팁, 구성음(근음 표시), 줄별 음, 난이도.
 * 문장 규칙(test/unit/howto.test.ts가 문장을 해석해 운지 데이터와 대조한다):
 *   자리   "손을 {base}프렛 위치로 옮깁니다(그림 왼쪽 ‘{base}fr’이 맨 위 칸)."  (baseFret > 1일 때 첫 문장, 설계 6.2)
 *   바레   "검지(1)를 {f}프렛에 눕혀 {줄}부터 {줄}까지 한꺼번에 누릅니다(바레)."
 *   누름   "{손가락}({n})로 {줄} {f}프렛을 누릅니다."   (손가락 번호 순)
 *   개방현 "{줄}·{줄}은 누르지 않고 그대로 울립니다." / "네 줄 모두 누르지 않고 그대로 울립니다."
 *   뮤트   "{줄}은 치지 않거나 손가락으로 살짝 닿아 소리를 막습니다(뮤트)."
 *   마무리 "네 줄을 위에서 아래로 한 번 쳐 봅니다." / "울리는 줄만 위에서 아래로 한 번 쳐 봅니다."
 * 줄 표기: 'G줄(4번)' — 인덱스 0 = 4번 줄(G) → 3 = 1번 줄(A). 문장은 튜닝과 무관하고, 구성음·줄별 음(옥타브)만 튜닝을 따른다.
 */
import { parseChord, pcName, QUALITY_INTERVALS, type Quality } from './chordname';
import { TUNINGS, type ChordShape, type Tuning } from './shapes';

/** 처음 배우는 순서의 기초 코드 20개(쉬운 개방 코드 → 바레·넓은 운지) */
export const BASIC_CHORDS = [
  'C', 'Am', 'F', 'G7', 'C7', 'Am7', 'A7', 'G', 'Dm', 'Em',
  'A', 'Cmaj7', 'Dm7', 'D', 'D7', 'E7', 'Fm', 'Bm', 'Bb', 'E',
] as const;

export const STRING_LABELS = ['G줄(4번)', 'C줄(3번)', 'E줄(2번)', 'A줄(1번)'] as const;
/** 1~4 = 검지·중지·약지·새끼(0은 비움) */
export const FINGER_NAMES = ['', '검지', '중지', '약지', '새끼'] as const;
export const DIFFICULTY_LABELS = ['', '아주 쉬움', '쉬움', '보통', '어려움', '아주 어려움'] as const;

export interface ToneInfo {
  /** 음이름(코드 철자 기준, 예: E 코드의 G#) */
  name: string;
  pc: number;
  /** 근음·3음·5음·7음·6음·9음·4음·2음 */
  role: string;
  isRoot: boolean;
}

export interface StringNote extends ToneInfo {
  string: number;
  /** 옥타브 포함 음(예: G3, C5) */
  note: string;
  midi: number;
}

export interface ChordHowTo {
  name: string;
  tuning: Tuning;
  steps: string[];
  tips: string[];
  /** 구성음(근음부터) */
  tones: ToneInfo[];
  /** 줄별 실제 음(뮤트는 null) */
  notes: (StringNote | null)[];
  /** 가장 낮은 음(로우G면 G줄이 되는 경우가 많음) */
  lowest: { string: number; note: string; role: string; isRoot: boolean } | null;
  /** 이 운지에서 울리지 않는 구성음 */
  missing: ToneInfo[];
  /** 구성음 한 줄 설명 */
  toneSummary: string;
  difficulty: number;
  difficultyLabel: string;
}

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];

/** 반음 간격 → [도수(1~7), 역할] */
function degreeOf(iv: number, q: Quality): [number, string] {
  switch (iv) {
    case 0: return [1, '근음'];
    case 2: return q === 'sus2' ? [2, '2음'] : [2, '9음'];
    case 3: case 4: return [3, '3음'];
    case 5: return [4, '4음'];
    case 6: case 7: case 8: return [5, '5음'];
    case 9: return q === 'dim7' ? [7, '7음'] : [6, '6음'];
    default: return [7, '7음'];
  }
}

/** 근음 철자와 도수로 음이름 철자(겹올림·겹내림이 생기면 기본 표기) */
function spell(rootName: string, rootPc: number, iv: number, q: Quality): string {
  const pc = (rootPc + iv) % 12;
  const [deg] = degreeOf(iv, q);
  const li = (LETTERS.indexOf(rootName[0]!) + deg - 1) % 7;
  const diff = (((pc - LETTER_PC[li]!) % 12) + 12) % 12;
  const acc = diff === 0 ? '' : diff === 1 ? '#' : diff === 11 ? 'b' : null;
  return acc === null ? pcName(pc) : LETTERS[li]! + acc;
}

function octaveName(name: string, midi: number): string {
  const acc = name.endsWith('#') ? 1 : name.endsWith('b') ? -1 : 0;
  return `${name}${Math.floor((midi - acc) / 12) - 1}`;
}

const joinStrings = (idx: number[]) => idx.map((i) => STRING_LABELS[i]).join('·');

export function chordHowTo(name: string, shape: Pick<ChordShape, 'frets' | 'fingers' | 'barre' | 'baseFret' | 'difficulty'>, tuning: Tuning): ChordHowTo {
  const c = parseChord(name);
  const { frets, fingers, barre } = shape;
  const steps: string[] = [];
  const tips: string[] = [];

  // ---------- 단계별 문장 ----------
  const inBarre = (i: number) => !!barre && i >= barre.from && i <= barre.to && frets[i] === barre.fret;
  if (shape.baseFret > 1) steps.push(`손을 ${shape.baseFret}프렛 위치로 옮깁니다(그림 왼쪽 ‘${shape.baseFret}fr’이 맨 위 칸).`);
  if (barre) steps.push(`검지(1)를 ${barre.fret}프렛에 눕혀 ${STRING_LABELS[barre.from]}부터 ${STRING_LABELS[barre.to]}까지 한꺼번에 누릅니다(바레).`);
  const pressed = [0, 1, 2, 3].filter((i) => frets[i]! > 0 && !inBarre(i));
  pressed.sort((a, b) => fingers[a]! - fingers[b]! || a - b);
  for (const i of pressed) {
    const f = fingers[i]!;
    steps.push(`${FINGER_NAMES[f] ?? '손가락'}(${f})로 ${STRING_LABELS[i]} ${frets[i]}프렛을 누릅니다.`);
  }
  const open = [0, 1, 2, 3].filter((i) => frets[i] === 0);
  const muted = [0, 1, 2, 3].filter((i) => frets[i]! < 0);
  if (open.length === 4) steps.push('네 줄 모두 누르지 않고 그대로 울립니다.');
  else if (open.length) steps.push(`${joinStrings(open)}은 누르지 않고 그대로 울립니다.`);
  if (muted.length) steps.push(`${joinStrings(muted)}은 치지 않거나 손가락으로 살짝 닿아 소리를 막습니다(뮤트).`);
  steps.push(muted.length ? '울리는 줄만 위에서 아래로 한 번 쳐 봅니다.' : '네 줄을 위에서 아래로 한 번 쳐 봅니다.');

  // ---------- 팁(운지 데이터로 판단할 수 있는 것만) ----------
  const fretted = [0, 1, 2, 3].filter((i) => frets[i]! > 0);
  if (fretted.length === 0) tips.push('왼손으로 누를 곳이 없습니다. 줄에 손이 닿지 않게 왼손을 살짝 띄웁니다.');
  else tips.push('프렛 철사 바로 뒤(몸통 쪽)를 누르면 적은 힘으로 깨끗하게 울립니다.');
  if (barre) tips.push('바레: 검지를 곧게 펴 프렛 바로 뒤에 붙이고, 손가락 옆면(엄지 쪽)으로 누르면 힘이 덜 듭니다. 줄마다 하나씩 쳐서 막힌 줄이 없는지 확인합니다.');
  // 같은 프렛(바레 아님): 이웃한 줄끼리는 '나란히', 사이에 개방현이 끼면 그 줄을 막지 않게(검수 중5)
  const sameFretTips: string[] = [];
  const guardedOpen = new Set<number>();
  const byFret = new Map<number, number[]>();
  for (const i of pressed) byFret.set(frets[i]!, [...(byFret.get(frets[i]!) ?? []), i]);
  const fname = (list: number[]) => list.map((i) => FINGER_NAMES[fingers[i]!]).join('·');
  for (const [f, list0] of byFret) {
    const list = [...list0].sort((a, b) => a - b);
    // 이웃 줄 묶음
    let run: number[] = [list[0]!];
    const runs: number[][] = [];
    for (let k = 1; k < list.length; k++) {
      if (list[k]! - list[k - 1]! === 1) run.push(list[k]!);
      else { runs.push(run); run = [list[k]!]; }
    }
    runs.push(run);
    for (const r of runs) if (r.length >= 2) sameFretTips.push(`${fname(r)}가 같은 ${f}프렛에 나란히 놓입니다. 손가락을 비스듬히 모아 서로 부딪치지 않게 합니다.`);
    // 이웃하지 않은 두 손가락 사이가 모두 개방현이면 그 줄을 막지 않게
    for (let k = 1; k < list.length; k++) {
      const a = list[k - 1]!, b = list[k]!;
      if (b - a < 2) continue;
      const between = [0, 1, 2, 3].filter((i) => i > a && i < b);
      if (between.every((i) => frets[i] === 0)) {
        between.forEach((i) => guardedOpen.add(i));
        sameFretTips.push(`${fname([a, b])}가 같은 ${f}프렛을 누르지만 사이의 ${joinStrings(between)}은 울려야 하니 손가락 끝을 세워 닿지 않게 합니다.`);
      }
    }
  }
  const nearOpen = open.filter((i) => !guardedOpen.has(i) && fretted.some((j) => Math.abs(i - j) === 1));
  if (nearOpen.length && fretted.length) tips.push(`${joinStrings(nearOpen)}이 손가락에 닿아 막히지 않도록 손가락 끝을 세워 누릅니다.`);
  tips.push(...sameFretTips);
  if (fretted.length) {
    const span = Math.max(...fretted.map((i) => frets[i]!)) - Math.min(...fretted.map((i) => frets[i]!));
    if (span >= 3) tips.push('손가락을 넓게 벌려야 하는 운지입니다. 엄지를 넥 뒤 가운데로 내리면 벌리기 쉽습니다.');
  }
  if (muted.length) tips.push('뮤트할 줄은 옆 손가락의 살을 가볍게 대어 소리가 나지 않게 합니다.');

  // ---------- 구성음 ----------
  const tones: ToneInfo[] = [];
  const notes: (StringNote | null)[] = [null, null, null, null];
  const toneByPc = new Map<number, ToneInfo>();
  if (c) {
    QUALITY_INTERVALS[c.quality].forEach((iv) => {
      const t: ToneInfo = { name: spell(c.rootName, c.root, iv, c.quality), pc: (c.root + iv) % 12, role: degreeOf(iv, c.quality)[1], isRoot: iv === 0 };
      tones.push(t);
      toneByPc.set(t.pc, t);
    });
  }
  const open0 = TUNINGS[tuning];
  frets.forEach((f, i) => {
    if (f < 0) return;
    const midi = open0[i]! + f;
    const t = toneByPc.get(midi % 12) ?? { name: pcName(midi % 12), pc: midi % 12, role: '구성음 밖', isRoot: false };
    notes[i] = { ...t, string: i, midi, note: octaveName(t.name, midi) };
  });
  const sounding = notes.filter((n): n is StringNote => n !== null);
  const low = sounding.length ? sounding.reduce((a, b) => (b.midi < a.midi ? b : a)) : null;
  const lowest = low ? { string: low.string, note: low.note, role: low.role, isRoot: low.isRoot } : null;
  const soundPcs = new Set(sounding.map((n) => n.pc));
  const missing = tones.filter((t) => !soundPcs.has(t.pc));

  let toneSummary = tones.length ? `구성음: ${tones.map((t) => `${t.name}(${t.role})`).join('·')}.` : '';
  if (lowest) {
    toneSummary += ` 가장 낮은 음은 ${STRING_LABELS[lowest.string]}의 ${lowest.note}(${lowest.role})입니다.`;
    if (tuning === 'lowG' && lowest.string === 0) toneSummary += ' 로우G라서 G줄이 가장 낮은 음을 냅니다.';
  }
  if (missing.length) {
    const opt = missing.every((t) => t.role === '5음') && tones.length >= 4;
    toneSummary += ` 이 운지에는 ${missing.map((t) => `${t.name}(${t.role})`).join('·')}이 없습니다${opt ? '(네 음 코드는 5음을 빼도 됩니다)' : ''}.`;
  }

  const difficulty = shape.difficulty;
  return {
    name, tuning, steps, tips, tones, notes, lowest, missing, toneSummary: toneSummary.trim(),
    difficulty, difficultyLabel: DIFFICULTY_LABELS[difficulty] ?? '',
  };
}
