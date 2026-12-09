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
})();
