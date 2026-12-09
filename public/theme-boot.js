/* 7차: 첫 화면 깜빡임 방지. 앱 번들보다 먼저(동기) 읽혀 화면 스타일·밝기를 html 속성에 적용한다.
   CSP(script-src 'self') 때문에 인라인 스크립트 대신 별도 파일. 키·기본값은 src/ui/theme.ts와 같게 유지. */
(function () {
  var style = 'C', scheme = 'system';
  try {
    var o = JSON.parse(localStorage.getItem('uke.theme.v1') || 'null');
    if (o && (o.style === 'A' || o.style === 'B' || o.style === 'C')) style = o.style;
    if (o && (o.scheme === 'system' || o.scheme === 'light' || o.scheme === 'dark')) scheme = o.scheme;
  } catch (e) { /* 저장값 없음·손상·막힘 = 기본값 */ }
  var r = document.documentElement;
  r.setAttribute('data-style', style);
  r.setAttribute('data-scheme', scheme);
  // 7차 재작업: 상태 표시줄 색(theme-color)도 고른 스타일·밝기의 바탕으로(src/ui/theme.ts THEME_BG와 같은 표)
  var BG = { A: ['#FFFFFF', '#131316'], B: ['#EFE8DA', '#1B140F'], C: ['#F2F2F8', '#0C0D1C'] }[style];
  try {
    var ms = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < ms.length; i++) {
      var dark = scheme === 'dark' || (scheme === 'system' && /dark/.test(ms[i].getAttribute('media') || ''));
      ms[i].setAttribute('content', dark ? BG[1] : BG[0]);
    }
  } catch (e) { /* meta 없음: 색만 기본값 */ }
})();
