// 7차 D2-1(개발팀 O): 튜너 계기 3변형(A 눈금자·B 반원 바늘·C LED 칸) — 센트→위치 계산 공유,
// 바깥 요소의 data-testid·역할·aria-label은 세 변형 모두 같음, 대기·신호 없음·맞음·높음·낮음 표현, 보정 판정 칸.
import { describe, it, expect } from 'vitest';
import { h } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { JSDOM } from 'jsdom';
import { StyleContext } from '../../src/ui/theme.ts';
import { Ruler, centsUnit, ledIndex, arcAngle, linearX, judgeOf, LED_COUNT } from '../../src/ui/Ruler.tsx';
import { TunerScreen } from '../../src/ui/TunerScreen.tsx';
import { CalCell } from '../../src/ui/CalibrationScreen.tsx';

type Style = 'A' | 'B' | 'C';
const STYLES: Style[] = ['A', 'B', 'C'];
const doc = (html: string) => new JSDOM(`<body>${html}</body>`).window.document;
const gauge = (style: Style, props: Parameters<typeof Ruler>[0]) =>
  doc(renderToString(h(StyleContext.Provider, { value: style }, h(Ruler, props)))).querySelector('[data-testid="tuner-gauge"]')!;

describe('센트 → 위치 계산(세 변형 공유)', () => {
  it('±50 밖은 끝으로, 없으면 null', () => {
    expect(centsUnit(7)).toBeCloseTo(0.14);
    expect(centsUnit(-25)).toBeCloseTo(-0.5);
    expect(centsUnit(80)).toBe(1);
    expect(centsUnit(-300)).toBe(-1);
    expect(centsUnit(null)).toBeNull();
  });
  it('C LED: 21칸, 5센트 간격, 가운데 10', () => {
    expect(LED_COUNT).toBe(21);
    expect(ledIndex(0)).toBe(10);
    expect(ledIndex(2)).toBe(10);
    expect(ledIndex(7)).toBe(11);
    expect(ledIndex(-12)).toBe(8);
    expect(ledIndex(50)).toBe(20);
    expect(ledIndex(-90)).toBe(0);
  });
  it('B 바늘 각도 ±62°, A 눈금자 선형', () => {
    expect(arcAngle(50)).toBeCloseTo(62);
    expect(arcAngle(-25)).toBeCloseTo(-31);
    expect(arcAngle(0)).toBe(0);
    expect(linearX(-50, 20, 120)).toBe(20);
    expect(linearX(0, 20, 120)).toBe(70);
    expect(linearX(50, 20, 120)).toBe(120);
  });
  it('판정 색 묶음: 맞음·거의 맞음 → ok, 높음·낮음·많이 → unsure, 신호 없음·여러 줄 → na', () => {
    expect(judgeOf('intune')).toBe('ok');
    expect(judgeOf('ok')).toBe('ok');
    expect(judgeOf('high')).toBe('unsure');
    expect(judgeOf('low')).toBe('unsure');
    expect(judgeOf('far')).toBe('unsure');
    expect(judgeOf('none')).toBe('na');
    expect(judgeOf('multi')).toBe('na');
  });
});

describe('계기 변형 렌더(StyleContext.Provider A·B·C)', () => {
  it('바깥 요소: 세 변형 모두 같은 data-testid·역할·aria-label, 변형 표시만 다름', () => {
    for (const s of STYLES) {
      const g = gauge(s, { cents: 7, off: false, status: 'high' });
      expect(g.tagName.toLowerCase()).toBe('svg');
      expect(g.getAttribute('role')).toBe('img');
      expect(g.getAttribute('aria-label')).toBe('센트 오차 7');
      expect(g.getAttribute('data-variant')).toBe(s);
      expect(g.getAttribute('data-judge')).toBe('unsure');
      expect(g.classList.contains('ruler')).toBe(true);
      expect(gauge(s, { cents: null, off: true, status: 'none' }).getAttribute('aria-label')).toBe('신호 없음');
    }
  });
  it('Provider 없으면 C(기본)', () => {
    const g = doc(renderToString(h(Ruler, { cents: 0, off: false, status: 'intune' }))).querySelector('[data-testid="tuner-gauge"]')!;
    expect(g.getAttribute('data-variant')).toBe('C');
  });
  it('A 눈금자: 41눈금(2.5센트), 긴 눈금 5개, 바늘 x = 선형 위치, 맞음 띠 ±3', () => {
    const g = gauge('A', { cents: 7, off: false, status: 'high' });
    expect(g.querySelectorAll('.tk').length).toBe(41);
    expect(g.querySelectorAll('.tk.maj').length).toBe(5);
    const n = g.querySelector('.needle')!;
    const zone = g.querySelector('.zone')!;
    const zx = Number(zone.getAttribute('x')), zw = Number(zone.getAttribute('width'));
    const nx = Number(n.getAttribute('x')) + Number(n.getAttribute('width')) / 2;
    expect(nx).toBeGreaterThan(zx + zw); // +7은 맞음 띠 오른쪽
    expect([...g.querySelectorAll('text')].map((t) => t.textContent)).toEqual(expect.arrayContaining(['낮음', '높음', '0', '+25', '−50']));
  });
  it('B 반원: 바늘 회전 = arcAngle, 맞음 호, 축', () => {
    const g = gauge('B', { cents: -25, off: false, status: 'low' });
    expect(g.querySelector('.needle')!.getAttribute('style')).toContain('rotate(-31');
    expect(g.querySelector('.zone')).not.toBeNull();
    expect(g.querySelector('.hub')).not.toBeNull();
    expect(g.querySelectorAll('.tk').length).toBe(21);
  });
  it('C LED: 21칸, 현재 칸 하나 켜짐(판정 색), 가운데까지 옅게 켜짐', () => {
    const g = gauge('C', { cents: -12, off: false, status: 'low' });
    const cells = [...g.querySelectorAll('.led')];
    expect(cells.length).toBe(21);
    expect(cells.findIndex((c) => c.classList.contains('lit'))).toBe(8);
    expect(cells.filter((c) => c.classList.contains('lit')).length).toBe(1);
    expect(cells.map((c, i) => (c.classList.contains('trail') ? i : -1)).filter((i) => i >= 0)).toEqual([9]);
    expect(cells[10]!.classList.contains('center')).toBe(true);
    const ok = [...gauge('C', { cents: 1, off: false, status: 'intune' }).querySelectorAll('.led')];
    expect(ok.findIndex((c) => c.classList.contains('lit'))).toBe(10);
  });
  it('신호 없음: 위치 표시 없음(A·B 바늘 가운데 점선용 off, C 켜진 칸 없음)', () => {
    for (const s of STYLES) {
      const g = gauge(s, { cents: null, off: true, status: 'none' });
      expect(g.classList.contains('off')).toBe(true);
      expect(g.getAttribute('data-judge')).toBe('na');
      expect(g.querySelectorAll('.lit').length).toBe(0);
    }
  });
  it('대기: 바늘·켜진 칸을 그리지 않음(흐림 없이 모양으로 구분)', () => {
    for (const s of STYLES) {
      const g = gauge(s, { cents: null, off: true, status: 'none', standby: true });
      expect(g.classList.contains('standby')).toBe(true);
      expect(g.querySelector('.needle')).toBeNull();
      expect(g.querySelectorAll('.lit, .trail').length).toBe(0);
      expect(g.getAttribute('aria-label')).toBe('신호 없음'); // 접근성 이름은 기존 그대로
    }
  });
});

describe('튜너 화면 대기 상태(정적 렌더 = 시작 전)', () => {
  const render = (style: Style) => doc(renderToString(h(StyleContext.Provider, { value: style }, h(TunerScreen, {
    makeSource: () => { throw new Error('not used'); },
    settings: { tuning: 'standard', a4: 440, hand: 'right' } as never, onSettings() {},
  }))));
  it('대기: data-status는 none 그대로, 글자 「대기」 + 시계 모양, 흐림(opacity) 없음', () => {
    for (const s of STYLES) {
      const d = render(s);
      const ro = d.querySelector('.readout')!;
      expect(ro.classList.contains('standby')).toBe(true);
      const st = d.querySelector('[data-testid="tuner-status"]')!;
      expect(st.getAttribute('data-status')).toBe('none');
      expect(st.textContent).toBe('대기');
      expect(st.querySelector('use')!.getAttribute('href')).toBe('#i-wait');
      expect(d.querySelector('[data-testid="tuner-gauge"]')!.getAttribute('data-variant')).toBe(s);
      expect(d.querySelector('[data-testid="tuner-note"]')).not.toBeNull();
      expect(d.querySelector('[data-testid="tuner-cents"]')).not.toBeNull();
    }
  });
});

describe('보정 화면 판정 칸', () => {
  const cell = (kind: 'ok' | 'bad' | 'now' | 'na') => doc(renderToString(h(CalCell, { i: 0, name: 'G', kind, label: 'x', done: kind === 'ok' }))).querySelector('div')!;
  it('칸마다 모양(아이콘) + 글자 + 판정 클래스, testid·data-done 유지', () => {
    const icons = { ok: '#i-ok', bad: '#i-bad', now: '#i-mic', na: '#i-wait' } as const;
    for (const k of ['ok', 'bad', 'now', 'na'] as const) {
      const c = cell(k);
      expect(c.classList.contains(k)).toBe(true);
      expect(c.classList.contains('cal-cell')).toBe(true);
      expect(c.getAttribute('data-testid')).toBe('calib-string-0');
      expect(c.querySelector('use')!.getAttribute('href')).toBe(icons[k]);
      expect(c.querySelector('.lb')!.textContent).toBe('x');
      expect(c.querySelector('.nm')!.textContent).toBe('G');
    }
    expect(cell('ok').getAttribute('data-done')).toBe('1');
    expect(cell('na').getAttribute('data-done')).toBe('0');
  });
});
