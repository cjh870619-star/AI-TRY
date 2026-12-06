/**
 * 보안 검토(90_review_security.md) 중1·중2 재현 입력 — 각 입력의 처리 시간 ≤ 100ms(Node).
 * 재현 출처: review_tmp/security/redos.mts, hash-attacks.mts, browser-redos-link.mjs, browser-deep-html.mjs
 * HTML 입력은 Node용 jsdom DOMParser 해석 시간(브라우저와 다름)을 따로 재서 예산에서 뺀다.
 */
import { describe, expect, it } from 'vitest';
import { importPayload, importPrepared, type HtmlTree, type ImportResult } from '../../src/import';
import { htmlToTree, precheckHtml } from '../../src/import/html';

const BUDGET_MS = 100;
const N = 100_000;

function timed(fn: () => ImportResult): { ms: number; r: ImportResult } {
  const s = performance.now();
  const r = fn();
  return { ms: performance.now() - s, r };
}
const text = (t: string, url = '') => () => importPayload({ v: 1, url, title: 'x', text: t });

describe('ReDoS·2차 시간 재현 입력(텍스트) — 각 ≤100ms', () => {
  const cases: [string, () => ImportResult][] = [
    ['중1 DIRECTIVE_LINE: {a + 공백 N + x', text('[C]가\n{a' + ' '.repeat(N) + 'x')],
    ['중1 DIRECTIVE_LINE: {a + 탭 N + x', text('[C]가\n{a' + '\t'.repeat(N) + 'x')],
    ['중1 DIRECTIVE_LINE(코드 줄 경로): C 줄 + {a + 공백 N + x', text('C   G\n가나 다라\n{a' + ' '.repeat(N) + 'x')],
    ['중1 /\\s+$/: a + 공백 N + b', text('[C]가\na' + ' '.repeat(N) + 'b')],
    ['중1 /\\s+$/: 가사 위 코드 줄 다음 줄', text('C\n' + 'a' + ' '.repeat(N) + 'b')],
    ['추가 chordpro: [ 를 N개(닫는 괄호 없음)', text('[C]가\n' + '['.repeat(N))],
    ['추가 chordpro: [C + [ N개', text('[C]가\n[C' + '['.repeat(N))],
    ['추가 코드툴 텍스트: 원키 + 공백 N + x', text('[C][4]가\n원키' + ' '.repeat(N) + 'x', 'https://chordtool.com/1')],
    ['추가 구간 이름: verse + 공백 N + 1x', text('C\n가\nverse' + ' '.repeat(N) + '1x')],
    ['추가 코드 줄 정렬: 코드 5,000개 줄 + 가사 20,000자', text('C '.repeat(5000) + '\n' + '가'.repeat(20000))],
    ['추가 [C] + 공백 N(박 패턴)', text('[C]' + ' '.repeat(N) + 'x')],
  ];
  for (const [name, run] of cases) {
    it(name, () => {
      const { ms, r } = timed(run);
      expect(typeof r.ok).toBe('boolean');
      expect(ms, `${name}: ${ms.toFixed(0)}ms`).toBeLessThanOrEqual(BUDGET_MS);
    });
  }
});

describe('ReDoS·2차 시간 재현 입력(HTML) — 사전 검사·나무 만들기·해석 각 ≤100ms', () => {
  // [이름, url, html, 기대 결과 코드]
  const cases: [string, string, string, string][] = [
    ['중2 findSheetElement: 중첩 500 + [C][4]가 60,000개', 'https://chordtool.com/x', '<div>'.repeat(500) + '[C][4]가'.repeat(60000) + '</div>'.repeat(500), 'too-large'],
    ['중2 중첩 2,000 + [C][4]가 2,000개', 'https://chordtool.com/x', '<div>'.repeat(2000) + '[C][4]가'.repeat(2000) + '</div>'.repeat(2000), 'ok'],
    ['중1 html.ts /\\s+$/: <pre> 공백 N + x', 'https://e.example/', '<pre>C\n가\n' + ' '.repeat(N) + 'x</pre>', 'ok'],
    ['형제 div 20,000개 각 [C][4]', 'https://chordtool.com/x', '<div>[C][4]가</div>'.repeat(20000), 'too-large'],
    ['가수 칸 50,000개', 'https://chordtool.com/x', '<table><tr>' + '<td>가수</td>'.repeat(50000) + '</tr></table><div>[C][4]가</div>', 'too-large'],
  ];
  for (const [name, url, h, want] of cases) {
    it(name, () => {
      // 문자열 사전 검사 → DOMParser(Node에서는 jsdom — 브라우저보다 훨씬 느려 제외) → 나무 변환 → 해석, 우리 코드 단계를 각각 잰다
      const sp = performance.now();
      const pre = precheckHtml(h);
      const preMs = performance.now() - sp;
      expect(preMs, `${name}: 사전 검사 ${preMs.toFixed(0)}ms`).toBeLessThanOrEqual(BUDGET_MS);
      if (pre) {
        expect(pre.code).toBe(want);
        return;
      }
      const domMs = 0; // 2차 재작업: DOMParser 미사용(자체 토크나이저)
      const s1 = performance.now();
      const tree = htmlToTree(h);
      const treeMs = performance.now() - s1;
      let anMs = 0;
      let code = 'ok';
      if ('ok' in tree) {
        code = tree.code; // 요소 수 상한 초과는 나무 단계에서 바로 실패
      } else {
        const s2 = performance.now();
        const r = importPrepared({ payload: { v: 1, url, title: 'x' }, tree: tree as HtmlTree });
        anMs = performance.now() - s2;
        code = r.ok ? 'ok' : r.code;
      }
      expect(code).toBe(want);
      const msg = `${name}: DOMParser ${domMs}ms, 나무 ${treeMs.toFixed(0)}ms, 해석 ${anMs.toFixed(0)}ms → ${code}`;
      expect(treeMs, msg).toBeLessThanOrEqual(BUDGET_MS);
      expect(anMs, msg).toBeLessThanOrEqual(BUDGET_MS);
    });
  }
});

describe('처리량 상한(코드 2,000개·요소 10,000개)과 최대 크기 입력', () => {
  it('코드 1,600개(상한 2,000 안)는 정상 처리', () => {
    const t = Array.from({ length: 400 }, () => '[C][4]가 [G7][4]나 [Am][2]다 [F][2]라').join('\n');
    const { ms, r } = timed(() => importPayload({ v: 1, url: 'https://chordtool.com/x', title: 'x', text: t }));
    expect(r.ok).toBe(true);
    expect(ms).toBeLessThanOrEqual(1000);
  });
  it('코드 5,001개는 too-large', () => {
    const t = Array.from({ length: 5001 }, () => '[C]가').join(' ');
    expect(importPayload({ v: 1, url: '', title: 'x', text: t })).toMatchObject({ ok: false, code: 'too-large' });
  });
  it('최대 크기(1,000,000자) 악성 텍스트 3종 — 각 ≤100ms', () => {
    for (const t of ['[C]'.repeat(333_333), 'Am '.repeat(333_333) + '\n가', ' '.repeat(999_990) + 'x']) {
      const { ms, r } = timed(() => importPayload({ v: 1, url: '', title: 'x', text: t }));
      expect(r.ok).toBe(false);
      expect(ms, `${t.slice(0, 4)}…: ${ms.toFixed(0)}ms`).toBeLessThanOrEqual(BUDGET_MS);
    }
  });
  it('시작 태그 10,001개 HTML은 DOMParser 전에 too-large', () => {
    const s = performance.now();
    const r = importPayload({ v: 1, url: 'https://chordtool.com/x', title: 'x', html: '<i>'.repeat(10_001) });
    expect(r).toMatchObject({ ok: false, code: 'too-large' });
    expect(performance.now() - s).toBeLessThanOrEqual(BUDGET_MS);
  });
});
