// 튜너 줄 고정 UI(재작업 2차): 고정 토글 규칙, 고정 안내 문구, 자동 모드의 '여러 줄 울림' 상태 표시
import { describe, it, expect } from 'vitest';
import { tunerView, nextLock, lockLabel } from '../../src/ui/format.ts';
import type { TunerResult } from '../../src/dsp/tuner.ts';

describe('줄 고정', () => {
  it('같은 줄을 다시 누르면 자동, 다른 줄이면 그 줄', () => {
    expect(nextLock(null, 1)).toBe(1);
    expect(nextLock(1, 1)).toBeNull();
    expect(nextLock(1, 3)).toBe(3);
  });
  it('고정 안내', () => {
    expect(lockLabel(null, ['G', 'C', 'E', 'A'])).toBe('자동 인식');
    expect(lockLabel(4, ['G', 'C', 'E', 'A'])).toBe('4번 줄 G 고정 · 다시 누르면 자동');
    expect(lockLabel(1, ['G', 'C', 'E', 'A'])).toBe('1번 줄 A 고정 · 다시 누르면 자동');
  });
  it("엔진(A) status 'unsure' + unsure 'multi' → '여러 줄 울림 — 한 줄씩 튕기세요', 'settling' → '재는 중'", () => {
    const base = { time: 1, status: 'unsure', held: false, locked: null, frequency: null, string: null, cents: null, semitones: null, inTune: false } as const;
    expect(tunerView({ ...base, unsure: 'multi' } as unknown as TunerResult)).toMatchObject({ status: 'multi', statusText: '여러 줄 울림', guide: '한 줄씩 튕기세요', note: '–' });
    expect(tunerView({ ...base, unsure: 'settling' } as unknown as TunerResult)).toMatchObject({ status: 'multi', statusText: '재는 중', note: '–' });
  });
});

// 대표 요청(12. 18.): 줄을 고정한 채 다른 줄을 튕기면 '다른 줄 소리' 안내
import { createTuner as createTunerX, OTHER_STRING_FRAMES } from '../../src/dsp/tuner.ts';
import { tunerView as tunerViewX } from '../../src/ui/format.ts';

describe('줄 고정 중 다른 줄 소리 안내', () => {
  const sr = 48000;
  function sine(f: number, sec: number, amp = 0.3) {
    const x = new Float32Array(Math.round(sr * sec));
    for (let i = 0; i < x.length; i++) x[i] = amp * Math.sin((2 * Math.PI * f * i) / sr);
    return x;
  }
  function run(lock: number, f: number) {
    const t = createTunerX({ sampleRate: sr, tuning: 'standard', lockedString: lock });
    const x = sine(f, 1.0);
    const out = [];
    for (let i = 0; i < x.length; i += 128) { const r = t.push(x.subarray(i, i + 128)); if (r) out.push(r); }
    return out;
  }

  it('1번 줄(A) 고정 + 3번 줄(C4) 소리 → otherString 3, 화면 문구', () => {
    const rs = run(1, 261.63);
    const last = rs[rs.length - 1]!;
    expect(last.status).toBe('none');
    expect(last.otherString).toBe(3);
    const v = tunerViewX(last);
    expect(v.statusText).toBe('다른 줄 소리');
    expect(v.guide).toContain('지금은 3번 줄 소리입니다');
    expect(v.guide).toContain('1번 줄 단추를 다시 눌러 고정을 푸세요');
    // 처음 몇 프레임은 알리지 않는다(잠깐 스친 소리에 깜박이지 않게)
    expect(rs.slice(0, OTHER_STRING_FRAMES - 1).every((r) => !r.otherString)).toBe(true);
  });

  it('고정한 줄 자체를 튕기면 안내 없이 평소처럼 잰다', () => {
    const rs = run(1, 442);
    const last = rs[rs.length - 1]!;
    expect(last.string?.number).toBe(1);
    expect(last.otherString ?? null).toBeNull();
  });

  it('줄 사이 어중간한 음(어느 줄과도 50센트 넘게 차이)은 다른 줄로 단정하지 않음', () => {
    const rs = run(1, 300); // C4(262)와 E4(330) 사이
    expect(rs.every((r) => !r.otherString)).toBe(true);
  });

  it('자동 인식 모드에는 이 안내가 없음', () => {
    const t = createTunerX({ sampleRate: sr, tuning: 'standard' });
    const x = sine(261.63, 1.0);
    let last;
    for (let i = 0; i < x.length; i += 128) { const r = t.push(x.subarray(i, i + 128)); if (r) last = r; }
    expect(last!.otherString ?? null).toBeNull();
    expect(last!.string?.number).toBe(3);
  });
});

import { karplusStrong, addNoise } from '../gen/index.ts';

describe('줄 고정 중 다른 줄 소리 안내(실제 줄 소리 흉내 + 잡음)', () => {
  const sr = 48000;
  const pluck = (f0: number, seed: number) => addNoise(karplusStrong({ f0, sampleRate: sr, duration: 1.5, seed }), { snrDb: 25, kind: 'pink', seed: seed + 1 }).mixed;
  function results(lock: number, x: Float32Array) {
    const t = createTunerX({ sampleRate: sr, tuning: 'standard', lockedString: lock });
    const out = [];
    for (let i = 0; i < x.length; i += 128) { const r = t.push(x.subarray(i, i + 128)); if (r) out.push(r); }
    return out;
  }
  it.each([
    [1, 329.63, 2], [1, 261.63, 3], [2, 440, 1], [3, 440, 1], [2, 261.63, 3],
  ] as const)('%i번 줄 고정, %f Hz 튕김 → %i번 줄 소리라고 알림', (lock, f, other) => {
    const rs = results(lock, pluck(f, 11 + other));
    // 첫 0.6초 안에 알리고, 그동안 고정 줄 값을 지어내지 않음
    const early = rs.filter((r) => r.time <= 0.6);
    expect(early.some((r) => r.otherString === other)).toBe(true);
    expect(early.filter((r) => r.status !== 'none' && !r.held).length).toBe(0);
  });
  it('고정한 줄이 많이 풀려 이웃 줄 음에 가까워도(1번 줄을 G로) 고정 줄 값으로 보여 줌', () => {
    const rs = results(1, pluck(392, 7));
    const shown = rs.filter((r) => r.status !== 'none');
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.every((r) => r.string?.number === 1)).toBe(true);
  });
});
