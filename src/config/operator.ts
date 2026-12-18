/**
 * 운영자 정보(대표가 채울 값). 배포 전에 자리표시를 실제 값으로 바꾼다 — 남아 있으면 배포가 멈춘다(scripts/check-release.mjs).
 * GoatCounter 계정명은 index.html 두 곳(CSP connect-src, meta goatcounter)의 REPLACE-ACCOUNT를 바꾼다(CSP에 한글이 있으면 브라우저 오류라 영문 자리표시).
 */
export const CONTACT_EMAIL = 'cjh870619@googlemail.com';
/** 개인정보·이용 안내 웹 고정 주소(앱 주소 아래 privacy.html) */
export const PRIVACY_URL = 'https://cjh870619-star.github.io/WassupUkulele/privacy.html';
/** 배포를 막는 자리표시(빌드 결과물에 하나라도 있으면 실패) */
export const RELEASE_PLACEHOLDERS = ['[문의메일]', '[대표 확인', '[시행일]', '[확인 후 기재]', '[법률 확인', '[보관 기간]', '[메일 서비스 이름]', 'REPLACE-ACCOUNT', '[앱 주소]', '[개발 후 확정]'] as const;
