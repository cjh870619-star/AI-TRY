// 우쿨렐레로 보내기 — iOS 단축어 '웹 페이지에서 JavaScript 실행' 동작에 이 코드를 통째로 붙여 넣습니다.
// 아래 APP_URL을 우쿨렐레 앱 주소로 바꾸세요. (앱의 라이브러리 → 가져오기 → '단축어 설정 방법 보기'에서
// [코드 복사]를 누르면 주소가 이미 들어간 코드가 복사됩니다.)
//
// 무엇을 보내나(보낼 범위를 넓히지 않습니다)
//  1. 페이지에서 글을 길게 눌러 선택해 두었으면: 선택한 글자만.
//  1-1. 코드툴(chordtool.com) 곡 페이지: 숨은 악보 원본 textarea#songChordSource의 글자만([코드][박] 4개 이상일 때).
//       원본이 없으면 화면 악보의 코드 이름·박 수·가사 글자로 같은 형식을 만든다.
//  못 찾으면 앱 주소 끝에 진단값(~v3.ct1.ta0.app1.vb0: 단축어 판·사이트·원본 박 수·화면 악보·화면 박 수)만 붙인다.
//  2. 코드툴처럼 [C][4] 형식 악보가 있으면: 그 악보 블록 + 제목(h1 글자) + '가수' 값 글자 + 악보 앞의 '원키' 한 줄(40자 이하)만.
//  3. 그 밖의 사이트: 보이는 <pre> 블록만.
//  4. 셋 다 없으면 아무것도 보내지 않고 '악보 부분을 찾지 못함'만 앱에 알립니다(본문 전체를 보내지 않음).
//  보이지 않는 글(hidden·aria-hidden·inert·display:none·visibility:hidden·opacity 0·content-visibility:hidden·
//  닫힌 <details>·크기 0·화면 밖), 편집 중인 글(contenteditable), HTML 주석, 스크립트·이미지·입력칸은 빼고,
//  태그 이름과 class만 남긴 HTML 글자로 다시 씁니다(요소를 복제하지 않으므로 이미지 등을 새로 불러오지 않습니다).
//  주소는 ?…(쿼리)·#…를 뺀 origin + 경로만 보냅니다. 30만 자를 넘으면 보내지 않고 '너무 큼'만 알립니다.
// 이 코드는 네트워크 요청을 하지 않습니다. 결과(앱 주소#import=…)는 다음 단축어 동작('URL 열기' 또는 '클립보드에 복사')으로만 넘어갑니다.
var APP_URL = '__APP_URL__';

(function () {
  var MAX_HTML = 300000; // 앱의 HTML 상한(개발팀 B maxHtmlChars)과 같음. 넘으면 보내지 않고 '너무 큼'만 알림
  var DROP = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, IFRAME: 1, OBJECT: 1, EMBED: 1, SVG: 1, CANVAS: 1, VIDEO: 1, AUDIO: 1,
    IMG: 1, PICTURE: 1, SOURCE: 1, LINK: 1, META: 1, TEMPLATE: 1, FORM: 1, INPUT: 1, BUTTON: 1, SELECT: 1, TEXTAREA: 1,
    HEAD: 1, TITLE: 1, MATH: 1, DIALOG: 1 };
  var VOID = { BR: 1, HR: 1, WBR: 1 };
  var BEAT = /\[[A-G][^\]\s]{0,9}\]\s*\[\d{1,2}\]/g;
  // 화면 배치 정보가 있는 브라우저(사파리)에서만 크기·위치로 숨김을 판정
  var LAYOUT = document.documentElement.getBoundingClientRect().width > 0;

  function isHidden(el) {
    if (el.hidden || el.getAttribute('aria-hidden') === 'true' || el.hasAttribute('contenteditable') || el.isContentEditable) return true;
    if (el.hasAttribute('inert') || (el.closest && el.closest('[inert]'))) return true;
    var par = el.parentElement;
    if (par && par.tagName === 'DETAILS' && !par.open && el.tagName !== 'SUMMARY') return true;
    var cs = window.getComputedStyle ? window.getComputedStyle(el) : null;
    if (cs) {
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') return true;
      if (cs.opacity !== '' && parseFloat(cs.opacity) === 0) return true;
      if (cs.contentVisibility === 'hidden') return true;
    }
    if (LAYOUT && cs && cs.display !== 'contents') {
      var r = el.getBoundingClientRect();
      var clipped = cs.overflow === 'hidden' || cs.overflow === 'clip' || cs.clip !== 'auto' && cs.clip !== '' || cs.clipPath !== 'none' && cs.clipPath !== '';
      if ((r.width <= 1 || r.height <= 1) && clipped) return true; // 화면 읽기 전용(sr-only)·높이 0
      if (r.right + window.scrollX <= 0 || r.bottom + window.scrollY <= 0) return true; // 화면 밖(left:-9999px 등)
    }
    return false;
  }
  function visible(el) {
    for (var e = el; e && e.nodeType === 1; e = e.parentElement) if (isHidden(e)) return false;
    return true;
  }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function textOf(el) { return String(el.textContent || '').replace(/\s+/g, ' ').trim(); }
  // 요소를 복제하지 않고 글자로만 다시 쓴다(주석·숨은 요소·속성 제거, class만 유지)
  function ser(node) {
    if (node.nodeType === 3) return esc(node.nodeValue);
    if (node.nodeType !== 1) return '';
    var tag = String(node.tagName).toUpperCase();
    if (DROP[tag] || isHidden(node)) return '';
    var t = tag.toLowerCase();
    var cls = node.getAttribute('class');
    var open = '<' + t + (cls ? ' class="' + esc(cls) + '"' : '') + '>';
    if (VOID[tag]) return open;
    var inner = '';
    for (var c = node.firstChild; c; c = c.nextSibling) inner += ser(c);
    return open + inner + '</' + t + '>';
  }
  function count(s) { var m = String(s || '').match(BEAT); return m ? m.length : 0; }
  // [코드][박]이 모두 들어 있는 가장 작은 요소
  function sheetElement(root) {
    var total = count(root.textContent);
    if (!total) return null;
    var cur = root;
    for (;;) {
      var next = null;
      for (var c = cur.firstElementChild; c; c = c.nextElementSibling) if (count(c.textContent) === total) { next = c; break; }
      if (!next) return cur;
      cur = next;
    }
  }
  function leaves(sel) { var a = document.body.querySelectorAll(sel), out = []; for (var i = 0; i < a.length; i++) if (a[i].children.length === 0 && visible(a[i])) out.push(a[i]); return out; }
  // '가수' 같은 라벨 칸 → 바로 다음 형제 요소의 글자만(부모 영역은 보내지 않음)
  function labelValue(label) {
    var ls = leaves('th,td,dt,dd,span,strong,b,li,label,div');
    for (var i = 0; i < ls.length; i++) {
      if (textOf(ls[i]).replace(/[:：]$/, '') !== label) continue;
      var v = ls[i].nextElementSibling;
      if (v && visible(v)) { var t = textOf(v); if (t && t.length <= 100) return t; }
    }
    return '';
  }
  // 악보 블록 '앞'에 있는 40자 이하 잎 요소 중 '원키' 글이 든 것(댓글 등 악보 뒤 글은 제외)
  function keyLine(sheet) {
    var ls = leaves('*');
    for (var i = 0; i < ls.length; i++) {
      var t = textOf(ls[i]);
      if (t.indexOf('원키') >= 0 && t.length <= 40 && (ls[i].compareDocumentPosition(sheet) & 4)) return t;
    }
    return '';
  }
  // 코드툴(chordtool.com)은 악보 원본을 숨은 textarea#songChordSource에 `[코드][박]가사` 형식으로 두고 화면 악보는
  // 별도 앱(div.song-chord-app-wrap)으로 그린다(2026. 12. 7. 실제 페이지 확인). 숨은 글 제외 규칙의 좁은 예외:
  // 이 사이트·이 id·textarea·[코드][박] 4개 이상일 때만 그 글자만 보낸다(다른 숨은 요소·입력칸은 여전히 보내지 않음).
  // 원본이 없으면 화면 악보에서 박 수(#song_rhythm_play_N)와 코드 이름(#song_chord_play_N)을 번호로 짝지어 같은 형식으로 만든다.
  var DIAG = { v: 'v3', ct: 0, ta: 0, app: 0, vb: 0 };
  function isChordtool() { return /(^|\.)chordtool\.com$/.test(String(location.hostname)); }
  function chordtoolSource() {
    var ta = document.getElementById('songChordSource');
    if (!ta || String(ta.tagName).toUpperCase() !== 'TEXTAREA') return '';
    var v = String(ta.value || '');
    DIAG.ta = count(v);
    return DIAG.ta >= 4 ? v : '';
  }
  function chordtoolVisible() {
    var wrap = document.querySelector('.song-chord-app-wrap');
    if (!wrap || !visible(wrap)) return '';
    DIAG.app = 1;
    var out = '';
    function walk(n) {
      if (n.nodeType === 3) { out += String(n.nodeValue).replace(/[ \t\r\n]+/g, ' '); return; }
      if (n.nodeType !== 1) return;
      var tag = String(n.tagName).toUpperCase();
      if (tag === 'BR') { out += '\n'; return; }
      if (DROP[tag] || tag === 'CHART' || isHidden(n)) return;
      var cl = n.classList;
      if (cl && (cl.contains('musicTitle') || cl.contains('name'))) return; // 제목 줄, 코드 이름(박 칸에서 함께 적음)
      // 한 칸 = 박 수(i.diagram#song_rhythm_play_N) → 가사 → 코드 이름(i.name#song_chord_play_N). 박 칸에서 [코드][박]을 먼저 적는다
      var m = /^song_rhythm_play_(\d+)$/.exec(String(n.id || ''));
      if (m) {
        var nm = document.getElementById('song_chord_play_' + m[1]);
        var name = nm ? textOf(nm) : '';
        var beat = textOf(n);
        if (/^[A-G]/.test(name) && name.length <= 10 && /^\d{1,2}$/.test(beat)) out += '[' + name + '][' + beat + ']';
        return;
      }
      for (var c = n.firstChild; c; c = c.nextSibling) walk(c);
    }
    walk(wrap);
    out = out.split('\n').map(function (l) { return l.replace(/^ +| +$/g, ''); }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
    DIAG.vb = count(out);
    return DIAG.vb >= 4 ? out : '';
  }
  function diag() { return '~' + DIAG.v + '.ct' + DIAG.ct + '.ta' + DIAG.ta + '.app' + DIAG.app + '.vb' + DIAG.vb; }
  // 보낼 내용: {html} / {text} / {none: 이유}
  function pick() {
    var sel = window.getSelection ? String(window.getSelection() || '') : '';
    if (sel.trim()) return sel.length > MAX_HTML ? { none: 'too-large' } : { text: sel };
    var body = document.body || document.documentElement;
    if (isChordtool()) {
      DIAG.ct = 1;
      var src = chordtoolSource() || chordtoolVisible();
      if (src) return src.length > MAX_HTML ? { none: 'too-large' } : { text: src };
    }
    var sheet = sheetElement(body);
    var html = '';
    if (sheet && visible(sheet)) {
      var h1 = document.querySelector('h1');
      if (h1 && visible(h1) && textOf(h1)) html += '<h1>' + esc(textOf(h1)) + '</h1>';
      var artist = labelValue('가수');
      if (artist) html += '<table><tr><th>가수</th><td>' + esc(artist) + '</td></tr></table>';
      var key = keyLine(sheet) || (labelValue('원키') ? '원키 : ' + labelValue('원키') : '');
      if (key) html += '<div>' + esc(key) + '</div>';
      html += ser(sheet);
    } else {
      var pres = body.querySelectorAll('pre');
      for (var j = 0; j < pres.length; j++) if (visible(pres[j]) && textOf(pres[j])) html += ser(pres[j]);
    }
    if (!html) return { none: 'no-sheet' };
    html = '<!doctype html><html><head><title>' + esc(document.title || '') + '</title></head><body>' + html + '</body></html>';
    return html.length > MAX_HTML ? { none: 'too-large' } : { html: html };
  }

  function b64url(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function deflate(bytes) {
    var cs = new CompressionStream('deflate-raw');
    var writer = cs.writable.getWriter();
    writer.write(bytes);
    writer.close();
    var reader = cs.readable.getReader();
    var chunks = [];
    var total = 0;
    function pump() {
      return reader.read().then(function (r) {
        if (r.done) {
          var out = new Uint8Array(total);
          var off = 0;
          for (var i = 0; i < chunks.length; i++) { out.set(chunks[i], off); off += chunks[i].length; }
          return out;
        }
        chunks.push(r.value);
        total += r.value.length;
        return pump();
      });
    }
    return pump();
  }

  var got = pick();
  if (got.none) { completion(APP_URL + '#import-none=' + got.none + diag()); return; }
  var p = { v: 1, url: String(location.origin + location.pathname), title: String(document.title || '') };
  if (got.html) p.html = got.html; else p.text = got.text;
  var json = new TextEncoder().encode(JSON.stringify(p));
  function raw() { completion(APP_URL + '#importraw=' + b64url(json)); }
  if (typeof CompressionStream === 'undefined') { raw(); return; }
  try {
    deflate(json).then(function (z) { completion(APP_URL + '#import=' + b64url(z)); }, raw);
  } catch (e) {
    raw();
  }
})();
