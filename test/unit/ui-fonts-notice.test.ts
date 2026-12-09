// 7차 재작업(46, 검토 지적 9·PM 8): 글꼴 고지 — OFL 저작권 줄에 원본 파일명 꼬리 없음, 고친(부분집합) 글꼴은 원본 이름과 앱 안 이름을 함께 표시
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { FONT_NOTICE, fontNoticeTitle } from '../../src/ui/fonts/notice.ts';

const dir = new URL('../../src/ui/fonts/', import.meta.url);
const ofl = readdirSync(dir).filter((n) => /^OFL-.*\.txt$/.test(n));

describe('글꼴 고지', () => {
  it('OFL 파일 첫 줄은 저작권 줄 하나(원본 파일명 꼬리 ".ttf:" 없음), 본문은 OFL 1.1', () => {
    expect(ofl.length).toBeGreaterThanOrEqual(5);
    for (const f of ofl) {
      const t = readFileSync(new URL(f, dir), 'utf8');
      expect(t.split('\n')[0], f).toMatch(/^Copyright /);
      expect(t, f).not.toMatch(/\.ttf:/);
      expect(t, f).toContain('SIL OPEN FONT LICENSE Version 1.1');
    }
  });
  it('모든 OFL 파일에 고지 제목이 있음', () => {
    for (const f of ofl) expect(Object.keys(FONT_NOTICE), f).toContain(f.replace(/^OFL-|\.txt$/g, ''));
  });
  it('Pretendard는 고친 글꼴 UkeSansA(부분집합)임을 제목에 표시(OFL 예약 글꼴 이름 조건)', () => {
    const t = fontNoticeTitle('Pretendard');
    expect(t).toMatch(/Pretendard/);
    expect(t).toMatch(/UkeSansA/);
    expect(t).toMatch(/고친|수정/);
    expect(t).toMatch(/부분집합/);
    expect(t).toMatch(/OFL-1\.1$/);
  });
  it('♭·♯ 글꼴(UkeAcc)은 Noto Sans CJK를 고친 글꼴로 표시, 파일이 함께 있음', () => {
    expect(fontNoticeTitle('NotoSansCJK')).toMatch(/Noto Sans CJK.*UkeAcc/);
    expect(readdirSync(dir).filter((n) => /^U-acc-\d+\.woff2$/.test(n)).length).toBe(3);
  });
});
