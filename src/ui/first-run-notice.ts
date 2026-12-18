/**
 * 첫 화면 안내(마케팅 GATE 1 FIX 2건): ① 기기별 사용 안내(무료판: 아이폰·갤럭시) ② 악보 없이 내장곡으로 30초 체험 진입.
 * 문구만 다루는 순수 모듈이라 기기 판별·문구를 단위 시험에서 직접 확인한다.
 */

import { addToHomeText, detectPlatform, type DeviceBrowser } from './device.ts';

/** 안내를 닫았는지 저장하는 키(테마 사본과 같은 uke.* 규칙) */
export const FIRST_RUN_NOTICE_KEY = 'uke.firstRunNotice.v1';

export type DeviceHint = 'ios' | 'android' | 'other';

/**
 * 기기 판별(무료판 D1: 안드로이드 추가). 자세한 판별·기기별 문구는 ./device.ts.
 * iOS의 모든 브라우저는 WebKit이라 아이폰은 사파리 기준으로 안내한다.
 */
export function deviceHint(ua: string, maxTouchPoints = 0): DeviceHint {
  return detectPlatform(ua, maxTouchPoints).os;
}

export interface NoticeText { title: string; body: string; tryLabel: string; }

const TRY = '악보를 가져오지 않아도 내장곡으로 바로 연습할 수 있습니다.';

/** 기기에 맞는 문구. 안내 문구는 마케팅 카피(03-assets)와 같은 사실만 쓴다. browser는 안드로이드 홈 화면 추가 경로용 */
export function noticeText(hint: DeviceHint, browser: DeviceBrowser = 'chrome'): NoticeText {
  if (hint === 'ios') {
    return {
      title: '아이폰은 사파리에서 쓰세요',
      body: `${addToHomeText({ os: 'ios', browser: 'safari' })} ${TRY}`,
      tryLabel: '내장곡으로 30초 체험',
    };
  }
  if (hint === 'android') {
    return {
      title: '갤럭시는 크롬이나 삼성 인터넷에서 쓰세요',
      body: `${addToHomeText({ os: 'android', browser })} ${TRY}`,
      tryLabel: '내장곡으로 30초 체험',
    };
  }
  return {
    title: '휴대폰에서 열어 주세요',
    body: '이 앱은 마이크로 소리를 듣습니다. 아이폰은 사파리, 갤럭시는 크롬이나 삼성 인터넷에서 여세요. 다른 기기에서는 조율·채점이 동작하지 않을 수 있습니다.',
    tryLabel: '내장곡으로 30초 체험',
  };
}

/** 저장값('1')이면 닫은 것으로 본다. 읽기 실패(사생활 보호 모드 등)는 닫히지 않은 것으로 본다 */
export function isNoticeDismissed(read: (key: string) => string | null): boolean {
  try {
    return read(FIRST_RUN_NOTICE_KEY) === '1';
  } catch {
    return false;
  }
}
