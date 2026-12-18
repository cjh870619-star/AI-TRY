/**
 * 첫 화면 인트로(대표 요청 12. 18.: '메인 화면이 나오기 전 인트로 화면이 세련되게').
 * 보일지 정하는 순수 함수. 앱을 새로 열 때(브라우저 탭·홈 화면 앱 세션마다) 한 번만 보이고,
 * 같은 세션에서 새로 고침하면 다시 보이지 않는다. 자동 시험(webdriver)에서는 기본으로 끈다(시험 시간에 영향 없게).
 */
export const INTRO_SEEN_KEY = 'wu-intro-seen';
/** e2e에서 인트로 자체를 시험할 때만 켜는 표시(localStorage) */
export const INTRO_TEST_KEY = 'wu-intro-test';
/** 전체 길이(ms): 움직임 1.9초 + 사라짐 0.4초. 움직임 줄이기 설정이면 짧게 */
export const INTRO_MS = 1900;
export const INTRO_MS_REDUCED = 700;
export const INTRO_FADE_MS = 400;

export interface IntroEnv { seen: boolean; webdriver: boolean; testOn: boolean }

export function shouldShowIntro(env: IntroEnv): boolean {
  if (env.webdriver && !env.testOn) return false;
  return !env.seen;
}

export function introDuration(reducedMotion: boolean): number {
  return reducedMotion ? INTRO_MS_REDUCED : INTRO_MS;
}
