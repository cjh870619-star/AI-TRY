// D11 개인정보·이용 안내: 본문 구조, 웹 페이지와 같은 글, 스냅숏(문안이 바뀌면 의도한 변경인지 확인)
import { describe, it, expect } from 'vitest';
import { PRIVACY_TITLE, parsePrivacy, privacyBlocks, privacyHtml, privacyText } from '../../src/privacy/privacy.ts';
import { CONTACT_EMAIL } from '../../src/config/operator.ts';

describe('개인정보·이용 안내', () => {
  const blocks = privacyBlocks();
  it('제목과 1~11번 항목', () => {
    expect(blocks[0]).toEqual({ kind: 'title', text: PRIVACY_TITLE });
    const hs = blocks.filter((b) => b.kind === 'h').map((b) => (b as { text: string }).text);
    expect(hs).toHaveLength(11);
    hs.forEach((h, i) => expect(h.startsWith(`${i + 1}. `)).toBe(true));
  });
  it('버전 A(이용 통계 5번, GoatCounter·핀란드·독일, 거부 방법)', () => {
    const t = privacyText();
    expect(t).toContain('**5. 이용 통계 (보내기를 고른 분만)**');
    expect(t).toContain('핀란드, 독일');
    expect(t).toContain("설정 → '이용 통계' → ‘보내지 않기’");
    expect(t).not.toContain('[개발 후 확정]');
    expect(t).not.toContain('[앱 주소]');
  });
  it('문의 메일은 운영자 설정 한 곳에서', () => {
    expect(privacyText().split(CONTACT_EMAIL).length - 1).toBe(3); // 1번·7번·11번
  });
  it('웹 페이지: 같은 본문, 스크립트 없음', () => {
    const html = privacyHtml(blocks);
    expect(html).toContain(`<h1>${PRIVACY_TITLE}</h1>`);
    expect(html).not.toMatch(/<script/i);
    expect(html).toContain("default-src 'none'");
    expect(html).toContain('<table>');
    // 주소 바로 뒤 한글('…html에서')은 링크에 들어가지 않음
    expect(html).toContain('<a href="https://cjh870619-star.github.io/WassupUkulele/privacy.html">');
    expect(html).not.toMatch(/href="[^"]*[가-힣]/);
  });
  it('표·목록 해석', () => {
    expect(parsePrivacy('**T**\n\n- a\n- b\n\n| x | y |\n|---|---|\n| 1 | 2 |\n')).toEqual([
      { kind: 'title', text: 'T' }, { kind: 'ul', items: ['a', 'b'] }, { kind: 'table', head: ['x', 'y'], rows: [['1', '2']] },
    ]);
  });
  it('본문 스냅숏', () => {
    expect(privacyText()).toMatchSnapshot();
  });
});
