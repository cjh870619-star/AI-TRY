/**
 * 기기별 안내 문구(무료판 D1·D2). 아이폰(사파리)과 갤럭시(크롬·삼성 인터넷)를 모두 지원하므로
 * 마이크 거부·화면 꺼짐·홈 화면 추가·무음 같은 안내를 기기 경로에 맞춰 고른다.
 * 기기 판별과 문구만 다루는 순수 모듈이라 단위 시험에서 직접 확인한다.
 *
 * 경로 근거(2026. 12. 18. 확인, 실기기 재확인은 docs/android-checklist.md):
 *  - 크롬(안드로이드): 주소창 왼쪽 아이콘 → 권한 → 마이크 (Google 크롬 도움말 '사이트 설정 권한 변경')
 *  - 삼성 인터넷: 주소창 자물쇠 → 권한, 휴대폰 설정 → 애플리케이션 → 앱 권한(갤럭시 공통 경로)
 */

export type DeviceOs = 'ios' | 'android' | 'other';
export type DeviceBrowser = 'safari' | 'chrome' | 'samsung' | 'other';
export interface Platform { os: DeviceOs; browser: DeviceBrowser }

/**
 * UA로 기기·브라우저 판별. iPadOS 13+는 데스크톱 UA(Macintosh)를 쓰므로 터치 포인트로 함께 판별한다.
 * iOS의 다른 브라우저(크롬 CriOS 등)도 WebKit이라 os만 ios로 보고 경로는 사파리 기준으로 안내한다.
 */
export function detectPlatform(ua: string, maxTouchPoints = 0): Platform {
  const s = typeof ua === 'string' ? ua : '';
  if (/iPhone|iPad|iPod/.test(s) || (/Macintosh/.test(s) && maxTouchPoints > 1)) {
    return { os: 'ios', browser: /CriOS|FxiOS|EdgiOS/.test(s) ? 'other' : 'safari' };
  }
  if (/Android/.test(s)) {
    if (/SamsungBrowser/.test(s)) return { os: 'android', browser: 'samsung' };
    // 다른 크로뮴 계열(네이버 웨일, 엣지 등)은 경로가 달라 'other'로 둔다
    if (/Chrome\//.test(s) && !/EdgA|Whale|OPR|Firefox/.test(s)) return { os: 'android', browser: 'chrome' };
    return { os: 'android', browser: 'other' };
  }
  return { os: 'other', browser: 'other' };
}

/** 홈 화면 앱(standalone)으로 열렸는가. 브라우저가 아니면 false */
export function isStandaloneNow(): boolean {
  try { return globalThis.matchMedia?.('(display-mode: standalone)').matches ?? false; } catch { return false; }
}

let cached: Platform | null = null;
/** 지금 기기(화면에서 씀). 브라우저가 아니면 other */
export function currentPlatform(): Platform {
  if (cached) return cached;
  const nav = globalThis.navigator as Navigator | undefined;
  cached = nav ? detectPlatform(nav.userAgent, nav.maxTouchPoints ?? 0) : { os: 'other', browser: 'other' };
  return cached;
}

/** 브라우저 이름(안내 문구용) */
export function browserName(p: Platform): string {
  if (p.os === 'ios') return '사파리';
  if (p.browser === 'samsung') return '삼성 인터넷';
  if (p.browser === 'chrome') return '크롬';
  return '브라우저';
}

/** 마이크가 거부됐을 때: 허용으로 바꾸는 경로 */
export function micDeniedText(p: Platform, standalone: boolean = isStandaloneNow()): string {
  if (p.os === 'ios') return '마이크를 쓸 수 없습니다. 설정 앱 > 앱 > Safari > 마이크에서 허용한 뒤 다시 시도하세요.';
  if (p.os === 'android') {
    const app = p.browser === 'samsung' ? '삼성 인터넷' : p.browser === 'chrome' ? 'Chrome' : '쓰는 브라우저';
    // 홈 화면 앱에는 주소창이 없으므로 브라우저 탭에서 사이트 권한을 바꾸게 한다(권한은 브라우저의 사이트 설정에 묶임)
    const site = standalone
      ? `${p.browser === 'samsung' ? '삼성 인터넷' : '크롬'}에서 이 앱 주소를 열고 주소창 왼쪽 아이콘 > 권한 > 마이크를 허용한 뒤 홈 화면 앱을 다시 여세요.`
      : '주소창 왼쪽 아이콘 > 권한 > 마이크를 허용으로 바꾼 뒤 다시 시도하세요.';
    return `마이크를 쓸 수 없습니다. ${site} 그래도 안 되면 휴대폰 설정 > 애플리케이션 > ${app} > 권한 > 마이크를 허용하세요.`;
  }
  return '마이크를 쓸 수 없습니다. 브라우저 주소창의 사이트 설정에서 마이크를 허용한 뒤 다시 시도하세요.';
}

/** 튜너 화면용 긴 안내(마이크 거부) */
export function micDeniedTunerText(p: Platform): string {
  if (p.os === 'ios') return '튜너는 마이크로 줄 소리를 듣습니다. 설정 앱 → Safari → 마이크(또는 주소창 왼쪽 ‘가가’ → 웹 사이트 설정 → 마이크)에서 ‘허용’으로 바꾼 뒤 다시 시도하세요.';
  if (p.os === 'android') return '튜너는 마이크로 줄 소리를 듣습니다. ' + micDeniedText(p).replace('마이크를 쓸 수 없습니다. ', '');
  return '튜너는 마이크로 줄 소리를 듣습니다. ' + micDeniedText(p).replace('마이크를 쓸 수 없습니다. ', '');
}

/** 마이크를 지원하지 않는 브라우저 */
export function unsupportedText(p: Platform): string {
  if (p.os === 'ios') return '아이폰 사파리 최신 버전에서 여세요.';
  if (p.os === 'android') return '크롬이나 삼성 인터넷 최신 버전에서 여세요.';
  return '휴대폰에서 여세요. 아이폰은 사파리, 갤럭시는 크롬이나 삼성 인터넷을 쓰세요.';
}

/** 화면 꺼짐 방지를 켜지 못했을 때 자동 잠금 시간을 늘리는 경로 */
export function screenLockPath(p: Platform): string {
  if (p.os === 'ios') return '설정 앱 > 디스플레이 및 밝기 > 자동 잠금';
  if (p.os === 'android') return '휴대폰 설정 > 디스플레이 > 화면 자동 꺼짐 시간';
  return '기기의 화면 자동 꺼짐 설정';
}

/** 홈 화면에 추가하는 방법 */
export function addToHomeText(p: Platform): string {
  if (p.os === 'ios') return "사파리 아래쪽 공유 버튼 → '홈 화면에 추가'를 누르면 앱처럼 열립니다.";
  if (p.browser === 'samsung') return "아래쪽 메뉴(≡) → '현재 페이지 추가' → '홈 화면'을 누르면 앱처럼 열립니다.";
  if (p.os === 'android') return "오른쪽 위 메뉴(⋮) → '홈 화면에 추가'(또는 '앱 설치')를 누르면 앱처럼 열립니다.";
  return '휴대폰 브라우저 메뉴에서 홈 화면에 추가하면 앱처럼 열립니다.';
}

/** 반주가 들리지 않을 때(오디오 세션이 없는 기기) */
export function silentModeText(p: Platform): string {
  if (p.os === 'ios') return '무음 모드에서는 반주가 들리지 않을 수 있습니다. 소리가 안 나면 아이폰 옆의 무음 스위치를 끄세요.';
  if (p.os === 'android') return '소리가 안 나면 옆면 음량 버튼으로 미디어 음량을 올리세요.';
  return '소리가 안 나면 기기의 무음 설정과 음량을 확인하세요.';
}

/** 저장 공간이 부족할 때 */
export function storageFullText(p: Platform): string {
  const dev = p.os === 'ios' ? '아이폰' : p.os === 'android' ? '휴대폰' : '기기';
  return `${dev} 저장 공간을 비우거나 쓰지 않는 곡을 지운 뒤 다시 저장하세요.`;
}

/** 저장소를 못 쓸 때(사생활 보호 모드 등) */
export function storageUnavailableText(p: Platform): string {
  if (p.os === 'ios') return '개인 정보 보호 브라우징을 끄거나 사파리에서 다시 여세요. 지금 연 곡은 앱을 닫으면 사라집니다.';
  if (p.os === 'android') return '비밀 모드(시크릿 탭)를 끄거나 크롬·삼성 인터넷의 일반 탭에서 다시 여세요. 지금 연 곡은 앱을 닫으면 사라집니다.';
  return '사생활 보호(시크릿) 모드를 끄고 다시 여세요. 지금 연 곡은 앱을 닫으면 사라집니다.';
}

/** 곡 페이지에서 악보 부분을 앱으로 보내는 방법(가져오기 안내·실패 안내) */
export function sendSheetHowTo(p: Platform): string {
  if (p.os === 'android') return "곡 페이지에서 코드와 가사 부분을 길게 눌러 선택한 뒤 '공유' → '와썹 우쿨렐레'를 고르세요. 앱을 홈 화면에 추가해야 공유 목록에 보입니다.";
  return "사파리에서 곡 페이지를 열고 공유 버튼에서 '우쿨렐레로 보내기'를 고르세요.";
}

/**
 * 12. 19. 홍보 전 R1: 카카오톡·네이버·인스타그램·스레드·밴드·페이스북·라인 같은 앱 안 브라우저 판별.
 * 이 안에서는 '홈 화면에 추가'가 없고, 마이크·저장이 막히거나 앱 안에만 남을 수 있으므로 사파리·크롬으로 옮기게 안내한다.
 * 앱 이름(안내용)을 돌려주고, 일반 브라우저면 null.
 */
export function inAppBrowser(ua: string): string | null {
  const s = typeof ua === 'string' ? ua : '';
  if (/KAKAOTALK/i.test(s)) return '카카오톡';
  if (/NAVER\(inapp|NAVER\/|; NAVER/.test(s)) return '네이버';
  if (/Barcelona/.test(s)) return '스레드';
  if (/Instagram/.test(s)) return '인스타그램';
  if (/BAND\//.test(s)) return '밴드';
  if (/FBAN|FBAV|FB_IAB/.test(s)) return '페이스북';
  if (/ Line\//.test(s)) return '라인';
  if (/DaumApps|DaumDevice/.test(s)) return '다음';
  if (/Android/.test(s) && /; wv\)/.test(s)) return '앱';
  return null;
}

/** 앱 안 브라우저에서 바깥 브라우저로 여는 주소. 없으면 null(사람이 메뉴에서 직접 옮김) */
export function openOutsideUrl(app: string, href: string, os: DeviceOs): string | null {
  if (app === '카카오톡') return `kakaotalk://web/openExternal?url=${encodeURIComponent(href)}`;
  if (os === 'android') {
    const u = href.replace(/^https?:\/\//, '');
    return `intent://${u}#Intent;scheme=https;package=com.android.chrome;end`;
  }
  return null;
}

/** 앱 안 브라우저 안내 문구 */
export function inAppText(app: string, os: DeviceOs): { title: string; body: string; button: string | null } {
  const where = os === 'ios' ? '사파리' : '크롬';
  const menu = app === '카카오톡' ? '오른쪽 아래(아이폰) 또는 오른쪽 위(갤럭시) ⋯ 단추'
    : '오른쪽 위나 아래의 ⋯ 단추';
  return {
    title: `${app === '앱' ? '다른 앱' : app} 안에서 열렸습니다`,
    body: `이 화면에서는 홈 화면에 추가할 수 없고, 마이크와 연습 기록이 제대로 남지 않을 수 있습니다. ${menu}를 누르고 '다른 브라우저로 열기'(또는 '${where}로 열기')를 골라 ${where}에서 여세요.`,
    button: os === 'ios' && app !== '카카오톡' ? null : `${where}에서 열기`,
  };
}
