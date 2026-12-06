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
