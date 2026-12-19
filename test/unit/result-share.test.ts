// 리텐션 1차 ④: 선생님께 보내는 글(점수는 기본 끔)
import { describe, it, expect } from 'vitest';
import { normalizeShareOpts, resultShareText, shareText } from '../../src/practice/result-share.ts';

const base = { title: '아리랑', date: '12. 19.', durationSec: 372, chordPct: 82, timingPct: 75, hardBars: [5, 6], hardChord: 'F' };
describe('보낼 글', () => {
  it('기본: 점수·어려운 곳 없이', () => {
    const t = resultShareText({ ...base, improved: ['박자'] }, { score: false, hard: false });
    expect(t).toBe('🎵 아리랑 연습했습니다 (12. 19.)\n연습 시간 6분 · 지난번보다 박자가 좋아졌습니다\n— Wassup Ukulele');
    expect(t).not.toMatch(/%/);
  });
  it('좋아진 게 없으면 그 말을 빼고, 둘 다면 코드와 박자', () => {
    expect(resultShareText(base, { score: false, hard: false })).toContain('연습 시간 6분\n');
    expect(resultShareText({ ...base, improved: ['코드', '박자'] }, { score: false, hard: false })).toContain('코드와 박자가 좋아졌습니다');
  });
  it('고르면 점수·어려웠던 곳, 묶음 이름은 첫 줄', () => {
    const t = resultShareText({ ...base, lessonTitle: '화요반 3주차', durationSec: 20 }, { score: true, hard: true });
    expect(t.split('\n')).toEqual(['[화요반 3주차]', '🎵 아리랑 연습했습니다 (12. 19.)', '연습 시간 1분 미만', '코드 82% · 박자 75%', '여기가 어려웠어요: 5·6마디, F 코드', '— Wassup Ukulele']);
  });
  it('저장된 고르기 값 검사(기본 끔)', () => {
    expect(normalizeShareOpts(null)).toEqual({ score: false, hard: false });
    expect(normalizeShareOpts({ score: true, hard: 'y' })).toEqual({ score: true, hard: false });
  });
  it('공유 창 없으면 복사, 취소는 cancelled', async () => {
    let copied = '';
    expect(await shareText('x', { clipboard: { writeText: async (s: string) => { copied = s; } } as unknown as Clipboard })).toBe('copied');
    expect(copied).toBe('x');
    expect(await shareText('x', { share: async () => { throw Object.assign(new Error(), { name: 'AbortError' }); } })).toBe('cancelled');
    expect(await shareText('x', { share: async () => undefined })).toBe('shared');
  });
});
