// 12. 19. 홍보 전 F1: 공연 소식 보내기 글
import { describe, it, expect } from 'vitest';
import { appBaseUrl, stageShareText } from '../../src/stage/stage-share.ts';

describe('stageShareText', () => {
  it('시간·장소 없이: 이름·날짜·준비곡·앱 주소', () => {
    const t = stageShareText({ title: '목요반 발표회', date: '2026-12-31', songTitles: ['나는 행복한 사람', '뱃노래'], appUrl: 'https://x.example/app/' });
    expect(t).toBe("🎤 우쿨렐레 공연 소식\n목요반 발표회 · 12. 31.(목)\n준비곡: 나는 행복한 사람 · 뱃노래\n\n우쿨렐레 연습 앱 '와썹 우쿨렐레'에서 보냄\nhttps://x.example/app/");
  });
  it('시간·장소를 넣으면 같은 줄에, 제어 문자는 지우고 길이를 자른다', () => {
    const t = stageShareText({ title: '송년', date: '2026-12-31', songTitles: [], time: '오후\u202e 2시', place: 'ㄱ'.repeat(60) });
    expect(t.split('\n')[1]).toBe(`송년 · 12. 31.(목) · 오후 2시 · ${'ㄱ'.repeat(40)}`);
    expect(t).not.toContain('준비곡');
    expect(t.endsWith("'와썹 우쿨렐레'에서 보냄")).toBe(true);
  });
  it('준비곡이 많으면 5곡까지와 "외 N곡"', () => {
    const t = stageShareText({ title: 'a', date: '2027-01-02', songTitles: ['1', '2', '3', '4', '5', '6', '7'] });
    expect(t).toContain('준비곡: 1 · 2 · 3 · 4 · 5 외 2곡');
  });
  it('appBaseUrl은 쿼리·해시를 뺀다', () => {
    expect(appBaseUrl('https://a.example/W/?x=1#lesson=2')).toBe('https://a.example/W/');
    expect(appBaseUrl('not a url')).toBe('');
  });
});
