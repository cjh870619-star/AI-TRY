// 마케팅 GATE 1 FIX 2건: 첫 화면의 아이폰 전용 고지 + 내장곡 30초 체험 진입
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
  it('안드로이드는 other', () => {
    expect(deviceHint(ANDROID)).toBe('other');
  });
});

describe('noticeText', () => {
  it('아이폰에는 전용 고지와 30초 체험을 안내한다', () => {
    const t = noticeText('ios');
    expect(t.title).toContain('아이폰 사파리');
    expect(t.tryLabel).toContain('30초');
    expect(t.body).toContain('홈 화면');
  });
  it('다른 기기에는 아이폰 사파리에서 열라고 안내한다', () => {
    const t = noticeText('other');
    expect(t.title).toContain('아이폰 사파리에서 열어');
    expect(t.tryLabel).toContain('30초');
  });
  it('과장 표현을 쓰지 않는다(금지어 검사)', () => {
    for (const hint of ['ios', 'other'] as const) {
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
