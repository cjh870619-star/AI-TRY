/**
 * 웹 앱 manifest(vite.config.ts의 VitePWA가 manifest.webmanifest로 낸다). 시험에서 값을 확인하려고 따로 둔다.
 * 무료판 D3: share_target(GET) — 갤럭시(크롬·삼성 인터넷)에서 홈 화면에 추가한 앱이 공유 메뉴에 나타나고,
 * 공유한 제목·글·주소가 시작 주소의 쿼리로 들어온다(src/ui/share-target.ts가 읽고 바로 지움). 아이폰 사파리는 share_target을 쓰지 않는다.
 */
export const SHARE_PARAMS = { title: 'share_title', text: 'share_text', url: 'share_url' } as const;

export const APP_MANIFEST = {
  // 12. 19. 홍보 전 R9: 한글 이름 병기(시니어가 읽고 찾을 수 있게). 홈 화면 이름은 한글
  name: '와썹 우쿨렐레 (Wassup Ukulele)',
  short_name: '와썹 우쿨렐레',
  lang: 'ko',
  start_url: './',
  scope: './',
  display: 'standalone' as const,
  // 앱 아이콘: 2026. 12. 16. 헤드+코드 점 안(C 무대 조명 색). 시작 화면 색은 C 기준
  background_color: '#0C0D1C',
  theme_color: '#0C0D1C',
  icons: [
    // iOS는 PNG를 쓴다(WebKit 256429: SVG가 있으면 PNG를 안 고르는 경우가 있어 PNG를 앞에 둠, QA r2 신11)
    { src: 'icon-192-v2.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: 'icon-512-v2.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: 'icon-1024-v2.png', sizes: '1024x1024', type: 'image/png', purpose: 'any' },
    { src: 'icon-v2.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
  ],
  share_target: {
    action: './',
    method: 'GET' as const,
    params: { title: SHARE_PARAMS.title, text: SHARE_PARAMS.text, url: SHARE_PARAMS.url },
  },
};
