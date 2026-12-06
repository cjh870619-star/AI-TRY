/** 연습 평가 화면용 순수 계산(Node 시험 가능): 박 이벤트, 요약, 마디별 판정, 저장 형식, 검증 지시 세트 */
import { buildArrangement } from '../accomp/arrangement.ts';
import { PPQ, TEMPO_MIN, type TimeSig } from '../accomp/patterns.ts';
import { bestShape } from '../music/index.ts';
import type { Judgment, SongEvent, Tuning } from '../dsp/eval/index.ts';
import type { PracticeSession } from '../store/types.ts';

export interface PracticePlan {
  events: SongEvent[];
  /** events[i]가 속한 ChordPro 줄 인덱스(현재 가사 줄 표시용) */
  lineOf: number[];
  beatsPerBar: number;
  barCount: number;
  /** fromBar로 잘라낸 앞부분 박 수(절대 박 = beat + offsetBeats) */
  offsetBeats: number;
}

/** PM 결정: 이 빠르기를 넘으면 코드·줄 판정을 끄고 박자만 판정(분석 창이 짧아 판정 정확도가 떨어짐, QA 지적 7·8) */
export const CHORD_JUDGE_MAX_BPM = 120;
export const timingOnlyAt = (bpm: number) => bpm > CHORD_JUDGE_MAX_BPM;

/** 박마다 다운 스트로크 1회를 기대한다. 사전에 없는 코드·쉼, timingOnly면 박자만 판정(judgeChord false) */
export function buildPracticeEvents(chordpro: string, timeSig: TimeSig, fromBar = 0, opts: { timingOnly?: boolean } = {}): PracticePlan {
  const arr = buildArrangement(chordpro, { timeSig });
  const bpb = arr.beatsPerBar;
  const all: { ev: SongEvent; line: number }[] = [];
  for (const s of arr.slots) {
    const start = s.startTick / PPQ;
    const n = Math.max(1, Math.round(s.ticks / PPQ));
    const shape = s.chord ? bestShape(s.chord) : undefined;
    for (let k = 0; k < n; k++) {
      const beat = start + k;
      const ev: SongEvent = { beat, chord: s.chord ?? s.source, bar: Math.floor(beat / bpb) };
      if (shape) ev.frets = [...shape.frets];
      if (!shape || opts.timingOnly) ev.judgeChord = false;
      all.push({ ev, line: s.lineIndex });
    }
  }
  const offsetBeats = Math.max(0, fromBar) * bpb;
  const kept = all.filter((x) => x.ev.beat >= offsetBeats);
  return {
    events: kept.map((x) => ({ ...x.ev, beat: x.ev.beat - offsetBeats })),
    lineOf: kept.map((x) => x.line),
    beatsPerBar: bpb,
    barCount: arr.barCount,
    offsetBeats,
  };
}

export function bpmRange(songBpm: number): { min: number; max: number; def: number } {
  const max = Math.max(TEMPO_MIN, Math.round(songBpm));
  return { min: Math.max(TEMPO_MIN, Math.round(songBpm * 0.5)), max, def: Math.max(TEMPO_MIN, Math.round(songBpm * 0.75)) };
}

export interface WeakString { stringIdx: number; count: number; medium: number }
export interface JudgmentSummary {
  chord: { match: number; mismatch: number; uncertain: number; rate: number | null };
  timing: { ok: number; early: number; late: number; missed: number; rate: number | null };
  /** 자주 안 울린 줄 상위 2개(신뢰도 high 횟수 순, 같으면 medium 순). 다른 코드를 친 박은 제외 */
  weak: WeakString[];
  /** 줄 구분 불가(유니즌) 판정 수 */
  undetermined: number;
  mutedByString: number[];
}

export function summarizeJudgments(list: Judgment[]): JudgmentSummary {
  const chord = { match: 0, mismatch: 0, uncertain: 0, rate: null as number | null };
  const timing = { ok: 0, early: 0, late: 0, missed: 0, rate: null as number | null };
  const high = [0, 0, 0, 0], med = [0, 0, 0, 0];
  let undetermined = 0;
  for (const j of list) {
    if (j.chord) chord[j.chord]++;
    timing[j.timing]++;
    if (j.chord === 'mismatch') continue;
    j.strings.forEach((v, i) => {
      if (v === 'undetermined') undetermined++;
      if (v === 'muted') (j.stringConf[i] === 'high' ? high : med)[i]++;
    });
  }
  chord.rate = chord.match + chord.mismatch ? chord.match / (chord.match + chord.mismatch) : null;
  timing.rate = list.length ? timing.ok / list.length : null;
  const weak = [0, 1, 2, 3]
    .map((i) => ({ stringIdx: i, count: high[i]!, medium: med[i]! }))
    .filter((w) => w.count + w.medium > 0)
    .sort((a, b) => b.count - a.count || b.medium - a.medium || a.stringIdx - b.stringIdx)
    .slice(0, 2);
  return { chord, timing, weak, undetermined, mutedByString: high };
}

export type BarVerdict = 'ok' | 'bad' | 'unsure' | 'none';

/** 마디별: 틀린 코드·누락이 있으면 bad, 불확실·빠름·느림이 있으면 unsure, 모두 맞으면 ok */
export function barVerdicts(list: Judgment[], barCount: number): BarVerdict[] {
  const out: BarVerdict[] = Array.from({ length: barCount }, () => 'none');
  for (const j of list) {
    const b = j.bar ?? 0;
    if (b < 0 || b >= barCount) continue;
    const v: BarVerdict = j.chord === 'mismatch' || j.timing === 'missed' ? 'bad'
      : j.chord === 'uncertain' || j.timing === 'early' || j.timing === 'late' ? 'unsure' : 'ok';
    const rank = { none: 0, ok: 1, unsure: 2, bad: 3 };
    if (rank[v] > rank[out[b]!]) out[b] = v;
  }
  return out;
}

const CONF = { high: 1, medium: 0.5, low: 0 } as const;

export function toStoredSession(o: { id: string; songId: string; startedAt: number; bpm: number; calibrationId: string; tuning: Tuning; judgments: Judgment[] }): PracticeSession {
  const s = summarizeJudgments(o.judgments);
  return {
    id: o.id, songId: o.songId, startedAt: o.startedAt, bpm: o.bpm, calibrationId: o.calibrationId, tuning: o.tuning,
    events: o.judgments.map((j) => ({
      bar: j.bar ?? 0, beat: j.beat, expected: j.expected ?? '',
      chord: j.chord ?? 'uncertain', chordScore: j.chordScore ?? 0,
      strings: [...j.strings], stringConf: j.stringConf.map((c) => (c ? CONF[c] : 0)),
      onsetOffsetMs: j.onsetOffsetMs, timing: j.timing,
    })),
    summary: { chordMatchRate: s.chord.rate ?? 0, timingOkRate: s.timing.rate ?? 0, mutedByString: s.mutedByString },
  };
}

// ---------- 검증 기록 모드 지시 세트 ----------
const STRING_NAME = ['G', 'C', 'E', 'A'];
export const VALIDATION_CHORDS = ['C', 'Am', 'F', 'G', 'G7', 'C7', 'Dm', 'Em', 'A7', 'E7'] as const;

export interface Instruction {
  id: string;
  kind: 'open' | 'chord';
  text: string;
  /** open: 줄 인덱스(0 = 4번 줄 G) */
  stringIdx?: number;
  chord?: string;
  frets?: number[];
  /** 막는 줄 번호(1~4, 1 = A줄). 없으면 정상 */
  mutedString?: number;
  strokes: number;
  take?: number;
}

export function validationInstructions(_tuning: Tuning = 'standard'): Instruction[] {
  const out: Instruction[] = [];
  for (let i = 0; i < 4; i++) {
    out.push({ id: `open-${STRING_NAME[i]}`, kind: 'open', stringIdx: i, strokes: 10, text: `${STRING_NAME[i]} 줄(${4 - i}번 줄) 개방현, 박에 맞춰 10번 튕기기` });
  }
  for (const c of VALIDATION_CHORDS) {
    const frets = [...bestShape(c)!.frets];
    for (let t = 1; t <= 3; t++) out.push({ id: `${c}-ok-${t}`, kind: 'chord', chord: c, frets, strokes: 4, take: t, text: `${c} 코드, 정상으로 다운 4회 (${t}/3)` });
    frets.forEach((f, idx) => {
      if (f < 0) return;
      const num = 4 - idx;
      out.push({ id: `${c}-mute-${num}`, kind: 'chord', chord: c, frets, mutedString: num, strokes: 4, text: `${c} 코드, ${num}번 줄 막고 다운 4회` });
    });
  }
  return out;
}

export function instructionEvents(ins: Instruction, opts: { timingOnly?: boolean } = {}): SongEvent[] {
  return Array.from({ length: ins.strokes }, (_, i) => {
    const e: SongEvent = { beat: i, chord: ins.kind === 'chord' ? ins.chord! : null, bar: 0 };
    if (ins.frets) e.frets = [...ins.frets];
    if (opts.timingOnly && e.chord) e.judgeChord = false;
    return e;
  });
}
