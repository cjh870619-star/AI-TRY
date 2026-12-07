// 4차 U4 구간 반복: 스케줄러가 마디 구간을 끝없이 되풀이해도 박 간격·누적 시각이 어긋나지 않는지(가짜 시계)
import { describe, it, expect } from 'vitest';
import { buildArrangement } from '../../src/accomp/arrangement.ts';
import { PPQ } from '../../src/accomp/patterns.ts';
import {
  createScheduler, scheduleWindow, setTempo, setLoop, seekBar, songTickAt, eventsOf as of, type AccompEvent, type SchedulerState,
} from '../../src/accomp/scheduler.ts';

const TICK = 0.025;
const HORIZON = 0.12;

function run(st: SchedulerState, from: number, seconds: number, jitter = 0, onTick?: (now: number) => void) {
  const all: AccompEvent[] = [];
  let late = 0;
  let seed = 777;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let now = from; now <= from + seconds; now += TICK + jitter * rnd()) {
    onTick?.(now);
    const ev = scheduleWindow(st, now, HORIZON);
    for (const e of ev) {
      if (e.time < now - 1e-9) late++;
      if (e.time >= now + HORIZON) throw new Error('horizon 넘음');
    }
    all.push(...ev);
  }
  return { all, late };
}

// 4/4, 마디마다 코드 하나: 1 C, 2 Am, 3 F, 4 G7, 5 C, 6 Dm
const CP = '{title: 구간 시험}\n[C:4]가 [Am:4]나\n[F:4]다 [G7:4]라\n[C:4]마 [Dm:4]바\n';
const arr = () => buildArrangement(CP, { timeSig: '4/4', melody: [{ beat: 4, midi: 72, dur: 1 }, { beat: 9, midi: 74, dur: 0.5 }] });

describe('U4 구간 반복: 스케줄러', () => {
  it('2~3마디 구간을 5회 넘게 반복: 박 간격 오차 ≤1ms, 박 k 시각 = 시작 + k·박길이(누적 어긋남 0), 끝나지 않음', () => {
    const st = createScheduler({ arrangement: arr(), bpm: 100, startTime: 0.1, tuning: 'standard', startBar: 1 });
    setLoop(st, { startBar: 1, endBar: 2 });
    const { all, late } = run(st, 0, 30);
    const beats = of(all, 'beat');
    expect(late).toBe(0);
    expect(of(all, 'end')).toHaveLength(0);
    expect(beats.length).toBeGreaterThan(40); // 30초 = 50박 = 구간(8박) 6회 이상
    const beatSec = 0.6;
    let maxGapErr = 0, maxAbsErr = 0;
    beats.forEach((b, k) => {
      maxAbsErr = Math.max(maxAbsErr, Math.abs(b.time - (0.1 + k * beatSec)));
      if (k) maxGapErr = Math.max(maxGapErr, Math.abs(b.time - beats[k - 1]!.time - beatSec));
    });
    console.log(`[loop] 박 ${beats.length}개, 간격 최대 오차 ${(maxGapErr * 1000).toExponential(2)}ms, 누적 최대 오차 ${(maxAbsErr * 1000).toExponential(2)}ms`);
    expect(maxGapErr).toBeLessThanOrEqual(0.001);
    expect(maxAbsErr).toBeLessThan(1e-9);
    // 마디 번호: 2,2,2,2,3,3,3,3,2,…  코드: Am / F
    const seq = beats.slice(0, 24).map((b) => `${b.bar}.${b.beat}`);
    expect(seq).toEqual(['2.1', '2.2', '2.3', '2.4', '3.1', '3.2', '3.3', '3.4'].concat(['2.1', '2.2', '2.3', '2.4', '3.1', '3.2', '3.3', '3.4']).concat(['2.1', '2.2', '2.3', '2.4', '3.1', '3.2', '3.3', '3.4']));
    expect(beats.slice(0, 16).map((b) => b.chord)).toEqual([...Array(4).fill('Am'), ...Array(4).fill('F'), ...Array(4).fill('Am'), ...Array(4).fill('F')]);
    // 반복 횟수 세기(2마디 첫 박 = 한 바퀴 시작)
    const laps = beats.filter((b) => b.bar === 2 && b.beat === 1).length;
    expect(laps).toBeGreaterThanOrEqual(6);
    // 스트로크도 구간 안 코드만
    expect(new Set(of(all, 'strum').map((s) => s.chord))).toEqual(new Set(['Am', 'F']));
  });

  it('구간 경계 박 간격: 마지막 박 → 첫 박이 정확히 한 박(흔들리는 타이머에서도)', () => {
    const st = createScheduler({ arrangement: arr(), bpm: 137, startTime: 0.1, tuning: 'standard', startBar: 2 });
    setLoop(st, { startBar: 2, endBar: 2 }); // 한 마디 구간
    const { all, late } = run(st, 0, 20, 0.02);
    expect(late).toBe(0);
    const beats = of(all, 'beat');
    const beatSec = 60 / 137;
    const wraps = beats.map((b, k) => ({ b, k })).filter(({ b, k }) => k > 0 && b.beat === 1);
    expect(wraps.length).toBeGreaterThanOrEqual(3);
    for (const { k } of wraps) expect(Math.abs(beats[k]!.time - beats[k - 1]!.time - beatSec)).toBeLessThanOrEqual(0.001);
    expect(new Set(beats.map((b) => b.bar))).toEqual(new Set([3]));
    // 첫 박 스트로크 시각도 박 격자 위
    for (const s of of(all, 'strum')) {
      const k = (s.time - 0.1) / (beatSec / 2);
      expect(Math.abs(k - Math.round(k))).toBeLessThan(1e-6);
    }
  });

  it('템포 변경: 다음 박부터 반영, 구간을 넘어가도 새 템포 유지(누적 계산)', () => {
    const st = createScheduler({ arrangement: arr(), bpm: 100, startTime: 0.1, tuning: 'standard', startBar: 1 });
    setLoop(st, { startBar: 1, endBar: 2 });
    let changedAt = -1;
    const { all } = run(st, 0, 25, 0, (now) => {
      if (changedAt < 0 && now >= 6.0) { changedAt = setTempo(st, 120).time; }
    });
    const beats = of(all, 'beat');
    const idx = beats.findIndex((b) => Math.abs(b.time - changedAt) < 1e-9);
    expect(idx).toBeGreaterThan(0);
    for (let k = 1; k <= idx; k++) expect(Math.abs(beats[k]!.time - beats[k - 1]!.time - 0.6)).toBeLessThanOrEqual(0.001);
    for (let k = idx + 1; k < beats.length; k++) {
      expect(Math.abs(beats[k]!.time - beats[k - 1]!.time - 0.5)).toBeLessThanOrEqual(0.001);
      expect(Math.abs(beats[k]!.time - (changedAt + (k - idx) * 0.5))).toBeLessThan(1e-9);
    }
    // 바뀐 뒤 구간 경계를 2번 이상 지남
    expect(beats.slice(idx).filter((b) => b.bar === 2 && b.beat === 1).length).toBeGreaterThanOrEqual(2);
  });

  it('구간 마지막 박의 다음 코드 = 구간 첫 코드(곡의 다음 마디 코드가 아님)', () => {
    const st = createScheduler({ arrangement: arr(), bpm: 100, startTime: 0, tuning: 'standard', startBar: 1 });
    setLoop(st, { startBar: 1, endBar: 2 });
    const beats = of(run(st, 0, 6).all, 'beat');
    const lastOfLoop = beats.find((b) => b.bar === 3 && b.beat === 4)!;
    expect(lastOfLoop.chord).toBe('F');
    expect(lastOfLoop.nextChord).toBe('Am');
    expect(beats.find((b) => b.bar === 2 && b.beat === 1)!.nextChord).toBe('F');
  });

  it('멜로디도 구간마다 다시 나옴', () => {
    const st = createScheduler({ arrangement: arr(), bpm: 120, startTime: 0, tuning: 'standard', startBar: 1, melody: true });
    setLoop(st, { startBar: 1, endBar: 2 });
    const mel = of(run(st, 0, 15.8).all, 'melody'); // 8박 = 4초 구간, 4바퀴(16초 첫 음 전까지)
    expect(mel.map((m) => m.midi)).toEqual([72, 74, 72, 74, 72, 74, 72, 74]);
    expect(mel[2]!.time - mel[0]!.time).toBeCloseTo(4, 9);
  });

  it('재생 중 구간 지정(현재 위치가 구간 안) → 끊김 없이 이어지고, 해제하면 구간 뒤로 계속 진행해 곡 끝', () => {
    const st = createScheduler({ arrangement: arr(), bpm: 120, startTime: 0, tuning: 'standard' });
    let phase = 0;
    const { all } = run(st, 0, 25, 0, (now) => {
      if (phase === 0 && now >= 0.5) { expect(setLoop(st, { startBar: 0, endBar: 1 })).toBe(true); phase = 1; }
      if (phase === 1 && now >= 9.3) { setLoop(st, null); phase = 2; }
    });
    const beats = of(all, 'beat');
    beats.forEach((b, k) => { if (k) expect(Math.abs(b.time - beats[k - 1]!.time - 0.5)).toBeLessThanOrEqual(0.001); });
    const bars = beats.map((b) => b.bar);
    // 구간(1~2마디)을 돌다가 해제 후 3·4·5·6마디까지 가서 끝
    expect(bars.slice(0, 16)).toEqual([1, 1, 1, 1, 2, 2, 2, 2, 1, 1, 1, 1, 2, 2, 2, 2]);
    expect(bars.slice(-4)).toEqual([6, 6, 6, 6]);
    expect(of(all, 'end')).toHaveLength(1);
  });

  it('구간 밖 위치에서 지정하면 false(재생기가 구간 첫 마디로 옮김), seekBar는 구간 안으로 맞춤', () => {
    const st = createScheduler({ arrangement: arr(), bpm: 120, startTime: 0, tuning: 'standard', startBar: 4 });
    expect(setLoop(st, { startBar: 1, endBar: 2 })).toBe(false);
    seekBar(st, 5, 1);
    expect(st.cursor).toBe(1 * 4 * PPQ);
    seekBar(st, 2, 1);
    expect(st.cursor).toBe(2 * 4 * PPQ);
    const beats = of(run(st, 1, 5).all, 'beat');
    expect(beats.map((b) => b.bar).slice(0, 6)).toEqual([3, 3, 3, 3, 2, 2]);
    // 시각 → 곡 안 틱(일시정지 위치용): 두 번째 바퀴의 2마디 = 4마디 틱이 아니라 1마디(0부터) 틱
    const t = beats[5]!.time + 0.01;
    const sTick = songTickAt(st, t);
    expect(Math.floor(sTick / (4 * PPQ))).toBe(1);
  });

  it('범위 밖 구간 값은 곡 안으로 맞추고, 시작>끝이면 바꿔 씀', () => {
    const st = createScheduler({ arrangement: arr(), bpm: 120, startTime: 0, tuning: 'standard' });
    setLoop(st, { startBar: 9, endBar: -3 });
    expect(st.loop).toEqual({ start: 0, end: 6 * 4 * PPQ });
    setLoop(st, { startBar: 3, endBar: 1 });
    expect(st.loop).toEqual({ start: 1 * 4 * PPQ, end: 4 * 4 * PPQ });
  });

  it('품질검수 하9: 재생 중 구간 끝 박이 들리는 동안(커서는 이미 다음 마디) 구간 지정 → 그 박을 끝까지 울리고 경계에서 구간 첫 마디로', () => {
    // 60 BPM, 시작 0: 2마디 4박 = 7.0~8.0초. 7.98초에 커서(예약 창 0.12초)는 3마디에 들어가 있음
    const st = createScheduler({ arrangement: arr(), bpm: 60, startTime: 0, tuning: 'standard' });
    const before = run(st, 0, 7.98).all;
    expect(Math.floor(st.cursor / (4 * PPQ))).toBe(2); // 커서는 3마디(0부터 2)
    const inside = setLoop(st, { startBar: 0, endBar: 1 }, 7.98);
    expect(inside).toBe(true);
    expect(st.cutAt).toBeCloseTo(8.0, 9); // 8.0초 뒤 이미 예약한 것은 재생기가 취소
    const after = run(st, 8.0, 10).all;
    const kept = of(before, 'beat').filter((b) => b.time < st.cutAt! - 1e-9);
    const beats = [...kept, ...of(after, 'beat')];
    // 2마디 4박(7초) 다음 박이 8초에 1마디 1박, 간격 1초 그대로
    const i7 = beats.findIndex((b) => Math.abs(b.time - 7) < 1e-9);
    expect(`${beats[i7]!.bar}.${beats[i7]!.beat}`).toBe('2.4');
    expect(`${beats[i7 + 1]!.bar}.${beats[i7 + 1]!.beat}`).toBe('1.1');
    beats.forEach((b, k) => { if (k) expect(Math.abs(b.time - beats[k - 1]!.time - 1)).toBeLessThanOrEqual(0.001); });
    expect(beats.slice(i7 + 1).every((b) => b.bar <= 2)).toBe(true);
  });

  it('하9: 들리는 위치가 구간 밖이면 여전히 false(재생기가 구간 첫 마디로 옮김), 취소 없음', () => {
    const st = createScheduler({ arrangement: arr(), bpm: 60, startTime: 0, tuning: 'standard' });
    run(st, 0, 10.5);
    expect(setLoop(st, { startBar: 0, endBar: 1 }, 10.5)).toBe(false);
    expect(st.cutAt).toBeNull();
  });
});

