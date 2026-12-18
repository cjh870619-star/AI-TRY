// 마케팅 GATE 1 FIX 2건: 첫 화면의 아이폰 전용 고지 + 내장곡 바로 해 보기 진입
import { describe, it, expect } from 'vitest';
import { deviceHint, noticeText, isNoticeDismissed, FIRST_RUN_NOTICE_KEY } from '../../src/ui/first-run-notice.ts';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const IPAD_OS = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36';

describe('deviceHint', () => {
  it('아이폰 UA는 ios', () => {
    expect(deviceHint(IPHONE)).toBe('ios');
  });
  it('아이패드OS(데스크톱 UA + 터치)는 ios로 본다', () => {
    expect(deviceHint(IPAD_OS, 5)).toBe('ios');
  });
  it('같은 UA라도 터치가 없으면 다른 기기(맥)로 본다', () => {
    expect(deviceHint(IPAD_OS, 0)).toBe('other');
  });
  it('안드로이드는 android(무료판 D1)', () => {
    expect(deviceHint(ANDROID)).toBe('android');
  });
  it('데스크톱 크롬은 other', () => {
    expect(deviceHint('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36')).toBe('other');
  });
});

describe('noticeText', () => {
  it('아이폰에는 사파리 사용과 홈 화면 추가, 바로 해 보기을 안내한다', () => {
    const t = noticeText('ios');
    expect(t.title).toContain('아이폰은 사파리');
    expect(t.tryLabel).toBe('내장곡으로 바로 해 보기');
    expect(t.body).toContain('홈 화면에 추가');
    expect(t.body).toContain('공유 버튼');
  });
  it('갤럭시에는 크롬·삼성 인터넷 사용과 그 브라우저의 홈 화면 추가 경로를 안내한다(D1)', () => {
    const t = noticeText('android');
    expect(t.title).toContain('크롬이나 삼성 인터넷');
    expect(t.title).not.toContain('아이폰');
    expect(t.body).toContain('홈 화면에 추가');
    expect(t.body).not.toContain('사파리');
    expect(noticeText('android', 'samsung').body).toContain('현재 페이지 추가');
    expect(t.tryLabel).toBe('내장곡으로 바로 해 보기');
  });
  it('그 밖의 기기에는 아이폰·갤럭시 둘 다 안내한다', () => {
    const t = noticeText('other');
    expect(t.title).toContain('휴대폰에서 열어');
    expect(t.body).toContain('사파리');
    expect(t.body).toContain('삼성 인터넷');
    expect(t.tryLabel).toBe('내장곡으로 바로 해 보기');
  });
  it('과장 표현을 쓰지 않는다(금지어 검사)', () => {
    for (const hint of ['ios', 'android', 'other'] as const) {
      const text = Object.values(noticeText(hint)).join(' ');
      for (const banned of ['혁신적', '압도적', '최고', '완벽', '게임 체인저']) expect(text).not.toContain(banned);
    }
  });
});

describe('isNoticeDismissed', () => {
  it('저장값 1이면 닫힌 것', () => {
    expect(isNoticeDismissed((k) => (k === FIRST_RUN_NOTICE_KEY ? '1' : null))).toBe(true);
  });
  it('값이 없으면 닫히지 않은 것', () => {
    expect(isNoticeDismissed(() => null)).toBe(false);
  });
  it('읽기 실패는 닫히지 않은 것으로 본다', () => {
    expect(isNoticeDismissed(() => { throw new Error('blocked'); })).toBe(false);
  });
});

describe('체험 단추 문구', () => {
  it('측정하지 않은 시간 약속(30초)을 쓰지 않는다', () => {
    for (const h of ['ios', 'android', 'other'] as const) {
      expect(noticeText(h).tryLabel).not.toMatch(/\d+\s*초/);
    }
  });
});
