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

  it('4 strings, 5 frets, nut, finger numbers', () => {
    const { svg } = svgOf('G7');
    expect(svg.querySelectorAll('line.st').length).toBe(4);
    expect(svg.querySelectorAll('line.fr').length).toBe(5);
    expect(svg.querySelectorAll('line.nut').length).toBe(1);
    expect([...svg.querySelectorAll('text.fn')].map((t) => t.textContent)).toEqual(['2', '1', '3']);
    expect(svg.querySelectorAll('circle.open').length).toBe(1); // G string open
    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('aria-label')).toBe('G7 운지: G 줄 개방, C 줄 2프렛, E 줄 1프렛, A 줄 2프렛');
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
    expect(diagramLabel('F', bestShape('F')!)).toBe('F 운지: G 줄 2프렛, C 줄 개방, E 줄 1프렛, A 줄 개방');
  });
});
