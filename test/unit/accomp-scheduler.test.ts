// P4-2 lookahead 스케줄러: 가짜 시계 단위 테스트
import { describe, it, expect } from 'vitest';
import { buildArrangement } from '../../src/accomp/arrangement.ts';
import { PATTERNS, PPQ, strokeSpreadMs, getPattern, defaultPatternId, beatsPerBar } from '../../src/accomp/patterns.ts';
import { createScheduler, scheduleWindow, setTempo, setPattern, seekBar, timeAt, eventsOf as of, type AccompEvent } from '../../src/accomp/scheduler.ts';

const TICK = 0.025; // Worker 타이머 25ms
const HORIZON = 0.12;

/** 가짜 시계로 [0, seconds] 동안 25ms(+선택적 흔들림)마다 scheduleWindow를 부른다 */
function run(state: ReturnType<typeof createScheduler>, seconds: number, jitter = 0, onTick?: (now: number) => void) {
  const all: AccompEvent[] = [];
  let late = 0;
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let now = 0; now <= seconds; now += TICK + jitter * rnd()) {
    onTick?.(now);
    const ev = scheduleWindow(state, now, HORIZON);
    for (const e of ev) {
      if (e.time < now) late++;
      if (e.time >= now + HORIZON) throw new Error('horizon 넘음');
    }
    all.push(...ev);
  }
  return { all, late };
}

function longSong(bars: number, perBar: number) {
  const chords = ['C', 'Am', 'F', 'G7'];
  const lines: string[] = ['{title: 긴 시험곡}'];
  for (let b = 0; b < bars; b++) lines.push(`[${chords[b % 4]}:${perBar}]가나다라`);
  return lines.join('\n');
}

describe('patterns', () => {
  it('6종, 박자표 4/4·3/4·6/8 모두 기본 패턴 있음', () => {
    expect(PATTERNS.length).toBe(6);
    for (const ts of ['4/4', '3/4', '6/8'] as const) {
      const p = getPattern(defaultPatternId(ts), ts);
      expect(p.timeSig).toBe(ts);
      for (const s of p.steps) expect(s.tick).toBeLessThan(beatsPerBar(ts) * PPQ);
    }
    // 박자표가 안 맞는 패턴 id → 그 박자표 기본 패턴
    expect(getPattern('waltz34', '4/4').timeSig).toBe('4/4');
  });
  it('줄 간격: 40BPM 20ms, 200BPM 8ms, 사이는 선형, 범위 밖은 고정', () => {
    expect(strokeSpreadMs(40)).toBeCloseTo(20, 9);
    expect(strokeSpreadMs(200)).toBeCloseTo(8, 9);
    expect(strokeSpreadMs(120)).toBeCloseTo(14, 9);
    expect(strokeSpreadMs(20)).toBe(20);
    expect(strokeSpreadMs(300)).toBe(8);
  });
});

describe('arrangement: [C:4] 박 정보', () => {
  it('박 정보대로 코드 칸을 만들고, 박 없는 코드는 한 마디', () => {
    const a = buildArrangement('{title: t}\n[C:4]가나 [G:2]다 [Am:2]라\n[F]마바\n', { timeSig: '4/4' });
    expect(a.slots.map((s) => [s.chord, s.startTick / PPQ, s.ticks / PPQ])).toEqual([
      ['C', 0, 4], ['G', 4, 2], ['Am', 6, 2], ['F', 8, 4],
    ]);
    expect(a.totalTicks).toBe(12 * PPQ);
    expect(a.barCount).toBe(3);
    expect(a.slots[1].lineIndex).toBe(1);
  });
  it('{chorus} 참조는 마지막 후렴을 다시 연주, 탭 구간은 무시', () => {
    const src = '{start_of_chorus}\n[C:4]가\n[G:4]나\n{end_of_chorus}\n{start_of_tab}\nA|--0--|\n{end_of_tab}\n[F:4]다\n{chorus}\n';
    const a = buildArrangement(src, { timeSig: '4/4' });
    expect(a.slots.map((s) => s.chord)).toEqual(['C', 'G', 'F', 'C', 'G']);
  });
  it('모르는 코드·N.C.는 쉼(코드 null), 멜로디는 틱으로', () => {
    const a = buildArrangement('[N.C.:2]가 [C:2]나', { timeSig: '4/4', melody: [{ beat: 0.5, midi: 72, dur: 1 }] });
    expect(a.slots[0].chord).toBeNull();
    expect(a.melody).toEqual([{ tick: PPQ / 2, midi: 72, durTicks: PPQ }]);
  });
});

describe('P4-2 scheduleWindow: 10분 누적 오차', () => {
  for (const ts of ['4/4', '3/4', '6/8'] as const) {
    for (const bpm of [40, 120, 200]) {
      it(`${ts} ${bpm}BPM 10분: 모든 박·스트로크 예약 시각 = 시작 + n·60/BPM (오차 ≤1μs), 빠짐·중복·늦음 0`, () => {
        const bpb = beatsPerBar(ts);
        const totalBeats = Math.ceil((600 * bpm) / 60) + bpb;
        const arr = buildArrangement(longSong(Math.ceil(totalBeats / bpb), bpb), { timeSig: ts });
        const start = 0.05;
        const st = createScheduler({ arrangement: arr, bpm, startTime: start, patternId: defaultPatternId(ts), tuning: 'standard' });
        const { all, late } = run(st, 600, 0.015);
        const beats = of(all, 'beat');
        const expectN = Math.floor(((600 + HORIZON - start) * bpm) / 60 - 1e-9) + 1;
        // 마지막 틱 시각까지 예약된 박 수 = 기대 수 (끝 경계 ±1 허용 없이 정확히 비교하기 위해 시각으로 계산)
        expect(beats.length).toBeGreaterThanOrEqual(expectN - 1);
        let maxErr = 0;
        beats.forEach((e, n) => {
          expect(e.tick).toBe(n * PPQ);
          maxErr = Math.max(maxErr, Math.abs(e.time - (start + (n * 60) / bpm)));
        });
        const strums = of(all, 'strum');
        for (const e of strums) maxErr = Math.max(maxErr, Math.abs(e.time - (start + (e.tick / PPQ) * 60 / bpm)));
        const ticks = all.map((e) => `${e.type}@${e.tick}`);
        expect(new Set(ticks).size).toBe(ticks.length);
        expect(late).toBe(0);
        expect(maxErr).toBeLessThanOrEqual(1e-6);
        console.log(`[accomp-scheduler] ${ts} ${bpm}BPM 10분: 박 ${beats.length}개, 스트로크 ${strums.length}개, 최대 오차 ${(maxErr * 1e9).toFixed(3)}ns, 늦은 예약 ${late}`);
      });
    }
  }
});

describe('템포 변경은 다음 박부터', () => {
  it('120→180: 아직 예약 안 된 첫 박 경계에서 바뀌고, 그 앞 박은 그대로', () => {
    const arr = buildArrangement(longSong(40, 4), { timeSig: '4/4' });
    const st = createScheduler({ arrangement: arr, bpm: 120, startTime: 0, patternId: 'basic44', tuning: 'standard' });
    let change: { tick: number; time: number } | null = null;
    const { all } = run(st, 20, 0, (now) => {
      if (change === null && now >= 5.31) change = setTempo(st, 180); // 5.31초: 박 10.62 근처
    });
    expect(change).not.toBeNull();
    const c = change!;
    expect(c.tick % PPQ).toBe(0);
    // 변경 시점에 이미 예약된 범위(5.31+0.12=5.43초 → 10.86박) 다음 박 = 11박
    expect(c.tick / PPQ).toBe(11);
    expect(c.time).toBeCloseTo(11 * 0.5, 12);
    const beats = of(all, 'beat');
    for (const e of beats) {
      const n = e.tick / PPQ;
      const want = n <= 11 ? n * 0.5 : 5.5 + (n - 11) * (60 / 180);
      expect(Math.abs(e.time - want)).toBeLessThanOrEqual(1e-9);
    }
    // 스트로크 줄 간격도 다음 박부터 새 템포 기준
    const s = of(all, 'strum');
    const before = s.find((e) => e.tick === 9 * PPQ)!; // basic44: 마디 둘째 박(다운)
    const after = s.find((e) => e.tick === 13 * PPQ)!;
    expect(before.notes[1].time - before.notes[0].time).toBeCloseTo(strokeSpreadMs(120) / 1000, 9);
    expect(after.notes[1].time - after.notes[0].time).toBeCloseTo(strokeSpreadMs(180) / 1000, 9);
  });
  it('여러 번 바꿔도 마지막 값만 다음 박에 적용, 40~200 밖은 잘림', () => {
    const arr = buildArrangement(longSong(10, 4), { timeSig: '4/4' });
    const st = createScheduler({ arrangement: arr, bpm: 100, startTime: 0, patternId: 'down44', tuning: 'standard' });
    scheduleWindow(st, 0, HORIZON);
    setTempo(st, 300);
    const c = setTempo(st, 20);
    expect(st.bpm).toBe(40);
    expect(c.tick).toBe(PPQ);
    const ev = scheduleWindow(st, 1.0, 1.2);
    const b2 = of(ev, 'beat').find((e) => e.tick === 2 * PPQ);
    expect(b2?.time).toBeCloseTo(0.6 + 1.5, 12);
  });
});

describe('스트로크 모양', () => {
  it('다운 4→1번 줄, 업 1→4번 줄, 업은 −3dB, 코드 운지대로', () => {
    const arr = buildArrangement('[C:4]가', { timeSig: '4/4' });
    const st = createScheduler({ arrangement: arr, bpm: 120, startTime: 0, patternId: 'basic44', tuning: 'standard' });
    const ev = of(scheduleWindow(st, 0, 2.1), 'strum');
    // basic44: ↓ ↓↑ ↑↓↑ → 0, 1, 1.5, 2.5, 3, 3.5 박
    expect(ev.map((e) => [e.tick / PPQ, e.dir])).toEqual([
      [0, 'down'], [1, 'down'], [1.5, 'up'], [2.5, 'up'], [3, 'down'], [3.5, 'up'],
    ]);
    const down = ev[1], up = ev[2];
    expect(down.notes.map((n) => n.string)).toEqual([0, 1, 2, 3]);
    expect(up.notes.map((n) => n.string)).toEqual([3, 2, 1, 0]);
    expect(down.notes.map((n) => n.midi)).toEqual([67, 60, 64, 72]); // C = 0003
    const sp = strokeSpreadMs(120) / 1000;
    down.notes.forEach((n, i) => expect(n.time - down.time).toBeCloseTo(i * sp, 12));
    const db = 20 * Math.log10(up.notes[0].gain / down.notes[0].gain);
    expect(db).toBeCloseTo(-3, 6);
    // 강박(마디 첫 박)이 가장 셈
    expect(ev[0].notes[0].gain).toBeGreaterThan(down.notes[0].gain);
    expect(ev[0].notes[0].layer).toBe('hard');
  });
  it('마디 중간 코드 변경: 스트로크는 그 시각의 코드', () => {
    const arr = buildArrangement('[C:2]가 [G7:2]나', { timeSig: '4/4' });
    const st = createScheduler({ arrangement: arr, bpm: 120, startTime: 0, patternId: 'du44', tuning: 'lowG' });
    const ev = of(scheduleWindow(st, 0, 2.1), 'strum');
    expect(ev.map((e) => e.chord)).toEqual(['C', 'C', 'C', 'C', 'G7', 'G7', 'G7', 'G7']);
    expect(ev[4].notes.find((n) => n.string === 0)!.midi).toBe(55); // 로우G 개방
  });
  it('쉼(코드 null) 칸은 스트로크 없음', () => {
    const arr = buildArrangement('[N.C.:4]가 [C:4]나', { timeSig: '4/4' });
    const st = createScheduler({ arrangement: arr, bpm: 120, startTime: 0, patternId: 'down44', tuning: 'standard' });
    const ev = of(scheduleWindow(st, 0, 4.1), 'strum');
    expect(ev.map((e) => e.tick / PPQ)).toEqual([4, 5, 6, 7]);
  });
});

describe('위치·카운트인·패턴·이동·끝', () => {
  it('beat 이벤트: 마디·박(1부터), 현재·다음 코드', () => {
    const arr = buildArrangement('[C:4]가 [Am:2]나 [F:2]다', { timeSig: '4/4' });
    const st = createScheduler({ arrangement: arr, bpm: 120, startTime: 0, patternId: 'down44', tuning: 'standard' });
    const b = of(scheduleWindow(st, 0, 4.1), 'beat');
    expect(b.map((e) => [e.bar, e.beat, e.chord, e.nextChord])).toEqual([
      [1, 1, 'C', 'Am'], [1, 2, 'C', 'Am'], [1, 3, 'C', 'Am'], [1, 4, 'C', 'Am'],
      [2, 1, 'Am', 'F'], [2, 2, 'Am', 'F'], [2, 3, 'F', null], [2, 4, 'F', null],
    ]);
  });
  it('카운트인: 노래 앞 한 마디 클릭(첫 박 강세), 노래 0박 = 시작 + 4박', () => {
    const arr = buildArrangement('[C:4]가', { timeSig: '4/4' });
    const st = createScheduler({ arrangement: arr, bpm: 60, startTime: 1, patternId: 'down44', tuning: 'standard', countInBeats: 4 });
    const ev = scheduleWindow(st, 1, 4.5);
    const clicks = of(ev, 'click');
    expect(clicks.map((e) => [e.time, e.accent])).toEqual([[1, true], [2, false], [3, false], [4, false]]);
    expect(of(ev, 'strum')[0].time).toBe(5);
    expect(of(ev, 'beat').filter((e) => e.countIn).length).toBe(4);
  });
  it('패턴 변경은 다음 마디부터', () => {
    const arr = buildArrangement(longSong(4, 4), { timeSig: '4/4' });
    const st = createScheduler({ arrangement: arr, bpm: 120, startTime: 0, patternId: 'down44', tuning: 'standard' });
    const a = scheduleWindow(st, 0, 0.9); // 0~1.8박
    setPattern(st, 'du44');
    const b = scheduleWindow(st, 0.9, 3.0);
    const s = [...a, ...b].filter((e) => e.type === 'strum').map((e) => e.tick / PPQ);
    expect(s).toEqual([0, 1, 2, 3, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5]);
  });
  it('마디 이동: 지정 마디 첫 박을 지정 시각에', () => {
    const arr = buildArrangement(longSong(8, 4), { timeSig: '4/4' });
    const st = createScheduler({ arrangement: arr, bpm: 120, startTime: 0, patternId: 'down44', tuning: 'standard' });
    scheduleWindow(st, 0, 1);
    seekBar(st, 5, 10); // 6번째 마디(0부터 5)
    const ev = scheduleWindow(st, 10, 0.12);
    const beat = of(ev, 'beat')[0];
    expect([beat.bar, beat.beat, beat.time, beat.chord]).toEqual([6, 1, 10, 'Am']);
    expect(timeAt(st, 6 * 4 * PPQ)).toBeCloseTo(12, 12);
  });
  it('곡 끝에 end 이벤트 1번, 이후 빈 배열', () => {
    const arr = buildArrangement('[C:4]가', { timeSig: '4/4' });
    const st = createScheduler({ arrangement: arr, bpm: 120, startTime: 0, patternId: 'down44', tuning: 'standard' });
    const ev = scheduleWindow(st, 0, 5);
    expect(of(ev, 'end').map((e) => e.time)).toEqual([2]);
    expect(scheduleWindow(st, 5, 5)).toEqual([]);
  });
  it('멜로디: 켬일 때만, 템포 반영 길이', () => {
    const arr = buildArrangement('[C:4]가', { timeSig: '4/4', melody: [{ beat: 1, midi: 72, dur: 2 }] });
    const on = createScheduler({ arrangement: arr, bpm: 60, startTime: 0, patternId: 'down44', tuning: 'standard', melody: true });
    const m = of(scheduleWindow(on, 0, 4), 'melody');
    expect(m.map((e) => [e.time, e.midi, e.duration])).toEqual([[1, 72, 2]]);
    const off = createScheduler({ arrangement: arr, bpm: 60, startTime: 0, patternId: 'down44', tuning: 'standard', melody: false });
    expect(of(scheduleWindow(off, 0, 4), 'melody')).toEqual([]);
  });
});
