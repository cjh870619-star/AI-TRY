// 12. 19. 홍보 전 R1: 앱 안 브라우저 판별과 바깥 브라우저로 여는 주소
import { describe, it, expect } from 'vitest';
import { inAppBrowser, inAppText, openOutsideUrl } from '../../src/ui/device.ts';

const IPH = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const AND = 'Mozilla/5.0 (Linux; Android 14; SM-S921N Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36';

describe('inAppBrowser', () => {
  it('카카오톡·인스타·스레드·밴드·페이스북·네이버·라인을 구분한다', () => {
    expect(inAppBrowser(`${IPH} KAKAOTALK 10.4.5`)).toBe('카카오톡');
    expect(inAppBrowser(`${AND} KAKAOTALK/10.4.5`)).toBe('카카오톡');
    expect(inAppBrowser(`${IPH} Instagram 300.0.0.0 (iPhone14,5; iOS 17_0)`)).toBe('인스타그램');
    expect(inAppBrowser(`${IPH} Barcelona 300.0.0 (iPhone14,5; iOS 17_0)`)).toBe('스레드');
    expect(inAppBrowser(`${AND} BAND/14.1.0`)).toBe('밴드');
    expect(inAppBrowser(`${IPH} [FBAN/FBIOS;FBAV/440.0]`)).toBe('페이스북');
    expect(inAppBrowser(`${IPH} NAVER(inapp; search; 2000; 12.0.0)`)).toBe('네이버');
    expect(inAppBrowser(`${IPH} Safari Line/13.0.0`)).toBe('라인');
  });
  it('이름 모를 안드로이드 웹뷰는 "앱"으로 본다', () => {
    expect(inAppBrowser(AND)).toBe('앱');
  });
  it('일반 사파리·크롬·삼성 인터넷은 null', () => {
    expect(inAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')).toBeNull();
    expect(inAppBrowser('Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36')).toBeNull();
    expect(inAppBrowser('Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36')).toBeNull();
    expect(inAppBrowser('')).toBeNull();
  });
});

describe('openOutsideUrl·inAppText', () => {
  const href = 'https://cjh870619-star.github.io/WassupUkulele/?x=1';
  it('카카오톡은 openExternal, 안드로이드는 크롬 intent, 아이폰 다른 앱은 없음', () => {
    expect(openOutsideUrl('카카오톡', href, 'ios')).toBe(`kakaotalk://web/openExternal?url=${encodeURIComponent(href)}`);
    expect(openOutsideUrl('밴드', href, 'android')).toBe('intent://cjh870619-star.github.io/WassupUkulele/?x=1#Intent;scheme=https;package=com.android.chrome;end');
    expect(openOutsideUrl('인스타그램', href, 'ios')).toBeNull();
  });
  it('아이폰 다른 앱은 단추 없이 메뉴 안내만', () => {
    const t = inAppText('인스타그램', 'ios');
    expect(t.button).toBeNull();
    expect(t.body).toContain('사파리로 열기');
    expect(t.body.length).toBeLessThan(70);
    expect(inAppText('카카오톡', 'android').button).toBe('크롬에서 열기');
  });
});

describe('이 앱에 대해(R7)', () => {
  it('무료·광고 없음·소스 주소·문의가 있고 실명은 없다', async () => {
    const { h } = await import('preact');
    const { renderToString } = await import('preact-render-to-string');
    const { AboutScreen, SOURCE_URL } = await import('../../src/ui/AboutScreen.tsx');
    const html = renderToString(h(AboutScreen, { onClose: () => {} }));
    expect(html).toContain('무료입니다. 광고를 넣지 않습니다.');
    expect(html).toContain(SOURCE_URL);
    expect(html).toContain('mailto:');
    expect(html).toContain('AI 도구와 함께');
    expect(html).not.toMatch(/장재훈|cjh870619-star\/AI-TRY/);
  });
});

describe('R12 바깥 브라우저로 넘길 주소', () => {
  it('처음 주소에 수업 묶음·곡 링크가 있었으면 그 주소를 넘긴다', async () => {
    const { outsideHref } = await import('../../src/ui/InAppNotice.tsx');
    expect(outsideHref('https://a.example/W/#lesson=abc', 'https://a.example/W/')).toBe('https://a.example/W/#lesson=abc');
    expect(outsideHref('https://a.example/W/#import=xyz', 'https://a.example/W/')).toBe('https://a.example/W/#import=xyz');
    expect(outsideHref('https://a.example/W/', 'https://a.example/W/?x')).toBe('https://a.example/W/?x');
  });
});
