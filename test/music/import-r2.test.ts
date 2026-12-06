/**
 * 2차 보안 검토(90_review_security_r2.md) N1·N3 재현 입력.
 * 출처: review_tmp/security2/main-thread-worst.mjs, domparser-scaling.mjs, unknown-breakdown.mts
 *  N1: DOMParser를 쓰지 않는 자체 토크나이저로 바꿈 → 메인 스레드(prepareImport)·워커(importPrepared) 각 ≤ 200ms
 *  N3: 인식·미인식 합계 코드 상한, 고유 미인식 상한, 미인식 목록 상위 50개
 */
import { describe, expect, it } from 'vitest';
import { importPayload, importPrepared, prepareImport, LIMITS } from '../../src/import';
import { sanitizeHtml } from '../../src/import/html';

const MAIN_BUDGET_MS = 200;

function reconstruct(n: number, m: number) {
  let s = '<p>';
  for (let i = 0; i < n; i++) s += `<b class=c${i}>`;
  s += '</p>';
  for (let i = 0; i < m; i++) s += '<p>x</p>';
  return s + '<pre>[C]가나다</pre>';
}
function adoption(n: number) {
  let s = '';
  for (let i = 0; i < n; i++) s += `<b class=c${i}><div>`;
  return s + '</b>'.repeat(n) + '<pre>[C]가</pre>';
}
function tableFoster(n: number) {
  let s = '<table>';
  for (let i = 0; i < n; i++) s += `<a class=c${i}>x`;
  return s + '</table><pre>[C]가</pre>';
}

describe('N1 — 서식 요소 재구성·adoption agency 입력: 메인·워커 단계 각 ≤200ms', () => {
  const cases: [string, string][] = [
    ['reconstruct 400×400(링크 1,314자, 크롬 11.9초)', reconstruct(400, 400)],
    ['reconstruct 1000×100(링크 3,028자, 크롬 48초)', reconstruct(1000, 100)],
    ['adoption 4000(크롬 60초)', adoption(4000)],
    ['table foster 9000', tableFoster(9000)],
  ];
  for (const [name, html] of cases) {
    it(name, { timeout: 300_000 }, () => {
      const s = performance.now();
      const p = prepareImport({ v: 1, url: '', title: 't', html });
      const mainMs = performance.now() - s;
      if (!p.ok) throw new Error(p.message);
      const s2 = performance.now();
      const r = importPrepared(p.prepared);
      const workerMs = performance.now() - s2;
      expect(typeof r.ok).toBe('boolean');
      const msg = `${name}: 메인 ${mainMs.toFixed(0)}ms, 워커 단계 ${workerMs.toFixed(0)}ms → ${r.ok ? 'ok' : r.code}`;
      expect(mainMs, msg).toBeLessThanOrEqual(MAIN_BUDGET_MS);
      expect(workerMs, msg).toBeLessThanOrEqual(MAIN_BUDGET_MS);
    });
  }
});

describe('N1 — 토크나이저(sanitizeHtml = 나무 만들기와 같은 토크나이저)', () => {
  it('속성·주석·doctype을 지우고, 스크립트류는 내용째 버리며, 태그 이름은 소문자', () => {
    const r = sanitizeHtml('<!DOCTYPE html><DIV class="a>b" id=x data-q=\'"\'>가<B title=t>나</B></DIV><!-- 비밀 --><script>if(a<b){}</script><p>[C][4]다<br/>');
    expect(r).toEqual({ ok: true, html: '<div>가<b>나</b></div><p>[C][4]다<br>', formatting: 1, tags: 3 + 1 });
  });
  it('태그가 아닌 < 는 글자로 둔다', () => {
    const r = sanitizeHtml('a < b <3 <<p>x');
    expect(r.ok && r.html).toBe('a < b <3 <<p>x');
  });
  it('시작 태그가 상한을 넘으면 too-large', () => {
    expect(sanitizeHtml('<i>'.repeat(LIMITS.maxElements + 1))).toMatchObject({ ok: false, code: 'too-large' });
  });
  it('HTML 길이 상한', () => {
    expect(sanitizeHtml('x'.repeat(LIMITS.maxHtmlChars + 1))).toMatchObject({ ok: false, code: 'too-large' });
  });
  it('닫히지 않은 스크립트·따옴표에도 선형·예외 없음', () => {
    const s = performance.now();
    sanitizeHtml('<script>' + '<b>'.repeat(100_000));
    sanitizeHtml('<b x="' + 'y'.repeat(200_000));
    sanitizeHtml('<!--' + '-'.repeat(200_000));
    expect(performance.now() - s).toBeLessThanOrEqual(100);
  });
});

describe('N3 — 코드 수 상한(인식+미인식), 미인식 목록 상한', () => {
  it('고유 미인식 코드 12만 개 → too-large, ≤200ms', () => {
    const text = '[C]가\n' + Array.from({ length: 140000 }, (_, i) => `[Q${i}]`).join('').slice(0, 990000);
    const s = performance.now();
    const r = importPayload({ v: 1, url: '', title: 't', text });
    expect(r).toMatchObject({ ok: false, code: 'too-large' });
    expect(performance.now() - s).toBeLessThanOrEqual(MAIN_BUDGET_MS);
  });
  it('[Q] 33만 반복 → too-large(저장되는 코드 표기 총수 상한), ≤200ms', () => {
    const s = performance.now();
    const r = importPayload({ v: 1, url: '', title: 't', text: '[C]가\n' + '[Q]'.repeat(330000) });
    expect(r).toMatchObject({ ok: false, code: 'too-large' });
    expect(performance.now() - s).toBeLessThanOrEqual(MAIN_BUDGET_MS);
  });
  it('인식+미인식 합계가 상한을 넘으면 too-large(인식만 상한 안이어도)', () => {
    const half = Math.ceil(LIMITS.maxChords / 2) + 1;
    const text = Array.from({ length: half }, () => '[C]가 [Q]나').join('\n');
    expect(importPayload({ v: 1, url: '', title: 't', text })).toMatchObject({ ok: false, code: 'too-large' });
  });
  it('고유 미인식 코드가 상한(200)을 넘으면 too-large', () => {
    const text = '[C]가 ' + Array.from({ length: LIMITS.maxUnknownChords + 1 }, (_, i) => `[Q${i}]나`).join(' ');
    expect(importPayload({ v: 1, url: '', title: 't', text })).toMatchObject({ ok: false, code: 'too-large' });
  });
  it('미인식 목록은 등장 순 상위 50개, 전체 수는 unknownTotal', () => {
    const text = '[C]가 ' + Array.from({ length: 120 }, (_, i) => `[Q${i}]나`).join(' ');
    const r = importPayload({ v: 1, url: '', title: 't', text });
    if (!r.ok) throw new Error(r.message);
    expect(r.unknownChords.length).toBe(50);
    expect(r.unknownChords[0]).toBe('Q0');
    expect(r.unknownTotal).toBe(120);
  });
});

describe('N1 — 토크나이저로 만든 나무', () => {
  it('문자 참조·<pre> 첫 줄바꿈·암묵적 닫기·잘못된 중첩', async () => {
    const { htmlToTree, treeLines, findLabelValue } = await import('../../src/import/html');
    const t = htmlToTree('<table><tr><th>가수<td>가&amp;짜&nbsp;&#xAC00;&#44032;<tr><th>원키<td>C</table><pre>\n  C   G\n가나 다라</pre><b><i>x</b>y</i><p>a<p>b');
    if ('ok' in t) throw new Error(t.message);
    expect(findLabelValue(t.root, '가수')).toBe('가&짜 가가');
    expect(findLabelValue(t.root, '원키')).toBe('C');
    expect(treeLines(t.root).map((l) => l.text)).toEqual(['가수', '가&짜 가가', '원키', 'C', '  C   G', '가나 다라', 'xy', 'a', 'b']);
  });
  it('script·style·주석 안의 글자는 나무에 없다', async () => {
    const { htmlToTree, treeText } = await import('../../src/import/html');
    const t = htmlToTree('<p>가<script>[C][4]x</script><style>p{}</style><!-- [G] --><svg><text>[D]</text></svg>나</p>');
    if ('ok' in t) throw new Error(t.message);
    expect(treeText(t.root)).toBe('가나');
  });
});
