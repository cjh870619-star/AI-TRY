/**
 * 곡(ChordPro + 박 정보 `[C:4]`) → 반주용 코드 시간표(틱).
 *
 * 규칙(가정은 17_dev_E.md에 기록):
 *  - 코드가 붙은 부분마다 한 칸. 박 수 = `[C:4]`의 4, 없으면 한 마디(박자표의 박 수).
 *  - 코드 앞 가사(코드 없는 부분)는 시간을 차지하지 않는다.
 *  - 모르는 코드·N.C.는 쉼(chord = null): 그 칸은 스트로크 없음.
 *  - `{chorus}` 참조는 직전에 정의된 후렴(start_of_chorus~end_of_chorus)을 다시 넣는다.
 *  - tab·grid 구간(raw)은 무시.
 */
import { parseChordPro, type ChordProLine } from '../music/chordpro.ts';
import { parseChord, formatChord } from '../music/chordname.ts';
import { PPQ, beatsPerBar, type TimeSig } from './patterns.ts';

export interface ChordSlot {
  startTick: number;
  ticks: number;
  /** 정규화한 코드 이름, 쉼이면 null */
  chord: string | null;
  /** 원문 표기(화면 강조용) */
  source: string;
  /** ChordPro 문서 lines 배열의 인덱스(악보 화면이 현재 줄을 강조할 때 사용) */
  lineIndex: number;
  /** 그 줄 parts 배열의 인덱스 */
  partIndex: number;
}

export interface MelodyNote { tick: number; midi: number; durTicks: number }

export interface Arrangement {
  timeSig: TimeSig;
  beatsPerBar: number;
  slots: ChordSlot[];
  melody: MelodyNote[];
  totalTicks: number;
  barCount: number;
}

export interface BuildOptions {
  timeSig: TimeSig;
  /** Song.melody (beat 단위) */
  melody?: { beat: number; midi: number; dur: number }[];
}

export function buildArrangement(chordpro: string, o: BuildOptions): Arrangement {
  const { doc } = parseChordPro(chordpro);
  const bpb = beatsPerBar(o.timeSig);
  const slots: ChordSlot[] = [];
  let tick = 0;
  let chorus: { line: ChordProLine; index: number }[] = [];
  let collecting = false;

  const addLine = (line: ChordProLine, index: number) => {
    if (line.kind !== 'lyrics') return;
    line.parts.forEach((p, pi) => {
      if (p.chord === undefined) return;
      const beats = p.beats && p.beats > 0 ? p.beats : bpb;
      const ticks = Math.round(beats * PPQ);
      const c = parseChord(p.chord);
      slots.push({ startTick: tick, ticks, chord: c ? formatChord(c) : null, source: p.chord, lineIndex: index, partIndex: pi });
      tick += ticks;
    });
  };

  doc.lines.forEach((line, i) => {
    if (line.kind === 'directive') {
      if (line.name === 'start_of_chorus') { chorus = []; collecting = true; }
      else if (line.name === 'end_of_chorus') collecting = false;
      else if (line.name === 'chorus') for (const c of chorus) addLine(c.line, c.index);
      return;
    }
    if (collecting && line.kind === 'lyrics') chorus.push({ line, index: i });
    addLine(line, i);
  });

  const melody = (o.melody ?? [])
    .filter((m) => Number.isFinite(m.beat) && Number.isFinite(m.midi) && m.dur > 0 && m.beat >= 0)
    .map((m) => ({ tick: Math.round(m.beat * PPQ), midi: m.midi, durTicks: Math.max(1, Math.round(m.dur * PPQ)) }))
    .sort((a, b) => a.tick - b.tick);

  return {
    timeSig: o.timeSig,
    beatsPerBar: bpb,
    slots,
    melody,
    totalTicks: tick,
    barCount: Math.ceil(tick / (bpb * PPQ)),
  };
}

/** 틱 위치의 코드 칸 인덱스(이진 탐색). 범위 밖이면 -1 */
export function slotIndexAt(a: Arrangement, tick: number): number {
  let lo = 0, hi = a.slots.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (a.slots[mid].startTick <= tick) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  if (ans < 0) return -1;
  const s = a.slots[ans];
  return tick < s.startTick + s.ticks ? ans : -1;
}

/** 다음에 오는 '다른' 코드(쉼 제외). 없으면 null */
export function nextChordAfter(a: Arrangement, slotIndex: number): string | null {
  const cur = a.slots[slotIndex]?.chord ?? null;
  for (let i = slotIndex + 1; i < a.slots.length; i++) {
    const c = a.slots[i].chord;
    if (c !== null && c !== cur) return c;
  }
  return null;
}
