import { describe, it, expect } from 'vitest';
import { TIPS, TIP_GROUPS, tipForPattern } from '../../src/tips/tips-content.ts';
import { getPattern } from '../../src/accomp/index.ts';
import { strumPattern } from '../../src/ui/strum.ts';

describe('알아두기 글', () => {
  it('id가 겹치지 않고, 모든 글이 있는 묶음에 속함', () => {
    expect(new Set(TIPS.map((t) => t.id)).size).toBe(TIPS.length);
    for (const t of TIPS) expect(TIP_GROUPS.some((g) => g.id === t.group)).toBe(true);
  });
  it('패턴 카드의 패턴은 반주 재생기·악보 표시에 같은 id로 있음', () => {
    for (const t of TIPS) for (const b of t.body) if ('pattern' in b) {
      expect(getPattern(b.pattern, b.timeSig).id).toBe(b.pattern);
      expect(strumPattern(b.pattern, b.timeSig).cells.length).toBeGreaterThan(0);
    }
  });
  it('곡 화면 연결: 패턴 글이 있으면 그 글, 없으면 손 움직임 글', () => {
    expect(tipForPattern('basic44', '4/4')).toBe('pattern-basic44');
    expect(tipForPattern('waltz34', '3/4')).toBe('pattern-waltz34');
    expect(tipForPattern('six8', '6/8')).toBe('strum-motion');
  });
  it('기계 말투·문장부호 점검: 줄표(—), 느낌표, 흔한 번역투가 없음', () => {
    const all = TIPS.flatMap((t) => [t.title, t.lead, ...t.body.flatMap((b) => ('p' in b ? [b.p] : 'note' in b ? [b.note] : 'steps' in b ? b.steps : []))]).join('\n');
    for (const bad of ['—', '!', '것이 중요합니다', '다양한', '효과적', '여러분', '살펴보', '알아봅시다']) expect(all, bad).not.toContain(bad);
  });
});
