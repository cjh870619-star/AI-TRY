// 연습 전 튜닝 점검(신3 재작업): 화면이 지시한 줄을 기대 줄로 삼아 ±250센트까지 인식, 최근 3초 창만 유지(신6)
import { describe, it, expect } from 'vitest';
import { TuneCheck, TUNE_MATCH_CENTS } from '../../src/practice/tune-check.ts';
import { calibSequence } from '../gen/eval-fixtures.ts';
import { karplusStrong } from '../gen/index.ts';

const SR = 48000;
const NOM = [392, 261.63, 329.63, 440];
function feed(t: TuneCheck, x: Float32Array) {
  let st = t.step();
  for (let i = 0; i < x.length; i += 1024) { t.push(x.subarray(i, Math.min(x.length, i + 1024))); if ((i / 1024) % 12 === 0) st = t.step(); }
  return t.step() ?? st;
}
/** 줄 idx를 cents만큼 어긋나게 1.5초씩 n번 튕긴 소리(앞 0.5초 조용) */
function plucks(seq: [number, number][]): Float32Array {
  const lead = Math.round(0.5 * SR), each = Math.round(1.6 * SR);
  const x = new Float32Array(lead + each * seq.length);
  seq.forEach(([idx, c], k) => x.set(karplusStrong({ f0: NOM[idx]! * Math.pow(2, c / 1200), sampleRate: SR, duration: 1.5, seed: 10 + k, peak: 0.5 }), lead + k * each));
  return x;
}

describe('TuneCheck (줄을 하나씩 안내)', () => {
  it('4 open strings in tune → done, nothing off (48k·44.1k)', () => {
    for (const sr of [48000, 44100]) {
      const st = feed(new TuneCheck(sr, 'standard'), calibSequence(sr));
      expect(st.done).toBe(true);
      expect(st.off).toEqual([]);
      for (const c of st.cents) expect(Math.abs(c!)).toBeLessThan(3);
    }
  });
  it('reference A4 445 Hz → every string about −20 cents → off', () => {
    const st = feed(new TuneCheck(SR, 'standard', 445), calibSequence(SR));
    expect(st.done).toBe(true);
    expect(st.off).toEqual([0, 1, 2, 3]);
    for (const c of st.cents) expect(c!).toBeCloseTo(-19.6, 0);
  });
  it.each([-100, -150, -200, 95, 240])('지시한 줄(A)이 %i센트 어긋나도 그 줄로 인식', (c) => {
    const t = new TuneCheck(SR, 'standard');
    t.setCurrent(3);
    const st = feed(t, plucks([[3, c]]));
    expect(st.cents[3]!).toBeCloseTo(c, 0);
    expect(st.off).toEqual([3]);
    expect(st.cents.slice(0, 3)).toEqual([null, null, null]); // 다른 줄로 오인하지 않음
  });
  it('순서대로 안내: G 측정이 끝나야 C를 기다림, 지시와 다른 줄(반음 2.5 넘게 차이)은 세지 않고 횟수만 셈', () => {
    const t = new TuneCheck(SR, 'standard');
    expect(t.step().current).toBe(0);
    const st = feed(t, plucks([[1, 0], [0, 0], [1, -150]])); // C(지시 아님) → G → C −150
    expect(st.cents[0]!).toBeCloseTo(0, 0);
    expect(st.cents[1]!).toBeCloseTo(-150, 0);
    expect(st.current).toBe(2);
    expect(t.totalRejected).toBeGreaterThanOrEqual(1); // G를 기다릴 때 친 C는 G로 세지 않음
  });
  it('±250센트 밖(다른 줄을 튕김)은 인식하지 않음', () => {
    expect(TUNE_MATCH_CENTS).toBe(250);
    const t = new TuneCheck(SR, 'standard');
    t.setCurrent(3);
    const st = feed(t, plucks([[3, -300]]));
    expect(st.cents[3]).toBeNull();
    expect(st.rejected).toBe(1);
  });
  it('잡음만 있는 구간의 갑작스러운 시작(마이크 켜짐)은 줄로 세지 않음', () => {
    const x = new Float32Array(Math.round(3 * SR));
    let seed = 1; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296) - 0.5;
    for (let i = Math.round(0.8 * SR); i < x.length; i++) x[i] = rnd() * 0.02;
    const st = feed(new TuneCheck(SR, 'standard'), x);
    expect(st.cents).toEqual([null, null, null, null]);
    expect(st.rejected).toBe(0);
  });
  it('신6: 오래 켜 두어도 버퍼는 최근 창만 유지, step 시간 일정', () => {
    const t = new TuneCheck(SR, 'standard');
    const noise = new Float32Array(1024);
    let worst = 0;
    for (let i = 0; i < (240 * SR) / 1024; i++) {
      t.push(noise);
      if (i % 12 === 0) { const a = performance.now(); t.step(); worst = Math.max(worst, performance.now() - a); }
    }
    t.step();
    expect(t.bufferedSeconds).toBeLessThanOrEqual(4);
    expect(worst).toBeLessThan(50);
  });
});
