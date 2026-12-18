// 무료판 D5: 악보 글자 크기(시니어용 큰 글씨). 설정에 저장되고, 어떤 경로로 연 곡(기본곡·가져온 곡·링크로 받은 곡)이든 곡 화면에 같이 적용된다.
import { describe, it, expect } from 'vitest';
import { normalizeSettings, sheetSizeOf, sheetSizeStyle, SHEET_SIZES } from '../../src/store/index.ts';

describe('sheetSize 설정', () => {
  it('없으면 보통, 손상값도 보통', () => {
    expect(sheetSizeOf(undefined)).toBe('normal');
    expect(sheetSizeOf({})).toBe('normal');
    expect(sheetSizeOf({ sheetSize: 'huge' as never })).toBe('normal');
  });
  it('고른 값만 저장값에 남긴다(기존 저장값 모양 유지)', () => {
    expect(normalizeSettings({ tuning: 'standard', a4: 440, hand: 'right' })).not.toHaveProperty('sheetSize');
    expect(normalizeSettings({ sheetSize: 'large' }).sheetSize).toBe('large');
    expect(normalizeSettings({ sheetSize: 'xlarge' }).sheetSize).toBe('xlarge');
    expect(normalizeSettings({ sheetSize: 'zzz' })).not.toHaveProperty('sheetSize');
  });
  it('크게·아주 크게는 가사·코드 글자를 키운다(보통은 기본 토큰 그대로)', () => {
    expect(sheetSizeStyle('normal')).toBeUndefined();
    const l = sheetSizeStyle('large')!;
    const xl = sheetSizeStyle('xlarge')!;
    const px = (v: string | undefined) => Number(/^(\d+)px$/.exec(v ?? '')?.[1]);
    expect(px(l['--fs-lyric'])).toBeGreaterThan(20);
    expect(px(xl['--fs-lyric'])).toBeGreaterThan(px(l['--fs-lyric']));
    expect(px(xl['--fs-chord'])).toBeGreaterThan(px(l['--fs-chord']));
    expect(SHEET_SIZES.map((s) => s.value)).toEqual(['normal', 'large', 'xlarge']);
  });
});
