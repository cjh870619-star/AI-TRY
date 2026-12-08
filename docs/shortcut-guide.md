# iOS 단축어 '우쿨렐레로 보내기' 만들기

사파리에서 코드 악보 페이지를 보다가 **공유 → 우쿨렐레로 보내기** 한 번으로 앱에 악보를 넣는 단축어입니다. 처음 한 번만 만들면 됩니다(약 3분).

- 필요한 것: iOS 16.4 이상 권장(그보다 낮으면 압축 없이 보내며, 아주 긴 페이지는 실패할 수 있습니다), 단축어 앱(기본 설치)
- 단축어가 보내는 것(이 범위를 넘지 않습니다):
  1. 페이지에서 글을 **길게 눌러 선택해 두었으면 선택한 글자만**
  2. 화면에 보이는 `<pre>` 블록(코드 악보가 적힌 글 상자)만
  3. 둘 다 없으면 **아무것도 보내지 않고** 앱이 '악보 부분을 찾지 못했습니다 — 코드와 가사 부분을 선택한 뒤 다시 보내세요'를 보여 줍니다(본문 전체를 보내지 않음).
  - 앱은 받은 글 가운데 `[C]`처럼 코드가 대괄호로 든 글, 가사 위에 코드 줄이 있는 글을 읽습니다.
  - 특정 코드 사이트 전용 악보 읽기는 이 단축어에 들어 있지 않습니다. 앱의 **설정 → 개인 가져오기**를 켠 사람만 쓰는 개인용 단축어가 따로 있습니다(기본 꺼짐, [10장](#10-개인-가져오기를-켠-경우-개인용-단축어) 참고).
- 숨은 글(숨김 속성·투명·크기 0·화면 밖·닫힌 '더보기'), 편집 중인 글, 주석, 광고 틀·이미지·스크립트는 빼고 보냅니다. 페이지 주소는 `?…`(쿼리)와 `#…`를 뺀 부분만 보냅니다. 30만 자가 넘으면 보내지 않고 '너무 큼'만 알립니다(앱의 상한과 같음).
- 서버나 다른 곳으로 보내지 않습니다. 단, 넘긴 내용의 사본이 **사파리 방문 기록**(사파리 탭 방식) 또는 **클립보드**(홈 화면 앱 방식)에 남을 수 있습니다(8장에서 지우는 법).
- 가장 쉬운 방법: 앱의 **라이브러리 → 가져오기 → 단축어 설정 방법 보기 → [코드 복사]**. 앱 주소가 이미 들어간 코드가 복사되어 4장의 주소 바꾸기를 건너뜁니다.

## 1. 스크립트 실행 허용 (처음 한 번)

1. iOS 18 이상: 설정 앱 → **앱** → 단축어 → **고급** / iOS 17 이하: 설정 앱 → **단축어** → **고급**
2. **스크립트 실행 허용**을 켭니다.

## 2. 새 단축어 만들기

1. 단축어 앱 → 오른쪽 위 **+**
2. 위쪽 이름을 눌러 **우쿨렐레로 보내기**로 바꿉니다.
3. 아래쪽 ⓘ(단축어 정보) → **공유 시트에 보기**를 켭니다.
4. 맨 위에 생긴 '…에서 입력 받기'의 입력 종류를 눌러 **Safari 웹 페이지**만 남기고 나머지는 끕니다.

## 3. 'JavaScript 실행' 동작 넣기

1. 동작 검색에서 **웹 페이지에서 JavaScript 실행**을 넣습니다. 입력은 '단축어 입력'이 되도록 둡니다.
2. 동작 안에 들어 있는 예시 코드를 모두 지우고, 4장의 코드를 붙여 넣습니다.

## 4. 붙여 넣을 코드 (전체)

앱 안의 [코드 복사]를 쓰면 이 장은 건너뜁니다. 직접 넣을 때는 아래 코드 전체(공개용 `docs/shortcut.js`와 같음)를 붙여 넣고, `var APP_URL = '__APP_URL__';` 줄의 `__APP_URL__`을 앱 주소(예: `https://내-주소/uke/`, 끝의 `/` 포함)로 바꿉니다.

```js
// 우쿨렐레로 보내기 — iOS 단축어 '웹 페이지에서 JavaScript 실행' 동작에 이 코드를 통째로 붙여 넣습니다.
// 아래 APP_URL을 우쿨렐레 앱 주소로 바꾸세요. (앱의 라이브러리 → 가져오기 → '단축어 설정 방법 보기'에서
// [코드 복사]를 누르면 주소가 이미 들어간 코드가 복사됩니다.)
//
// 무엇을 보내나(보낼 범위를 넓히지 않습니다)
//  1. 페이지에서 글을 길게 눌러 선택해 두었으면: 선택한 글자만.
//  2. 선택한 글이 없으면: 화면에 보이는 <pre> 블록만.
//  3. 둘 다 없으면 아무것도 보내지 않고 '악보 부분을 찾지 못함'만 앱에 알립니다(본문 전체를 보내지 않음).
//  보이지 않는 글(hidden·aria-hidden·inert·display:none·visibility:hidden·opacity 0·content-visibility:hidden·
//  닫힌 <details>·크기 0·화면 밖), 편집 중인 글(contenteditable), HTML 주석, 스크립트·이미지·입력칸은 빼고,
//  태그 이름과 class만 남긴 HTML 글자로 다시 씁니다(요소를 복제하지 않으므로 이미지 등을 새로 불러오지 않습니다).
//  주소는 ?…(쿼리)·#…를 뺀 origin + 경로만 보냅니다. 30만 자를 넘으면 보내지 않고 '너무 큼'만 알립니다.
// 이 코드는 네트워크 요청을 하지 않습니다. 결과(앱 주소#import=…)는 다음 단축어 동작('URL 열기' 또는 '클립보드에 복사')으로만 넘어갑니다.
var APP_URL = '__APP_URL__';

(function () {
  var MAX_HTML = 300000; // 앱의 HTML 상한과 같음. 넘으면 보내지 않고 '너무 큼'만 알림
  var DROP = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, IFRAME: 1, OBJECT: 1, EMBED: 1, SVG: 1, CANVAS: 1, VIDEO: 1, AUDIO: 1,
    IMG: 1, PICTURE: 1, SOURCE: 1, LINK: 1, META: 1, TEMPLATE: 1, FORM: 1, INPUT: 1, BUTTON: 1, SELECT: 1, TEXTAREA: 1,
    HEAD: 1, TITLE: 1, MATH: 1, DIALOG: 1 };
  var VOID = { BR: 1, HR: 1, WBR: 1 };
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
  // 보낼 내용: {html} / {text} / {none: 이유}. 못 찾으면 앱 주소 끝에 단축어 판(~p1, 공개용 1판)만 붙인다
  var VER = '~p1';
  function pick() {
    var sel = window.getSelection ? String(window.getSelection() || '') : '';
    if (sel.trim()) return sel.length > MAX_HTML ? { none: 'too-large' } : { text: sel };
    var body = document.body || document.documentElement;
    var html = '';
    var pres = body.querySelectorAll('pre');
    for (var j = 0; j < pres.length; j++) if (visible(pres[j]) && textOf(pres[j])) html += ser(pres[j]);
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
  if (got.none) { completion(APP_URL + '#import-none=' + got.none + VER); return; }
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
```

앱은 두 형식(`#import=` 압축, `#importraw=` 비압축)을 모두 풉니다. 이 코드가 선택한 글과 보이는 `<pre>`만 보내는지, 앱이 풀어 같은 악보가 나오는지, 숨은 내용·주석·쿼리가 빠지는지는 `test/unit/ui-shortcut-public.test.ts`가 확인합니다.

## 5. 마지막 동작 고르기 (앱을 어떻게 쓰는지에 따라)

### 가. 사파리 탭에서 앱을 쓰는 경우 (권장, 조작 3번)

1. 동작 **URL 열기**를 넣고, 입력을 'JavaScript 결과'로 둡니다.
2. 쓰는 법: 곡 페이지 → 공유 → **우쿨렐레로 보내기** → 앱의 미리보기에서 **[저장하고 악보 열기]**

### 나. 홈 화면에 추가한 앱을 쓰는 경우 (조작이 늘어남)

홈 화면 앱은 사파리와 저장 공간이 따로라서 주소로 열면 사파리 쪽에 저장됩니다. 그래서 클립보드를 거칩니다.

1. 동작 **클립보드에 복사**를 넣고, 입력을 'JavaScript 결과'로 둡니다.
2. (선택) 동작 **알림 보기**에 "복사했습니다. 우쿨렐레 앱을 여세요"를 넣습니다.
3. 쓰는 법: 곡 페이지 → 공유 → **우쿨렐레로 보내기** → 홈 화면의 앱 열기 → 아래쪽 **'클립보드에 곡이 있습니다 — 가져오기'** 배너 누르기 → iOS의 **붙여넣기 허용** → **[저장하고 악보 열기]**
   - 배너를 닫았으면 라이브러리 → 가져오기 → **클립보드에서 가져오기**를 누릅니다.
   - 앱은 사용자가 누를 때만 클립보드를 읽습니다(자동으로 읽지 않음).

## 6. 처음 실행할 때

- 처음 보낼 때 iOS가 "이 웹 페이지에서 스크립트를 실행하도록 허용하겠습니까?"를 묻습니다. **허용**(또는 '항상 허용')을 누르세요. 사이트마다 한 번씩 묻습니다.

## 7. 잘 안 될 때

| 증상 | 원인과 해결 |
|---|---|
| 공유 목록에 '우쿨렐레로 보내기'가 없음 | 2장의 '공유 시트에 보기'를 켜고, 공유 목록 맨 아래 '동작 편집'에서 켭니다. |
| "스크립트 실행이 허용되지 않음" | 1장 '스크립트 실행 허용'을 켭니다. |
| 앱에 "받은 내용이 잘렸습니다" | 주소가 너무 길어 잘렸을 수 있습니다. 페이지가 다 열린 뒤 다시 보내고, 계속되면 홈 화면 앱 방식(클립보드)을 씁니다. |
| "악보 부분을 찾지 못했습니다" | 읽을 악보 블록(`<pre>` 등)이 없는 사이트입니다. 코드와 가사 부분을 길게 눌러 선택(파란 손잡이로 범위 조정)한 뒤 다시 보내세요. 선택한 글자만 갑니다. |
| "코드를 찾지 못해 저장하지 않았습니다" | 곡 페이지(코드가 보이는 화면)에서 보냈는지 확인합니다. 로그인·광고 화면이 덮고 있으면 닫고 다시 보냅니다(숨은 요소는 보내지 않습니다). |
| "아직 지원하지 않는 사이트입니다" | 일반 형식으로 읽었다는 뜻입니다. 미리보기에서 코드 위치를 확인하고 저장합니다. |
| "개인 가져오기가 꺼져 있습니다" | 코드 사이트 전용 악보이거나 코드 사이트 주소에서 보낸 글입니다(그 주소에서는 직접 선택한 글도 받지 않습니다). 개인 연습용으로 쓰려면 [설정 열기] → 개인 가져오기 켜기 → [다시 가져오기]. |
| 홈 화면 앱에 배너가 안 보임 | 라이브러리 → 가져오기 → 클립보드에서 가져오기를 누릅니다. |
| 사파리 탭에 저장한 곡이 홈 화면 앱에 없음 | 둘은 저장 공간이 다릅니다. 한쪽만 쓰거나, 홈 화면 앱에서는 나 방식으로 가져옵니다. |

## 8. 남는 사본 지우기

앱의 **설정 → 저장 데이터 모두 지우기**는 앱 안 저장소만 지웁니다. 단축어가 넘긴 내용은 다음 두 곳에 남을 수 있습니다.

| 어디에 | 언제 | 지우는 법 |
|---|---|---|
| 사파리 방문 기록 | 가 방식('URL 열기'): `앱주소#import=…` 긴 주소가 방문 기록에 남음(앱은 열자마자 주소창에서 지우지만, 방문 기록·iCloud 동기화 기기에는 남을 수 있음) | 사파리 → 책 모양(책갈피) → 방문 기록 → 해당 항목을 왼쪽으로 밀어 삭제, 또는 **설정 → 앱 → Safari → 방문 기록 및 웹 사이트 데이터 지우기**(iOS 17 이하: 설정 → Safari) |
| 클립보드 | 나 방식('클립보드에 복사'): 다른 앱이 붙여넣기로 읽을 수 있고, 같은 Apple 계정 기기에는 '유니버설 클립보드'로 잠시 전달될 수 있음 | 가져온 뒤 아무 글자나 한 번 복사해 덮어씁니다. 걱정되면 설정 → 일반 → AirPlay 및 연속성(iOS 버전에 따라 'AirPlay 및 Handoff') → **Handoff**를 끄면 다른 기기로 전달되지 않습니다. |

## 9. 저작권

가져온 곡은 개인 연습용으로 내 기기에만 저장됩니다(공유 기능 없음). 앱이나 단축어는 사이트를 자동으로 수집하지 않고, 사용자가 직접 연 페이지만 보냅니다.

## 10. 개인 가져오기를 켠 경우 (개인용 단축어)

앱의 **설정 → 개인 가져오기(코드 사이트 악보 읽기)**를 켠 사람만 해당합니다. 개인 연습용이며, 가져온 곡은 이 기기 안에만 저장됩니다. 다른 사람과 공유하지 마세요. 개인 가져오기를 켜면 앱의 '단축어 설정 방법 보기' 화면도 아래 개인용 코드를 보여 주고 [코드 복사]로 복사합니다.

- 꺼진 상태에서 코드툴 곡 페이지를 보내면 앱이 '설정 → 개인 가져오기를 켜면 개인 연습용으로 가져올 수 있습니다. 코드 사이트 주소에서 보낸 글은 직접 선택한 글도 받지 않습니다.'와 **[설정 열기]**를 보여 줍니다. [설정 열기] → 토글 켜기 → **[다시 가져오기]**로 바로 이어집니다(다시 보낼 필요 없음).
- 꺼진 상태에서는 코드툴 주소에서 보낸 글이면 사용자가 직접 선택한 글도 받지 않습니다(보수적 기준). 다른 사이트에서 선택한 글은 받습니다.
- 개인용 단축어는 공개용(4장)이 보내는 내용에 더해 다음을 보냅니다.
  - 코드툴(chordtool.com) 곡 페이지: 페이지 안에 숨겨 둔 악보 원본(`textarea#songChordSource`)의 글자만(`[코드][박]` 4개 이상일 때). 없으면 화면 악보의 코드 이름·박 수·가사 글자로 같은 형식을 만듭니다. 못 찾으면 앱 주소 끝에 진단값(`~v3.ct1.ta0.app1.vb0`)만 붙입니다.
  - 코드툴처럼 `[C][4]` 형식 악보가 있는 페이지: 악보 블록 + 제목 글자 + '가수' 값 + 악보 앞 '원키' 한 줄(40자 이하)
- 숨은 글·주석·쿼리를 빼는 규칙, 30만 자 상한, 네트워크 요청이 없는 점은 공개용과 같습니다. 만드는 순서도 1~3장·5장과 같고, 4장 코드 대신 아래 코드를 붙여 넣습니다. 이미 공개용 단축어를 만들었다면 JavaScript 칸의 코드만 바꾸면 됩니다.
- 이 코드가 만든 주소를 앱이 풀어 같은 악보가 나오는지는 `test/unit/ui-shortcut.test.ts`·`test/unit/ui-shortcut-chordtool-source.test.ts`가 확인합니다(가짜 코드툴 구조 페이지 5종 × 압축/비압축 + 보안 시험 페이지).

```js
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
```
