/**
 * P4-2 스트로크 패턴 6종과 박자표 규칙.
 *
 * 시간 단위: 틱(PPQ = 박당 48틱, 정수). 8분·셋잇단·16분을 모두 정수 틱으로 나타낼 수 있다.
 * 박(beat) 단위: 4/4·3/4 = 4분음표, 6/8 = 8분음표(한 마디 6박). BPM도 이 박 기준이다(가정, 17_dev_E.md).
 */
export type TimeSig = '4/4' | '3/4' | '6/8';
export type StrokeDir = 'down' | 'up';

/** 박당 틱 수 */
export const PPQ = 48;

export interface StrumStep {
  /** 마디 시작부터의 틱 */
  tick: number;
  dir: StrokeDir;
  /** 강세(마디 첫 박 등) */
  accent: boolean;
}

export interface StrumPattern {
  id: string;
  /** 화면 표시 이름 */
  name: string;
  /** 화살표 표기(예: '↓ ↓↑ ↑↓↑') — 색이 아니라 모양으로 구분 */
  arrows: string;
  timeSig: TimeSig;
  steps: StrumStep[];
}

export const TEMPO_MIN = 40;
export const TEMPO_MAX = 200;
export const TEMPO_STEP = 5;
/** 업 스트로크 감쇠(dB) */
export const UP_GAIN_DB = -3;
/** 강세 없는 다운 스트로크 감쇠(dB) */
export const WEAK_GAIN_DB = -2;

export function beatsPerBar(ts: TimeSig): number {
  return ts === '4/4' ? 4 : ts === '3/4' ? 3 : 6;
}

/** 'D-DU-UDU' 같은 칸 표기 → 단계. per = 칸당 박 수 */
function steps(cells: string, perCell: number, accents: number[] = [0]): StrumStep[] {
  const out: StrumStep[] = [];
  [...cells].forEach((c, i) => {
    if (c === '-') return;
    out.push({ tick: Math.round(i * perCell * PPQ), dir: c === 'D' ? 'down' : 'up', accent: accents.includes(i) });
  });
  return out;
}

/** id는 악보 화면 표시(src/ui/strum.ts: basic44·down44·waltz34·six8)와 같게 맞췄다. du44·waltz34-down은 반주 전용 추가 */
export const PATTERNS: readonly StrumPattern[] = [
  { id: 'down44', name: '4박 다운', arrows: '↓ ↓ ↓ ↓', timeSig: '4/4', steps: steps('DDDD', 1) },
  { id: 'basic44', name: '기본 8비트', arrows: '↓ ↓↑ ↑↓↑', timeSig: '4/4', steps: steps('D-DU-UDU', 0.5) },
  { id: 'du44', name: '8비트 다운업', arrows: '↓↑↓↑↓↑↓↑', timeSig: '4/4', steps: steps('DUDUDUDU', 0.5, [0, 4]) },
  { id: 'waltz34-down', name: '왈츠 다운', arrows: '↓ ↓ ↓', timeSig: '3/4', steps: steps('DDD', 1) },
  { id: 'waltz34', name: '왈츠 다운업', arrows: '↓ ↓↑ ↓↑', timeSig: '3/4', steps: steps('D-DUDU', 0.5) },
  { id: 'six8', name: '6/8 기본', arrows: '↓ ↑ ↓ ↑', timeSig: '6/8', steps: steps('D-UD-U', 1, [0, 3]) },
];

const DEFAULTS: Record<TimeSig, string> = { '4/4': 'basic44', '3/4': 'waltz34', '6/8': 'six8' };

export function defaultPatternId(ts: TimeSig): string {
  return DEFAULTS[ts];
}

export function patternsFor(ts: TimeSig): StrumPattern[] {
  return PATTERNS.filter((p) => p.timeSig === ts);
}

/** id로 찾되, 박자표가 다르거나 없으면 그 박자표의 기본 패턴 */
export function getPattern(id: string | undefined, ts: TimeSig): StrumPattern {
  const p = PATTERNS.find((x) => x.id === id && x.timeSig === ts);
  return p ?? PATTERNS.find((x) => x.id === DEFAULTS[ts])!;
}

/** 스트로크 줄 간격(ms): 40 BPM 20ms → 200 BPM 8ms 선형(템포가 빠를수록 촘촘) */
export function strokeSpreadMs(bpm: number): number {
  const b = Math.min(TEMPO_MAX, Math.max(TEMPO_MIN, bpm));
  return 20 - ((b - TEMPO_MIN) * 12) / (TEMPO_MAX - TEMPO_MIN);
}

export function clampTempo(bpm: number): number {
  if (!Number.isFinite(bpm)) return 100;
  return Math.min(TEMPO_MAX, Math.max(TEMPO_MIN, Math.round(bpm)));
}

export function dbToGain(db: number): number {
  return 10 ** (db / 20);
}
