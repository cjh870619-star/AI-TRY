// 첫 화면 인트로(대표 요청 12. 18.)
import { describe, it, expect } from 'vitest';
import { INTRO_MS, INTRO_MS_REDUCED, introDuration, shouldShowIntro } from '../../src/ui/intro/intro-policy.ts';

describe('인트로 표시 규칙', () => {
  it('새 세션이면 보이고, 같은 세션에서 다시 열면 안 보임', () => {
    expect(shouldShowIntro({ seen: false, webdriver: false, testOn: false })).toBe(true);
    expect(shouldShowIntro({ seen: true, webdriver: false, testOn: false })).toBe(false);
  });
  it('자동 시험에서는 기본으로 끄고, 시험 표시가 있으면 켬', () => {
    expect(shouldShowIntro({ seen: false, webdriver: true, testOn: false })).toBe(false);
    expect(shouldShowIntro({ seen: false, webdriver: true, testOn: true })).toBe(true);
  });
  it('길이: 2초 안, 움직임 줄이기면 더 짧게', () => {
    expect(introDuration(false)).toBe(INTRO_MS);
    expect(INTRO_MS).toBeLessThanOrEqual(2000);
    expect(introDuration(true)).toBe(INTRO_MS_REDUCED);
    expect(INTRO_MS_REDUCED).toBeLessThan(INTRO_MS);
  });
});
