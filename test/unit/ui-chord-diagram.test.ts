// 운지 그림(ChordDiagram) 스냅숏·구조 시험: C, F, G7, Bb(바레), Db(3fr 이상 위치), 왼손잡이 반전, 운지 없음
import { describe, it, expect } from 'vitest';
import { h } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { JSDOM } from 'jsdom';
import { ChordDiagram, diagramLabel } from '../../src/ui/ChordDiagram.tsx';
import { bestShape } from '../../src/music/index.ts';

function svgOf(name: string, size = 62, lefty = false) {
  const html = renderToString(h(ChordDiagram, { name, shape: bestShape(name), size, lefty }));
  const doc = new JSDOM(`<body>${html}</body>`).window.document;
  return { html, svg: doc.querySelector('svg')!, doc };
}

describe('ChordDiagram', () => {
  for (const n of ['C', 'F', 'G7', 'Bb', 'Db']) {
    it(`snapshot ${n}`, () => {
      expect(svgOf(n).html).toMatchSnapshot();
    });
  }

  it('4 strings, 4 frets(작은 그림, 12. 19. 점 키움), nut, finger numbers', () => {
    const { svg } = svgOf('G7');
    expect(svg.querySelectorAll('line.st').length).toBe(4);
    expect(svg.querySelectorAll('line.fr').length).toBe(4);
    expect(svg.querySelectorAll('line.nut').length).toBe(1);
    expect([...svg.querySelectorAll('text.fn')].map((t) => t.textContent)).toEqual(['2', '1', '3']);
    expect(svg.querySelectorAll('circle.open').length).toBe(1); // G string open
    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('aria-label')).toBe('G7 운지: G 줄 개방, C 줄 2프렛 2번 중지, E 줄 1프렛 1번 검지, A 줄 2프렛 3번 약지');
  });

  it('barre drawn once across strings (Bb)', () => {
    const { svg } = svgOf('Bb');
    const bar = svg.querySelectorAll('rect.barre');
    expect(bar.length).toBe(1);
    // barre covers E and A strings (index 2..3) → 2 single dots + barre
    expect(svg.querySelectorAll('circle.dot').length).toBe(2);
  });

  it('higher position shows "4fr" and no thick nut (Db)', () => {
    const { svg } = svgOf('Db');
    expect(svg.querySelector('text.bf')?.textContent).toBe('4fr');
    expect(svg.querySelectorAll('line.nut').length).toBe(0);
  });

  it('left-handed mirror swaps string columns', () => {
    const r = svgOf('C', 110, false).svg;
    const l = svgOf('C', 110, true).svg;
    const xOf = (svg: SVGElement) => Number(svg.querySelector('circle.dot')!.getAttribute('cx'));
    expect(xOf(r)).toBeGreaterThan(xOf(l)); // A-string dot: right side for right hand, left side when mirrored
    expect([...r.querySelectorAll('text.sn')].map((t) => t.textContent)).toEqual(['G', 'C', 'E', 'A']);
    const ln = [...l.querySelectorAll('text.sn')].sort((a, b) => Number(a.getAttribute('x')) - Number(b.getAttribute('x')));
    expect(ln.map((t) => t.textContent)).toEqual(['A', 'E', 'C', 'G']);
  });

  it('unknown chord renders a "운지 없음" box', () => {
    const html = renderToString(h(ChordDiagram, { name: 'Gadd11', shape: undefined, size: 62 }));
    expect(html).toContain('운지 없음');
    expect(diagramLabel('F', bestShape('F')!)).toBe('F 운지: G 줄 2프렛 2번 중지, C 줄 개방, E 줄 1프렛 1번 검지, A 줄 개방');
  });
});

// ---------- 7차 D2-2: 운지 그림 3변형(C 무대 판 · B 운지판·줄 굵기 · A 가는 선) ----------
// 마크업은 세 스타일이 같고(스타일을 새로 고침 없이 바꿔도 그대로 맞게), 모양은 chords.css의 :root[data-style] 규칙이 정한다.
// 그래서 렌더 결과(구조)를 jsdom에 올리고, chords.css 규칙을 실제 선택자 일치·우선순위로 풀어 스타일마다 적용 값을 확인한다.
import { readFileSync } from 'node:fs';
import postcss from 'postcss';

const CSS = postcss.parse(readFileSync(new URL('../../src/ui/styles/chords.css', import.meta.url), 'utf8'));
function specificity(sel: string): number {
  const s = sel.replace(/:not\(([^)]*)\)/g, ' $1');
  const ids = (s.match(/#[\w-]+/g) ?? []).length;
  const cls = (s.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[\w-]+/g) ?? []).length;
  const tags = (s.replace(/\[[^\]]+\]/g, '').match(/(^|[\s>+~])[a-z][\w-]*/gi) ?? []).length;
  return ids * 10000 + cls * 100 + tags;
}
/** 스타일 style의 문서에서 el에 적용되는 prop 값(@media 안 규칙 제외, !important 없음 전제) */
function used(style: 'A' | 'B' | 'C', el: Element, prop: string): string | undefined {
  el.ownerDocument.documentElement.setAttribute('data-style', style);
  let best: { sp: number; i: number; v: string } | undefined;
  let i = 0;
  CSS.walkRules((r) => {
    if (r.parent && r.parent.type === 'atrule') return;
    for (const sel of r.selectors) {
      i++;
      let ok = false; try { ok = el.matches(sel); } catch { ok = false; }
      if (!ok) continue;
      r.walkDecls(prop, (d) => { const sp = specificity(sel); if (!best || sp > best.sp || (sp === best.sp && i >= best.i)) best = { sp, i, v: d.value }; });
    }
  });
  return best?.v;
}
function mount(name: string, size: number, lefty = false) {
  const html = renderToString(h(ChordDiagram, { name, shape: bestShape(name), size, lefty }));
  const doc = new JSDOM(`<!doctype html><html><body>${html}</body></html>`).window.document;
  return doc.querySelector('svg')!;
}
const num = (v: string | undefined) => Number(v);

describe('ChordDiagram 7차 3변형 구조', () => {
  it('판(board)이 줄·프렛 전체를 덮고, 줄 이름·개방현 표시는 판 밖(위)에 있다', () => {
    const svg = mount('C', 200);
    const b = svg.querySelector('rect.board')!;
    expect(b).not.toBeNull();
    const bx = num(b.getAttribute('x')!), by = num(b.getAttribute('y')!), bw = num(b.getAttribute('width')!), bh = num(b.getAttribute('height')!);
    for (const l of svg.querySelectorAll('line.st, line.fr')) {
      for (const a of ['x1', 'x2']) { const x = num(l.getAttribute(a)!); expect(x).toBeGreaterThanOrEqual(bx); expect(x).toBeLessThanOrEqual(bx + bw); }
      for (const a of ['y1', 'y2']) { const y = num(l.getAttribute(a)!); expect(y).toBeGreaterThanOrEqual(by); expect(y).toBeLessThanOrEqual(by + bh); }
    }
    for (const t of svg.querySelectorAll('text.sn')) expect(num(t.getAttribute('y')!)).toBeLessThan(by);
    for (const c of svg.querySelectorAll('circle.open')) expect(num(c.getAttribute('cy')!) + num(c.getAttribute('r')!)).toBeLessThanOrEqual(by);
    // 너트(큰 그림 5px)가 판 안에 다 들어감: 판 위쪽 ≤ 너트 y − 2.5
    expect(by).toBeLessThanOrEqual(num(svg.querySelector('line.nut')!.getAttribute('y1')!) - 2.5 + 0.05);
    // 판은 맨 아래(첫 요소)에 깔린다
    expect(svg.firstElementChild).toBe(b);
  });

  it('줄마다 줄 번호 class(s0=G … s3=A)가 붙고, 왼손잡이 반전에서도 줄과 함께 움직인다', () => {
    for (const lefty of [false, true]) {
      const svg = mount('C', 110, lefty);
      const xs = [0, 1, 2, 3].map((i) => num(svg.querySelector(`line.st.s${i}`)!.getAttribute('x1')!));
      const sn = [...svg.querySelectorAll('text.sn')].map((t) => num(t.getAttribute('x')!));
      expect(xs).toEqual(sn); // G·C·E·A 이름 바로 아래가 그 줄
      expect(lefty ? xs[0]! > xs[3]! : xs[0]! < xs[3]!).toBe(true);
    }
  });

  it('크기 class: 100 미만은 dg-sm, 이상은 dg-lg', () => {
    expect(mount('C', 62).getAttribute('class')).toBe('dg dg-sm');
    expect(mount('C', 150).getAttribute('class')).toBe('dg dg-lg');
  });

  it('높은 위치(4fr)는 판 바깥 옆에 적고, 그림 안에 들어간다(잘리지 않음)', () => {
    for (const [size, lefty] of [[62, false], [62, true], [200, false]] as const) {
      const svg = mount('Db', size, lefty);
      const b = svg.querySelector('rect.board')!;
      const bf = svg.querySelector('text.bf')!;
      expect(bf.textContent).toBe('4fr');
      const x = num(bf.getAttribute('x')!);
      const bx = num(b.getAttribute('x')!), bw = num(b.getAttribute('width')!);
      if (lefty) { expect(bf.getAttribute('text-anchor')).toBe('start'); expect(x).toBeGreaterThan(bx + bw); }
      else { expect(bf.getAttribute('text-anchor')).toBe('end'); expect(x).toBeLessThan(bx); }
      // 글자 폭 추정(숫자 0.6em + fr 0.75 배 크기 2자 0.5em): 그림 폭 안
      // CSS가 맞춤을 덮어쓰지 않아야 속성(start/end)이 산다
      for (const st of ['A', 'B', 'C'] as const) expect(used(st, bf, 'text-anchor')).toBeUndefined();
      const fs = num(bf.getAttribute('font-size')!);
      const wEst = fs * 0.6 + fs * 0.75 * 0.5 * 2;
      if (lefty) expect(x + wEst).toBeLessThanOrEqual(size + 0.5); else expect(x - wEst).toBeGreaterThanOrEqual(-0.5);
    }
  });
});

describe('ChordDiagram 7차 3변형 모양(chords.css 규칙 적용 값)', () => {
  const lg = mount('C', 200), sm = mount('C', 62);
  const q = (svg: Element, s: string) => svg.querySelector(s)!;

  it('C 무대 조명: 판을 무대 판 색으로 채우고, 점은 발광, 줄 이름·개방현은 판 밖 색', () => {
    expect(used('C', q(lg, 'rect.board'), 'fill')).toBe('var(--c-dg-board)');
    expect(used('C', q(lg, 'circle.dot'), 'fill')).toBe('var(--c-dg-dot)');
    expect(used('C', q(lg, 'circle.dot'), 'filter')).toMatch(/glow-accent|drop-shadow/);
    expect(used('C', q(sm, 'circle.dot'), 'filter')).toMatch(/drop-shadow/);
    expect(used('C', q(lg, 'line.st'), 'stroke')).toBe('var(--c-dg-str)');
    expect(used('C', q(lg, 'line.fr'), 'stroke')).toBe('var(--c-dg-fret)');
    expect(used('C', q(lg, 'line.nut'), 'stroke')).toBe('var(--c-dg-nut)');
    expect(used('C', q(lg, 'text.sn'), 'fill')).toBe('var(--c-dg-label)');
    expect(used('C', q(lg, 'circle.open'), 'stroke')).toBe('var(--c-dg-open)');
    expect(used('C', q(lg, 'text.fn'), 'fill')).toBe('var(--c-dg-dot-text)');
    // 줄 굵기는 네 줄이 같다
    const w = [0, 1, 2, 3].map((i) => used('C', q(lg, `line.st.s${i}`), 'stroke-width'));
    expect(new Set(w).size).toBe(1);
  });

  it('B 공방 노래책: 운지판 바탕, 굵은 황동 프렛, 줄 굵기가 실제처럼 다름(C줄 가장 굵고 A줄 가장 가늚)', () => {
    expect(used('B', q(lg, 'rect.board'), 'fill')).toBe('var(--c-dg-board)');
    expect(used('B', q(lg, 'circle.dot'), 'filter')).toBe('none');
    for (const svg of [lg, sm]) {
      const w = [0, 1, 2, 3].map((i) => num(used('B', q(svg, `line.st.s${i}`), 'stroke-width')));
      expect(w[1]).toBeGreaterThan(w[2]!); // C > E
      expect(w[2]).toBeGreaterThan(w[0]!); // E > G (재엔트런트 G는 가는 줄)
      expect(w[0]).toBeGreaterThan(w[3]!); // G > A
      expect(num(used('B', q(svg, 'line.fr'), 'stroke-width'))).toBeGreaterThan(num(used('C', q(svg, 'line.fr'), 'stroke-width')));
    }
    expect(num(used('B', q(lg, 'line.fr'), 'stroke-width'))).toBeGreaterThanOrEqual(2.5);
  });

  it('A 모노 계측: 판 없음(투명), 머리카락 선(1.2 이하), 각진 너트, 발광 없음', () => {
    expect(used('A', q(lg, 'rect.board'), 'fill')).toBe('none');
    for (const svg of [lg, sm]) {
      for (const s of ['line.fr', 'line.st.s1', 'line.st.s3']) expect(num(used('A', q(svg, s), 'stroke-width'))).toBeLessThanOrEqual(1.2);
    }
    expect(used('A', q(lg, 'line.nut'), 'stroke-linecap')).toBe('square');
    expect(used('A', q(lg, 'circle.dot'), 'filter')).toBe('none');
  });

  it('세 스타일 모두 색은 토큰(var(--…))만 쓴다(.dg 규칙에 16진 색 없음)', () => {
    const bad: string[] = [];
    CSS.walkRules((r) => { if (!r.selector.includes('.dg')) return; r.walkDecls((d) => { if (/#[0-9a-f]{3,8}\b|rgba?\(/i.test(d.value)) bad.push(`${r.selector} ${d.prop}: ${d.value}`); }); });
    expect(bad).toEqual([]);
  });
});
