/**
 * P4-2 lookahead 스케줄러 — 시계·전역 상태·Web Audio에 의존하지 않는 결정적 함수들.
 *
 * 사용(player.ts): Worker 타이머가 25ms마다 깨우면 `scheduleWindow(state, ctx.currentTime, 0.12)`로
 * [이미 예약한 곳, now + 0.12초) 구간의 이벤트를 받아 AudioBufferSourceNode.start(when)로 예약한다.
 *
 * 시각 계산: 템포 구간(segment) {tick, time, bpm}에서 time(tick) = seg.time + (tick − seg.tick)·60/(bpm·PPQ).
 * 이전 이벤트 시각에 간격을 더해 가지 않고 '누적 틱 수'로 매번 다시 계산하므로 오차가 쌓이지 않는다.
 * 템포 변경은 아직 예약하지 않은 첫 박 경계(다음 박)에 새 구간을 붙인다.
 *
 * 구간 반복(4차): state.loop = [start, end) 곡 틱(마디 경계). 커서·템포 구간은 '펼친 틱'(되감지 않고 계속 늘어나는 재생 틱)이고,
 * 코드·마디·멜로디는 songTick(펼친 틱)으로 곡 안 위치를 구한다. 시각은 여전히 펼친 틱의 누적 계산이라 구간 경계에서도 오차가 쌓이지 않는다.
 * 구간 경계가 마디 경계이므로 펼친 틱과 곡 틱의 마디 안 위치(스트로크 패턴 칸)는 같다.
 *
 * 부수 효과: state(커서·구간·대기 패턴)만 바꾼다. 같은 호출 순서면 같은 결과.
 */
import { bestShape, shapeMidi, type Tuning } from '../music/shapes.ts';
import { slotIndexAt, nextChordAfter, type Arrangement } from './arrangement.ts';
import {
  PPQ, UP_GAIN_DB, WEAK_GAIN_DB, clampTempo, dbToGain, getPattern, strokeSpreadMs,
  type StrokeDir, type StrumPattern,
} from './patterns.ts';

export interface TempoSegment { tick: number; time: number; bpm: number }

export interface StrumNote {
  /** 줄 인덱스 0 = 4번 줄(G) … 3 = 1번 줄(A) */
  string: number;
  midi: number;
  /** AudioContext 시각(초) */
  time: number;
  /** 상대 크기(1 = 강박 다운) */
  gain: number;
  /** 사전 렌더 음색 층: 'hard' 세게, 'soft' 약하게(업 스트로크) */
  layer: 'hard' | 'soft';
}

export interface BeatEvent {
  type: 'beat'; tick: number; time: number;
  /** 1부터. 카운트인 중에는 0 */
  bar: number;
  /** 1부터 */
  beat: number;
  chord: string | null;
  nextChord: string | null;
  slotIndex: number;
  lineIndex: number;
  countIn: boolean;
  bpm: number;
}
export interface ClickEvent { type: 'click'; tick: number; time: number; accent: boolean }
export interface StrumEvent { type: 'strum'; tick: number; time: number; dir: StrokeDir; chord: string; notes: StrumNote[] }
export interface MelodyEvent { type: 'melody'; tick: number; time: number; midi: number; duration: number; gain: number }
export interface EndEvent { type: 'end'; tick: number; time: number }
export type AccompEvent = BeatEvent | ClickEvent | StrumEvent | MelodyEvent | EndEvent;

export function eventsOf<T extends AccompEvent['type']>(ev: readonly AccompEvent[], type: T): Extract<AccompEvent, { type: T }>[] {
  return ev.filter((e): e is Extract<AccompEvent, { type: T }> => e.type === type);
}

export interface SchedulerOptions {
  arrangement: Arrangement;
  bpm: number;
  /** 노래(또는 카운트인) 첫 박의 AudioContext 시각 */
  startTime: number;
  patternId?: string;
  tuning: Tuning;
  melody?: boolean;
  /** 노래 앞 클릭 박 수(0 = 없음) */
  countInBeats?: number;
  /** 시작 마디(0부터) */
  startBar?: number;
}

/** 구간 반복 지정(마디, 0부터, 끝 포함) */
export interface LoopBars { startBar: number; endBar: number }

export interface SchedulerState {
  arr: Arrangement;
  tuning: Tuning;
  melodyOn: boolean;
  /** 마지막으로 요청한 템포(화면 표시용, 즉시 바뀜) */
  bpm: number;
  segments: TempoSegment[];
  /** 아직 예약하지 않은 첫 틱 */
  cursor: number;
  pattern: StrumPattern;
  pending: { pattern: StrumPattern; fromTick: number } | null;
  /** 카운트인 대기열(틱 격자 밖, 시작 시각 기준 고정) */
  countIn: { time: number; index: number; total: number }[];
  ended: boolean;
  melodyIdx: number;
  voicing: Map<string, (number | null)[] | null>;
  /** 구간 반복: [start, end) 곡 틱(마디 경계). null = 곡 전체 한 번 */
  loop: { start: number; end: number } | null;
  /** 멜로디 인덱스를 되돌릴지 판단용(구간 처음으로 돌아가면 곡 틱이 줄어든다) */
  lastSongTick: number;
  /**
   * 마지막 setLoop가 커서를 구간 끝 경계로 되돌렸으면 그 경계 시각(초). 이 시각 이후로 이미 예약한 음·박은
   * 새 구간과 맞지 않으므로 재생기가 취소한다. 되돌리지 않았으면 null
   */
  cutAt: number | null;
}

const barTicks = (s: SchedulerState) => s.arr.beatsPerBar * PPQ;

export function createScheduler(o: SchedulerOptions): SchedulerState {
  const bpm = clampTempo(o.bpm);
  const n = Math.max(0, Math.floor(o.countInBeats ?? 0));
  const songStart = Math.max(0, Math.min(o.startBar ?? 0, Math.max(0, o.arrangement.barCount - 1))) * o.arrangement.beatsPerBar * PPQ;
  const beatSec = 60 / bpm;
  const st: SchedulerState = {
    arr: o.arrangement,
    tuning: o.tuning,
    melodyOn: o.melody ?? false,
    bpm,
    segments: [{ tick: songStart, time: o.startTime + n * beatSec, bpm }],
    cursor: songStart,
    pattern: getPattern(o.patternId, o.arrangement.timeSig),
    pending: null,
    countIn: Array.from({ length: n }, (_, i) => ({ time: o.startTime + i * beatSec, index: i, total: n })),
    ended: false,
    melodyIdx: 0,
    voicing: new Map(),
    loop: null,
    lastSongTick: -1,
    cutAt: null,
  };
  return st;
}

/** 펼친 틱 → 곡 안 틱(구간 반복이면 구간 안으로 접는다. 구간 앞은 그대로) */
export function songTick(s: SchedulerState, tick: number): number {
  const L = s.loop;
  if (!L || tick < L.end) return tick;
  return L.start + ((tick - L.start) % (L.end - L.start));
}

/** 시각 → 곡 안 틱(실수). 일시정지 위치·마디 이동용 */
export function songTickAt(s: SchedulerState, time: number): number {
  const t = tickAt(s, time);
  const i = Math.floor(t);
  return songTick(s, i) + (t - i);
}

function segmentFor(s: SchedulerState, tick: number): TempoSegment {
  const seg = s.segments;
  for (let i = seg.length - 1; i > 0; i--) if (seg[i].tick <= tick) return seg[i];
  return seg[0];
}

/** 틱 → AudioContext 시각(초) */
export function timeAt(s: SchedulerState, tick: number): number {
  const g = segmentFor(s, tick);
  return g.time + ((tick - g.tick) * 60) / (g.bpm * PPQ);
}

/** 시각 → 틱(실수). 일시정지 위치 계산용 */
export function tickAt(s: SchedulerState, time: number): number {
  let g = s.segments[0];
  for (const x of s.segments) if (x.time <= time) g = x;
  return g.tick + ((time - g.time) * g.bpm * PPQ) / 60;
}

/** 다음 '다른' 코드. 구간 반복이면 구간 끝에서 구간 처음으로 돌아가 찾는다 */
function nextChordLooped(s: SchedulerState, si: number): string | null {
  const L = s.loop;
  if (!L) return nextChordAfter(s.arr, si);
  const slots = s.arr.slots;
  const cur = slots[si]?.chord ?? null;
  for (let i = si + 1; i < slots.length && slots[i].startTick < L.end; i++) {
    const c = slots[i].chord;
    if (c !== null && c !== cur) return c;
  }
  const first = slotIndexAt(s.arr, L.start);
  for (let i = Math.max(0, first); i < slots.length && i <= si && slots[i].startTick < L.end; i++) {
    const c = slots[i].chord;
    if (c !== null && c !== cur) return c;
  }
  return null;
}

function voicingOf(s: SchedulerState, chord: string): (number | null)[] | null {
  let v = s.voicing.get(chord);
  if (v === undefined) {
    const sh = bestShape(chord);
    v = sh ? shapeMidi(sh, s.tuning) : null;
    s.voicing.set(chord, v);
  }
  return v;
}

function strumAt(s: SchedulerState, tick: number, time: number, step: { dir: StrokeDir; accent: boolean }, chord: string): StrumEvent | null {
  const midi = voicingOf(s, chord);
  if (!midi) return null;
  const order = step.dir === 'down' ? [0, 1, 2, 3] : [3, 2, 1, 0];
  const spread = strokeSpreadMs(segmentFor(s, tick).bpm) / 1000;
  const base = (step.accent ? 1 : dbToGain(WEAK_GAIN_DB)) * (step.dir === 'up' ? dbToGain(UP_GAIN_DB) : 1);
  const layer: StrumNote['layer'] = step.dir === 'up' ? 'soft' : 'hard';
  return {
    type: 'strum', tick, time, dir: step.dir, chord,
    notes: order.filter((str) => midi[str] !== null).map((str, k) => ({ string: str, midi: midi[str]!, time: time + k * spread, gain: base, layer })),
  };
}

/**
 * [커서, now + horizon) 구간의 이벤트를 시각 순으로 돌려주고 커서를 옮긴다.
 * 돌려준 이벤트의 time이 now보다 작으면 '늦은 예약'(player가 기록).
 */
export function scheduleWindow(s: SchedulerState, now: number, horizon: number): AccompEvent[] {
  const out: AccompEvent[] = [];
  if (s.ended) return out;
  const limit = now + horizon;
  const bpb = s.arr.beatsPerBar;

  // 1) 카운트인 클릭(노래 시작 전)
  while (s.countIn.length && s.countIn[0].time < limit) {
    const c = s.countIn.shift()!;
    const tick = s.segments[0].tick - (c.total - c.index) * PPQ;
    out.push({
      type: 'beat', tick, time: c.time, bar: 0, beat: (c.index % bpb) + 1,
      chord: null, nextChord: s.arr.slots[slotIndexAt(s.arr, songTick(s, s.segments[0].tick))]?.chord ?? null,
      slotIndex: -1, lineIndex: -1, countIn: true, bpm: s.segments[0].bpm,
    });
    out.push({ type: 'click', tick, time: c.time, accent: c.index % bpb === 0 });
  }
  if (s.countIn.length) return out; // 카운트인이 남았으면 노래 틱은 아직

  // 2) 노래: 틱 단위로 훑는다(템포 200에서도 25ms에 약 4틱)
  const melody = s.arr.melody;
  for (let t = s.cursor; ; t++) {
    const time = timeAt(s, t);
    if (time >= limit) { s.cursor = t; break; }
    if (!s.loop && t >= s.arr.totalTicks) {
      out.push({ type: 'end', tick: t, time });
      s.ended = true;
      s.cursor = t + 1;
      break;
    }
    if (s.pending && t >= s.pending.fromTick) { s.pattern = s.pending.pattern; s.pending = null; }
    const bt = barTicks(s);
    const st = songTick(s, t);
    const inBar = st % bt;
    const si = slotIndexAt(s.arr, st);
    const slot = si >= 0 ? s.arr.slots[si] : undefined;
    if (t % PPQ === 0) {
      out.push({
        type: 'beat', tick: t, time, bar: Math.floor(st / bt) + 1, beat: inBar / PPQ + 1,
        chord: slot?.chord ?? null, nextChord: si >= 0 ? nextChordLooped(s, si) : null,
        slotIndex: si, lineIndex: slot?.lineIndex ?? -1, countIn: false, bpm: segmentFor(s, t).bpm,
      });
    }
    const step = s.pattern.steps.find((x) => x.tick === inBar);
    if (step && slot?.chord) {
      const ev = strumAt(s, t, time, step, slot.chord);
      if (ev) out.push(ev);
    }
    if (st < s.lastSongTick) s.melodyIdx = 0; // 구간 처음으로 돌아감
    s.lastSongTick = st;
    while (s.melodyIdx < melody.length && melody[s.melodyIdx].tick < st) s.melodyIdx++;
    while (s.melodyIdx < melody.length && melody[s.melodyIdx].tick === st) {
      const m = melody[s.melodyIdx++];
      if (s.melodyOn) out.push({ type: 'melody', tick: t, time, midi: m.midi, duration: timeAt(s, t + m.durTicks) - time, gain: 0.8 });
    }
  }
  return out;
}

/** 템포 변경: 아직 예약하지 않은 첫 박 경계부터 적용. 적용 위치를 돌려준다 */
export function setTempo(s: SchedulerState, bpm: number): { tick: number; time: number } {
  const b = clampTempo(bpm);
  s.bpm = b;
  const tick = Math.ceil(s.cursor / PPQ) * PPQ;
  // 같은 박 이후에 걸려 있던 변경은 버리고 마지막 값만
  s.segments = s.segments.filter((g, i) => i === 0 || g.tick < tick);
  if (s.segments[0].tick >= tick) {
    // 아직 어떤 박도 예약하기 전: 시작 구간의 템포만 바꾼다(시작 시각 유지)
    s.segments = [{ tick: s.segments[0].tick, time: s.segments[0].time, bpm: b }];
    return { tick: s.segments[0].tick, time: s.segments[0].time };
  }
  const time = timeAt(s, tick);
  s.segments.push({ tick, time, bpm: b });
  // 오래된 구간 정리(계산에 다시 쓰이지 않음)
  while (s.segments.length > 2 && s.segments[1].tick <= s.cursor - PPQ * 64) s.segments.shift();
  return { tick, time };
}

/** 패턴 변경: 다음 마디 첫 박부터 */
export function setPattern(s: SchedulerState, id: string): void {
  const p = getPattern(id, s.arr.timeSig);
  const bt = barTicks(s);
  s.pending = { pattern: p, fromTick: Math.ceil(s.cursor / bt) * bt };
}

export function setMelody(s: SchedulerState, on: boolean): void {
  s.melodyOn = on;
}

/** 지정 틱(마디 경계가 아니어도 됨)을 startTime에 울리도록 다시 맞춘다. 대기 패턴은 바로 적용 */
export function seekTick(s: SchedulerState, tick: number, startTime: number): void {
  let t = Math.max(0, Math.min(Math.round(tick), Math.max(0, s.arr.totalTicks - 1)));
  if (s.loop && (t < s.loop.start || t >= s.loop.end)) t = s.loop.start;
  s.segments = [{ tick: t, time: startTime, bpm: s.bpm }];
  s.cursor = t;
  s.ended = s.arr.totalTicks === 0;
  s.countIn = [];
  s.melodyIdx = 0;
  s.lastSongTick = -1;
  if (s.pending) { s.pattern = s.pending.pattern; s.pending = null; }
}

/** 마디 이동(0부터) */
export function seekBar(s: SchedulerState, bar: number, startTime: number): void {
  const b = Math.max(0, Math.min(Math.floor(bar), Math.max(0, s.arr.barCount - 1)));
  seekTick(s, b * barTicks(s), startTime);
}

/** 마디 구간 → 곡 틱 [start, end). 곡 범위 안으로 맞추고 시작>끝이면 바꾼다 */
export function loopTicks(arr: Arrangement, bars: LoopBars): { start: number; end: number } {
  const last = Math.max(0, arr.barCount - 1);
  const clamp = (b: number) => Math.max(0, Math.min(Number.isFinite(b) ? Math.floor(b) : 0, last));
  let a = clamp(bars.startBar), b = clamp(bars.endBar);
  if (a > b) [a, b] = [b, a];
  const bt = arr.beatsPerBar * PPQ;
  return { start: a * bt, end: (b + 1) * bt };
}

/**
 * 구간 반복 지정·해제. 지금 커서 위치에서 펼친 틱을 곡 틱과 같게 다시 맞춘다(시각·템포 구간은 그대로 → 끊김 없음).
 * now(지금 들리는 시각)를 주면 판단 기준은 '들리는 위치'다(품질검수 하9): 들리는 박은 구간 안인데 커서가 예약 창(0.12초)
 * 때문에 이미 구간 끝을 넘었으면, 커서를 구간 끝 경계로 되돌리고 s.cutAt에 경계 시각을 남긴다(재생기가 그 뒤 예약을 취소).
 * 위치가 새 구간 안이면(또는 해제면) true, 구간 밖이면 false — 재생기가 구간 첫 마디로 옮긴다.
 */
export function setLoop(s: SchedulerState, bars: LoopBars | null, now?: number): boolean {
  s.cutAt = null;
  let cur = s.cursor;
  let p = songTick(s, cur);
  const next = bars && s.arr.barCount > 0 ? loopTicks(s.arr, bars) : null;
  if (next && now !== undefined && s.countIn.length === 0 && p >= next.end) {
    const heard = Math.floor(songTickAt(s, now));
    if (heard >= next.start && heard < next.end) {
      // 예약 창 안에서 구간 끝을 넘은 만큼 되돌린다(창은 0.12초라 그 사이 옛 구간이 접히는 일은 없음)
      const back = p - next.end;
      cur -= back;
      p = next.end;
      s.cutAt = timeAt(s, cur);
      s.cursor = cur;
      if (s.ended) s.ended = false;
    }
  }
  const delta = p - cur;
  if (delta !== 0) {
    // 커서에서 쓰이는 템포 구간을 커서 위치로 옮겨 시작점으로 삼고, 뒤에 걸린 구간은 같은 만큼 옮긴다
    const g = segmentFor(s, cur);
    const head: TempoSegment = { tick: p, time: timeAt(s, cur), bpm: g.bpm };
    const later = s.segments.filter((x) => x.tick > cur).map((x) => ({ ...x, tick: x.tick + delta }));
    s.segments = [head, ...later];
    s.cursor = p;
    if (s.pending) s.pending = { ...s.pending, fromTick: s.pending.fromTick + delta };
  }
  s.loop = next;
  s.melodyIdx = 0;
  s.lastSongTick = -1;
  if (s.loop && s.countIn.length === 0 && s.ended) s.ended = false;
  // 되돌린 경우 커서 = 구간 끝 경계(곡 틱으로 접으면 구간 첫 틱)
  return !s.loop || s.cutAt !== null || (s.cursor >= s.loop.start && s.cursor < s.loop.end);
}
