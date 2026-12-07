/**
 * 코드 전환 연습(4차 U1, 00_brief_v4 ①): 두 코드를 박에 맞춰 번갈아 치는 연습의 순수 계산(Node 시험 가능).
 * 판정은 새 규칙 없이 기존 연습 평가 엔진(src/dsp/eval/session.ts)이 낸 박별 Judgment를 그대로 쓴다.
 * 여기서는 ① 두 코드 → SongEvent 목록(박마다 다운 스트럼 1회) ② 엔진 판정 → 전환 통계 ③ 저장 형식만 만든다.
 */
import { bestShape, dictionaryChordNames, normalizeChordName } from '../music/index.ts';
import { BASIC_CHORDS } from '../music/howto.ts';
import type { Judgment, SongEvent, Tuning } from '../dsp/eval/index.ts';
import type { PracticeSession } from '../store/types.ts';
import { summarizeJudgments, toStoredSession, type WeakString } from './model.ts';

/** PM 결정 추천 짝 */
export const DRILL_PAIRS: readonly [string, string][] = [
  ['C', 'Am'], ['C', 'F'], ['Am', 'F'], ['C', 'G7'], ['F', 'G7'], ['Am', 'Dm'], ['G', 'D'], ['C', 'Em'],
];
/** 120 BPM 초과 없음(그 위는 엔진이 코드 판정을 끄는 빠르기, model.ts CHORD_JUDGE_MAX_BPM) */
export const DRILL_BPM = { min: 40, max: 120, def: 60, step: 5 } as const;
export const DRILL_BEATS = [4, 2, 1] as const;
export const DRILL_SECONDS = [30, 60, 120] as const;
export type DrillBeats = (typeof DRILL_BEATS)[number];
export type DrillSeconds = (typeof DRILL_SECONDS)[number];

export interface DrillConfig {
  chords: [string, string];
  bpm: number;
  beatsPerChord: DrillBeats;
  seconds: DrillSeconds;
}

export interface DrillPlan {
  /** 정규화된 두 코드 */
  chords: [string, string];
  bpm: number;
  beatsPerChord: number;
  /** 메트로놈 강박·마디 표시용(4박 고정) */
  beatsPerBar: number;
  totalBeats: number;
  /** 박마다 하나(beat 0부터). 엔진에 그대로 넘김 */
  events: SongEvent[];
  /** 코드가 바뀌는 첫 박 목록(박 0 제외) */
  changeBeats: number[];
}

export const clampDrillBpm = (bpm: number) => Math.max(DRILL_BPM.min, Math.min(DRILL_BPM.max, Math.round(bpm)));

/** 직접 선택 목록: 사전 이름 중 운지가 있는 코드(기초 코드 순서가 먼저) */
export function drillChordOptions(): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const n of [...BASIC_CHORDS, ...dictionaryChordNames()]) {
    if (seen.has(n) || !bestShape(n)) continue;
    seen.add(n);
    out.push(n);
  }
  return out;
}

export function buildDrillPlan(cfg: DrillConfig): DrillPlan {
  const names = cfg.chords.map((c) => normalizeChordName(c)) as [string | null, string | null];
  if (!names[0] || !names[1]) throw new Error('코드 이름을 알 수 없습니다');
  if (names[0] === names[1]) throw new Error('서로 다른 두 코드를 고르세요');
  const shapes = names.map((n) => bestShape(n!));
  if (!shapes[0] || !shapes[1]) throw new Error('운지가 없는 코드입니다');
  const chords: [string, string] = [names[0], names[1]];
  const bpm = clampDrillBpm(cfg.bpm);
  const bpc = Math.max(1, Math.round(cfg.beatsPerChord));
  const raw = Math.floor((cfg.seconds * bpm) / 60);
  const totalBeats = Math.max(2 * bpc, Math.floor(raw / bpc) * bpc);
  const beatsPerBar = 4;
  const events: SongEvent[] = [];
  const changeBeats: number[] = [];
  for (let b = 0; b < totalBeats; b++) {
    const k = Math.floor(b / bpc) % 2;
    events.push({ beat: b, chord: chords[k]!, frets: [...shapes[k]!.frets], bar: Math.floor(b / beatsPerBar) });
    if (b > 0 && b % bpc === 0) changeBeats.push(b);
  }
  return { chords, bpm, beatsPerChord: bpc, beatsPerBar, totalBeats, events, changeBeats };
}

/** 남은 시간(초, 올림). beatNow = 지금 박(음수 = 카운트인) */
export function remainingSec(plan: DrillPlan, beatNow: number): number {
  const left = plan.totalBeats - Math.max(0, beatNow);
  return Math.max(0, Math.ceil(left * (60 / plan.bpm) - 1e-9));
}

/** 실제 연주한 시간(초, 내림): 카운트인 제외, 계획 길이까지 */
export function playedSec(plan: DrillPlan, beatNow: number): number {
  const b = Math.max(0, Math.min(plan.totalBeats, beatNow));
  return Math.floor(b * (60 / plan.bpm) + 1e-9);
}

/**
 * 중간에 그만두면 엔진 finish()가 남은 박을 모두 '누락'으로 정리한다. 그 박은 연습하지 않은 박이므로 버린다.
 * 남기는 것: 그만둔 시점(stopBeat)보다 반 박 이상 앞선 박, 또는 실제로 친 박(누락 아님).
 */
export function trimAtStop(list: Judgment[], stopBeat: number): Judgment[] {
  if (!Number.isFinite(stopBeat)) return list;
  return list.filter((j) => j.beat <= stopBeat - 0.5 || (j.timing !== 'missed' && j.beat < stopBeat + 0.5));
}

export type TransitionVerdict = 'ok' | 'bad' | 'unsure';
export interface Transition {
  beat: number;
  from: string;
  to: string;
  /** ok = 바뀐 첫 박 코드 '맞음', bad = '틀림' 또는 소리 없음, unsure = 엔진이 '불확실'(실패로 세지 않음) */
  verdict: TransitionVerdict;
  timing: Judgment['timing'];
}

export interface DrillChordStat {
  chord: string;
  match: number; mismatch: number; uncertain: number; missed: number;
  /** match ÷ (match + mismatch), 불확실·놓침 제외(기존 연습 결과의 '코드 일치'와 같은 규칙) */
  rate: number | null;
  weak: WeakString[];
  /** 줄별 '안 울림' 횟수(신뢰도 high + medium, 다른 코드를 친 박 제외) — 결과의 '어느 코드에서' 표시용 */
  muted: number[];
}

export interface DrillStats {
  transitions: {
    total: number; success: number; failed: number; uncertain: number;
    /** success ÷ (success + failed). 불확실은 빼서 정확도를 깎지 않음 */
    rate: number | null;
    list: Transition[];
  };
  /** 기존 연습 결과와 같은 박자 집계(±50ms 안 = ok, 모든 판정 박 기준) */
  timing: { ok: number; early: number; late: number; missed: number; rate: number | null };
  chords: DrillChordStat[];
  /** 자주 안 울린 줄(기존 summarizeJudgments 규칙: 신뢰도 high 횟수 순, 다른 코드를 친 박 제외) */
  weak: WeakString[];
  undetermined: number;
  judged: number;
}

/** 엔진 판정 → 전환 통계. 판정 규칙은 엔진 것 그대로(코드가 바뀐 첫 박의 chord 판정만 본다) */
export function drillStats(list: Judgment[], plan: DrillPlan): DrillStats {
  const byBeat = new Map(list.map((j) => [j.beat, j]));
  const tlist: Transition[] = [];
  for (const b of plan.changeBeats) {
    const j = byBeat.get(b);
    if (!j) continue;
    const to = plan.events[b]!.chord!, from = plan.events[b - 1]!.chord!;
    const verdict: TransitionVerdict = j.chord === 'match' ? 'ok'
      : j.chord === 'mismatch' || j.timing === 'missed' ? 'bad' : 'unsure';
    tlist.push({ beat: b, from, to, verdict, timing: j.timing });
  }
  const success = tlist.filter((t) => t.verdict === 'ok').length;
  const failed = tlist.filter((t) => t.verdict === 'bad').length;
  const all = summarizeJudgments(list);
  const chords: DrillChordStat[] = plan.chords.map((c) => {
    const sub = list.filter((j) => j.expected === c);
    const s = summarizeJudgments(sub);
    const muted = [0, 1, 2, 3].map((i) => sub.filter((j) => j.chord !== 'mismatch' && j.strings[i] === 'muted' && (j.stringConf[i] === 'high' || j.stringConf[i] === 'medium')).length);
    return { chord: c, match: s.chord.match, mismatch: s.chord.mismatch, uncertain: s.chord.uncertain, missed: s.timing.missed, rate: s.chord.rate, weak: s.weak, muted };
  });
  return {
    transitions: { total: tlist.length, success, failed, uncertain: tlist.length - success - failed, rate: success + failed ? success / (success + failed) : null, list: tlist },
    timing: all.timing,
    chords,
    weak: all.weak,
    undetermined: all.undetermined,
    judged: list.length,
  };
}

export const drillSongId = (chords: readonly [string, string] | readonly string[]) => `drill:${chords[0]}|${chords[1]}`;
export function parseDrillSongId(id: string): [string, string] | null {
  const m = /^drill:([^|]+)\|(.+)$/.exec(id);
  return m ? [m[1]!, m[2]!] : null;
}

/** 기록 저장 형식(PM 확정: kind 'drill', songId 'drill:<코드1>|<코드2>', durationSec). 나머지는 곡 연습과 같은 toStoredSession */
export function toDrillSession(o: {
  id: string; startedAt: number; bpm: number; calibrationId: string; tuning: Tuning; judgments: Judgment[];
  chords: [string, string]; durationSec: number;
}): PracticeSession {
  const base = toStoredSession({ id: o.id, songId: drillSongId(o.chords), startedAt: o.startedAt, bpm: o.bpm, calibrationId: o.calibrationId, tuning: o.tuning, judgments: o.judgments });
  return { ...base, kind: 'drill', durationSec: Math.max(0, Math.round(o.durationSec)) };
}

/**
 * 진입 코드 → 시작 짝. 코드 상세의 [이 코드로 전환 연습]은 그 코드를 첫 코드로 둔다.
 * 둘째 코드가 없거나 같으면 그 코드가 든 첫 추천 짝의 상대(없으면 C, C면 Am). 운지 없는 코드면 첫 추천 짝.
 */
export function initialPair(initial?: readonly [string, string?] | readonly string[]): [string, string] {
  const first = initial?.[0] ? normalizeChordName(initial[0]) : null;
  if (!first || !bestShape(first)) return [...DRILL_PAIRS[0]!];
  const second = initial?.[1] ? normalizeChordName(initial[1]) : null;
  if (second && second !== first && bestShape(second)) return [first, second];
  const hit = DRILL_PAIRS.find((p) => p.includes(first));
  const partner = hit ? (hit[0] === first ? hit[1] : hit[0]) : first === 'C' ? 'Am' : 'C';
  return [first, partner];
}
