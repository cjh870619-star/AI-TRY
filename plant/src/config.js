// 앱 설정.
// Pl@ntNet 키는 저장소에 넣지 않는다(보안 S3). 빌드할 때 환경 변수 VITE_PLANTNET_API_KEY로만 들어온다.
// - 배포: GitHub 저장소 Settings → Secrets and variables → Actions 의 secret 'PLANTNET_API_KEY'를 워크플로가 넣어 줌(README 4장)
// - 내 컴퓨터에서 시험: app/.env.local 파일(커밋 안 됨, .gitignore)에 VITE_PLANTNET_API_KEY=키
// 키가 없으면(빈 문자열) 이름 찾기 화면에 '설정이 아직 안 됐어요'와 휴대폰 렌즈 안내가 나와요.
// 주의: 브라우저에서 쓰는 키라 배포된 화면의 코드에서는 누구나 볼 수 있어요(README 4-3 '위험과 대처').
export const PLANTNET_API_KEY = import.meta.env.VITE_PLANTNET_API_KEY || '';

// 공통 이름 언어. /v2/languages 에 'ko'가 있는지 키 발급 후 확인해서 바꿀 것(11_plan 2-1). 한국어 이름은 항상 도감에서 가져옴.
export const PLANTNET_LANG = 'en';

export const APP_VERSION = '0.1.0';
