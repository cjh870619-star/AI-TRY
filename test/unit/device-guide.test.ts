// 무료판 D1·D2: 기기 판별(아이폰·갤럭시 크롬·삼성 인터넷)과 기기별 안내 문구
import { describe, it, expect } from 'vitest';
import {
  addToHomeText, browserName, detectPlatform, micDeniedText, micDeniedTunerText, screenLockPath, sendSheetHowTo,
  silentModeText, storageFullText, storageUnavailableText, unsupportedText, type Platform,
} from '../../src/ui/device.ts';
import { capabilityNotices } from '../../src/accomp/platform.ts';

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0 Mobile/15E148 Safari/604.1',
  ipados: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
  galaxyChrome: 'Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  galaxySamsung: 'Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36',
  galaxyWhale: 'Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Whale/3.25.0.0 Mobile Safari/537.36',
  pixel: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  desktop: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};
const IOS: Platform = { os: 'ios', browser: 'safari' };
const CHROME: Platform = { os: 'android', browser: 'chrome' };
const SAMSUNG: Platform = { os: 'android', browser: 'samsung' };
const OTHER: Platform = { os: 'other', browser: 'other' };
const ALL = [IOS, CHROME, SAMSUNG, OTHER];

describe('detectPlatform', () => {
  it('아이폰 사파리', () => expect(detectPlatform(UA.iphone)).toEqual(IOS));
  it('아이폰의 크롬도 iOS(경로는 사파리 기준)', () => expect(detectPlatform(UA.iphoneChrome).os).toBe('ios'));
  it('아이패드OS(데스크톱 UA + 터치)', () => expect(detectPlatform(UA.ipados, 5).os).toBe('ios'));
  it('갤럭시 크롬', () => expect(detectPlatform(UA.galaxyChrome)).toEqual(CHROME));
  it('갤럭시 삼성 인터넷(UA에 Chrome도 있지만 삼성 인터넷으로 본다)', () => expect(detectPlatform(UA.galaxySamsung)).toEqual(SAMSUNG));
  it('갤럭시 웨일은 안드로이드 기타 브라우저', () => expect(detectPlatform(UA.galaxyWhale)).toEqual({ os: 'android', browser: 'other' }));
  it('픽셀 크롬', () => expect(detectPlatform(UA.pixel)).toEqual(CHROME));
  it('데스크톱은 other', () => expect(detectPlatform(UA.desktop)).toEqual(OTHER));
  it('UA가 이상해도 예외 없이 other', () => expect(detectPlatform(undefined as unknown as string)).toEqual(OTHER));
});

describe('기기별 문구(D2)', () => {
  it('브라우저 이름', () => {
    expect(browserName(IOS)).toBe('사파리');
    expect(browserName(CHROME)).toBe('크롬');
    expect(browserName(SAMSUNG)).toBe('삼성 인터넷');
  });
  it('마이크 거부: 아이폰은 Safari 설정, 갤럭시는 주소창 권한과 휴대폰 설정 앱 권한', () => {
    expect(micDeniedText(IOS)).toContain('Safari > 마이크');
    for (const p of [CHROME, SAMSUNG]) {
      const t = micDeniedText(p);
      expect(t).not.toContain('Safari');
      expect(t).toContain('권한 > 마이크');
      expect(t).toContain('휴대폰 설정 > 애플리케이션');
    }
    expect(micDeniedText(CHROME)).toContain('Chrome');
    expect(micDeniedText(SAMSUNG)).toContain('삼성 인터넷');
  });
  it('갤럭시 홈 화면 앱(주소창 없음)은 브라우저에서 주소를 열어 권한을 바꾸게 한다', () => {
    expect(micDeniedText(CHROME, true)).toContain('크롬에서 이 앱 주소를 열고');
    expect(micDeniedText(SAMSUNG, true)).toContain('삼성 인터넷에서 이 앱 주소를 열고');
    expect(micDeniedText(CHROME, false)).not.toContain('이 앱 주소를 열고');
  });
  it('튜너 마이크 안내도 기기 경로', () => {
    expect(micDeniedTunerText(IOS)).toContain('Safari');
    expect(micDeniedTunerText(CHROME)).not.toContain('Safari');
    expect(micDeniedTunerText(CHROME)).toContain('권한 > 마이크');
  });
  it('미지원 브라우저: 갤럭시에는 크롬·삼성 인터넷을 권한다', () => {
    expect(unsupportedText(IOS)).toContain('사파리');
    expect(unsupportedText(CHROME)).toContain('삼성 인터넷');
    expect(unsupportedText(CHROME)).not.toContain('아이폰');
  });
  it('화면 자동 꺼짐 경로', () => {
    expect(screenLockPath(IOS)).toContain('자동 잠금');
    expect(screenLockPath(SAMSUNG)).toContain('화면 자동 꺼짐 시간');
  });
  it('홈 화면 추가: 사파리 공유 / 크롬 메뉴 / 삼성 인터넷 메뉴', () => {
    expect(addToHomeText(IOS)).toContain('공유 버튼');
    expect(addToHomeText(CHROME)).toContain('⋮');
    expect(addToHomeText(SAMSUNG)).toContain('현재 페이지 추가');
  });
  it('무음 안내: 아이폰만 무음 스위치, 갤럭시는 미디어 음량', () => {
    expect(silentModeText(IOS)).toContain('무음 스위치');
    expect(silentModeText(CHROME)).toContain('미디어 음량');
    expect(silentModeText(CHROME)).not.toContain('아이폰');
  });
  it('저장 안내도 기기 이름을 맞춘다', () => {
    expect(storageFullText(IOS)).toContain('아이폰');
    expect(storageFullText(CHROME)).not.toContain('아이폰');
    expect(storageUnavailableText(CHROME)).not.toContain('사파리');
  });
  it('악보 보내기: 갤럭시는 공유 메뉴 → Wassup Ukulele', () => {
    expect(sendSheetHowTo(IOS)).toContain('우쿨렐레로 보내기');
    expect(sendSheetHowTo(SAMSUNG)).toContain("'공유' → 'Wassup Ukulele'");
  });
  it('갤럭시 문구에는 아이폰 전용 표현이 없다', () => {
    for (const p of [CHROME, SAMSUNG]) {
      const all = [micDeniedText(p), micDeniedTunerText(p), unsupportedText(p), screenLockPath(p), addToHomeText(p), silentModeText(p), storageFullText(p), storageUnavailableText(p), sendSheetHowTo(p)].join(' ');
      for (const w of ['아이폰', 'Safari', '사파리', '단축어', '무음 스위치']) expect(all).not.toContain(w);
    }
  });
  it('과장 표현 없음', () => {
    for (const p of ALL) {
      const all = [micDeniedText(p), addToHomeText(p), silentModeText(p), unsupportedText(p)].join(' ');
      for (const w of ['혁신적', '압도적', '최고', '완벽']) expect(all).not.toContain(w);
    }
  });
});

describe('반주 미지원 기능 안내(capabilityNotices)', () => {
  it('갤럭시에는 무음 스위치 대신 미디어 음량 안내', () => {
    const t = capabilityNotices({ hasWakeLock: true, hasAudioSession: false }, CHROME).join(' ');
    expect(t).toContain('미디어 음량');
    expect(t).not.toContain('무음 스위치');
  });
  it('아이폰(오디오 세션 없음)은 기존대로 무음 스위치', () => {
    expect(capabilityNotices({ hasWakeLock: true, hasAudioSession: false }, IOS).join(' ')).toContain('무음 스위치');
  });
});
