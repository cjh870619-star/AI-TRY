// 코드 전환 연습 결과 화면 정적 렌더(4차 재작업, 검수 중2·하4·하5)
import { describe, it, expect } from 'vitest';
import { h, type VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { JSDOM } from 'jsdom';
import { DrillResult } from '../../src/ui/DrillScreen.tsx';
import { buildDrillPlan } from '../../src/practice/drill.ts';
import type { Judgment } from '../../src/dsp/eval/index.ts';

const doc = (v: VNode<any>) => new JSDOM(`<body>${renderToString(v)}</body>`).window.document;
const noop = () => undefined;
function j(p: Partial<Judgment> & { beat: number }): Judgment {
  return {
    index: p.beat, expected: 'C', expectedTime: 0, chord: 'match', chordScore: 0.9, chordAltScore: 0.5, bestAlt: null,
    strings: ['ok', 'ok', 'ok', 'ok'], stringConf: ['high', 'high', 'high', 'high'], pairWeak: [false, false, false, false],
    onsetTime: 0, onsetOffsetMs: 5, timing: 'ok', emittedAt: 0, latencyMs: 200, missedStreak: 0, latencyAdjustMs: 0, ...p,
  } as Judgment;
}
const plan = buildDrillPlan({ chords: ['C', 'Am'], bpm: 60, beatsPerChord: 2, seconds: 30 }); // 전환 14 (2,4,…,28)
function render(over: Record<number, Partial<Judgment>>) {
  const all = plan.events.map((e) => j({ beat: e.beat, expected: e.chord, ...(over[e.beat] ?? {}) }));
  return doc(h(DrillResult, { plan, all, saved: 'yes', played: 30, silent: false, calId: 'c', onBack: noop, onSetup: noop, onAgain: noop }));
}

describe('결과 화면', () => {
  it("틀림 1번(14번 중) → '판정 오류일 수 있음' 안내, 놓침은 '놓침'으로 구분, 전환 박별 상세(늦음 ms)", () => {
    const d = render({
      2: { chord: 'mismatch' },
      4: { chord: null, timing: 'missed', onsetOffsetMs: null, strings: [], stringConf: [] },
      6: { timing: 'late', onsetOffsetMs: 82 },
    });
    expect(d.querySelector('[data-testid="drill-res-doubt"]')?.textContent).toContain('판정 오류일 수 있습니다');
    const cell = (b: number) => d.querySelector(`[data-testid="drill-res-transitions"] [data-beat="${b}"]`)!;
    expect(cell(2).textContent).toContain('틀림');
    expect(cell(4).getAttribute('data-verdict')).toBe('missed');
    expect(cell(4).textContent).toContain('놓침');
    expect(cell(4).textContent).not.toContain('틀림');
    const li = [...d.querySelectorAll('[data-testid="drill-res-detail"] li')];
    expect(li.length).toBe(14);
    expect(li[0]!.textContent).toBe('1마디 3박C→Am틀림박자 정확');
    expect(li[1]!.textContent).toBe('2마디 1박Am→C놓침');
    expect(li[2]!.textContent).toContain('느림 82ms');
    expect(d.querySelector('[data-testid="drill-res-success"]')!.textContent).toBe('12 / 14');
    expect(d.body.textContent).toContain('14번 중 12번 맞음, 틀림 1, 놓침 1');
    expect(d.body.textContent).not.toContain('실패');
  });

  it('틀림이 많으면(3/14 = 21%) 안내 없음, 놓침만 있어도 안내 없음', () => {
    expect(render({ 2: { chord: 'mismatch' }, 4: { chord: 'mismatch' }, 6: { chord: 'mismatch' } }).querySelector('[data-testid="drill-res-doubt"]')).toBeNull();
    expect(render({ 4: { chord: null, timing: 'missed', onsetOffsetMs: null, strings: [], stringConf: [] } }).querySelector('[data-testid="drill-res-doubt"]')).toBeNull();
    expect(render({}).querySelector('[data-testid="drill-res-doubt"]')).toBeNull();
  });

  it('자주 안 울린 줄: 큰 숫자(안 울림)와 코드별 숫자가 같은 기준, 약한 판정은 따로', () => {
    const d = render({
      0: { strings: ['ok', 'muted', 'ok', 'ok'] }, 1: { strings: ['ok', 'muted', 'ok', 'ok'] },
      3: { strings: ['ok', 'muted', 'ok', 'ok'], stringConf: ['high', 'medium', 'high', 'high'] },
    });
    const row = d.querySelector('[data-testid="drill-res-weak"] [data-string="3"]')!;
    expect(row.querySelector('.drill-wk small')!.textContent).toBe('C에서 2번 · 약한 판정 Am 1');
    expect(row.querySelector('.cnt')!.textContent).toBe('2번');
    expect(row.textContent).toContain('(+약한 판정 1)');
  });
});
