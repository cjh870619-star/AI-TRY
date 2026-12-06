// 보안 r2 N3: 미리보기 요약은 전체 문서를 화면용으로 풀지 않고 한 번 훑어 센다(칩 최대 50개 + 'N개 더')
import { describe, it, expect } from 'vitest';
import { previewSummary, CHIP_MAX } from '../../src/ui/preview-summary.ts';

describe('previewSummary', () => {
  it('고유 코드(등장 순)·가사 줄 수·운지 없는 코드', () => {
    const s = previewSummary('{title: x}\n[C:4]가나 [G7]다라\n# 주석\n[Gadd11]마바\n\n[C]사아\n');
    expect(s.chords).toEqual(['C', 'G7', 'Gadd11']);
    expect(s.totalChords).toBe(3);
    expect(s.lyricLines).toBe(3);
    expect(s.noShape).toEqual(['Gadd11']);
  });
  it('고유 코드가 많아도 앞 50개만 보관하고 전체 수는 셈, 12만 개도 빠르게', () => {
    expect(CHIP_MAX).toBe(50);
    const text = Array.from({ length: 120_000 }, (_, i) => `[Q${i}]가`).join('\n');
    const t0 = performance.now();
    const s = previewSummary(text);
    const ms = performance.now() - t0;
    expect(s.chords.length).toBe(50);
    expect(s.totalChords).toBe(120_000);
    expect(s.lyricLines).toBe(120_000);
    expect(ms).toBeLessThan(500);
  });
});
