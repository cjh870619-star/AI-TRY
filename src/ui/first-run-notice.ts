/**
 * 첫 화면 안내(마케팅 GATE 1 FIX 2건): ① 아이폰 사파리 전용 고지 ② 악보 없이 내장곡으로 30초 체험 진입.
 * 문구만 다루는 순수 모듈이라 기기 판별·문구를 단위 시험에서 직접 확인한다.
 */

/** 안내를 닫았는지 저장하는 키(테마 사본과 같은 uke.* 규칙) */
export const FIRST_RUN_NOTICE_KEY = 'uke.firstRunNotice.v1';

export type DeviceHint = 'ios' | 'other';

/**
 * iOS 여부. iOS의 모든 브라우저는 WebKit이라 "사파리 전용"은 곧 "iOS 전용"으로 안내한다.
 * iPadOS 13+는 데스크톱 UA(Macintosh)를 쓰므로 터치 포인트로 함께 판별한다.
 */
export function deviceHint(ua: string, maxTouchPoints = 0): DeviceHint {
  if (/iPhone|iPad|iPod/.test(ua)) return 'ios';
  if (/Macintosh/.test(ua) && maxTouchPoints > 1) return 'ios';
  return 'other';
}

export interface NoticeText { title: string; body: string; tryLabel: string; }

/** 기기에 맞는 문구. 안내 문구는 마케팅 카피(03-assets)와 같은 사실만 쓴다 */
export function noticeText(hint: DeviceHint): NoticeText {
  if (hint === 'ios') {
    return {
      title: '아이폰 사파리 전용입니다',
      body: '홈 화면에 추가하면 앱처럼 열립니다. 악보를 가져오지 않아도, 내장곡으로 바로 연습할 수 있습니다.',
      tryLabel: '내장곡으로 30초 체험',
    };
  }
  return {
    title: '아이폰 사파리에서 열어 주세요',
    body: '이 앱은 마이크로 소리를 듣습니다. 다른 기기나 브라우저에서는 조율·채점이 동작하지 않을 수 있습니다.',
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
