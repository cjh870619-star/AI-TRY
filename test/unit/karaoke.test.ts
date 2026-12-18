// 연습 화면 노래방식 가사(대표 요청 12. 18.)
import { describe, it, expect } from 'vitest';
import { karaokeView } from '../../src/practice/karaoke.ts';
import { buildPracticeEvents } from '../../src/practice/model.ts';
import { parseChordPro } from '../../src/music/index.ts';

const CHO = '{time: 4/4}\n[C:4]하나 [G7:4]둘\n[C:2]셋 [F:2]넷 [C:4]다섯\n';
const lines = parseChordPro(CHO).doc.lines;
const plan = buildPracticeEvents(CHO, '4/4');

describe('karaokeView', () => {
  it('첫 박: 지금 줄 = 1줄, 첫 칸 강조, 다음 줄 = 2줄', () => {
    const v = karaokeView(lines, plan.lineOf, 0);
    expect(v.now?.parts.map((p) => p.chord)).toEqual(['C', 'G7']);
    expect(v.on).toBe(0);
    expect(v.next?.parts.map((p) => p.chord)).toEqual(['C', 'F', 'C']);
  });
  it('5번째 박은 G7 칸, 1줄 마지막 박까지 다음 줄은 2줄', () => {
    expect(karaokeView(lines, plan.lineOf, 4).on).toBe(1);
    expect(karaokeView(lines, plan.lineOf, 7).next?.line).toBe(karaokeView(lines, plan.lineOf, 8).now?.line);
  });
  it('2줄: 박 2개짜리 칸도 정확히(셋 → 넷 → 다섯), 마지막 줄은 다음 줄 없음', () => {
    expect(karaokeView(lines, plan.lineOf, 8).on).toBe(0);
    expect(karaokeView(lines, plan.lineOf, 10).on).toBe(1);
    expect(karaokeView(lines, plan.lineOf, 12).on).toBe(2);
    expect(karaokeView(lines, plan.lineOf, 15).next).toBeNull();
  });
  it('카운트인 중에는 첫 줄만 보이고 강조 칸 없음', () => {
    const v = karaokeView(lines, plan.lineOf, 0, true);
    expect(v.on).toBe(-1);
    expect(v.now?.line).toBe(plan.lineOf[0]);
  });
  it('박 표기 없는 코드가 있으면 칸 강조를 하지 않음(줄은 보임)', () => {
    const cho = '[C]가나 [G7]다라\n[F]마바\n';
    const p = buildPracticeEvents(cho, '4/4');
    const v = karaokeView(parseChordPro(cho).doc.lines, p.lineOf, 1);
    expect(v.now).not.toBeNull();
    expect(v.on).toBe(-1);
  });
  it('다음 줄까지 남은 박: 첫 박 8, 7번째 박 1, 마지막 줄은 null(대표 요청: 다음 줄 미리 알림)', () => {
    expect(karaokeView(lines, plan.lineOf, 0).toNext).toBe(8);
    expect(karaokeView(lines, plan.lineOf, 7).toNext).toBe(1);
    expect(karaokeView(lines, plan.lineOf, 15).toNext).toBeNull();
  });
});
