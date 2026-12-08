// 5차 U4 추가(PM): 기본곡 meta.strumPatternId 반영, 코드 진행 연습곡은 쉬운 조 추천 없음.
import { describe, it, expect } from 'vitest';
import { h, type VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { JSDOM } from 'jsdom';
import { builtinToSong, loadBuiltinSources, resolveStrumId } from '../../src/ui/builtin.ts';
import { strumPattern } from '../../src/ui/strum.ts';
import { PATTERNS } from '../../src/accomp/patterns.ts';
import { SongScreen } from '../../src/ui/SongScreen.tsx';
import type { AppSettings } from '../../src/store/types.ts';

const doc = (vnode: VNode<any>) => new JSDOM(`<body>${renderToString(vnode)}</body>`).window.document;
const STD: AppSettings = { tuning: 'standard', a4: 440, hand: 'right' };
const noop = () => undefined;
const cho = (time: string, body: string) => `{title: 가짜}\n{key: C}\n{time: ${time}}\n{tempo: 90}\n${body}\n`;

describe('기본곡 스트로크 패턴(meta.strumPatternId)', () => {
  it('곡 항목의 패턴 id를 쓴다', () => {
    const s = builtinToSong({ id: 'a', title: '가짜', license: 'original', chordpro: cho('4/4', '[C:4]가 [G:4]나'), meta: { strumPatternId: 'du44' } });
    expect(s.meta.strumPatternId).toBe('du44');
    const w = builtinToSong({ id: 'b', title: '가짜', license: 'original', chordpro: cho('3/4', '[C:3]가'), meta: { strumPatternId: 'waltz34-down' } });
    expect(w.meta.strumPatternId).toBe('waltz34-down');
  });
  it('없는 id·박자표가 다른 id → 그 박자표의 기본 패턴(대응표)', () => {
    expect(resolveStrumId('reggae44', '4/4')).toBe('basic44');
    expect(resolveStrumId('waltz34', '4/4')).toBe('basic44');
    expect(resolveStrumId(undefined, '6/8')).toBe('six8');
    expect(resolveStrumId('basic44', '6/8')).toBe('six8');
  });
  it('6/8 곡은 지정이 없어도 six8(이전에는 basic44가 붙어 표시가 4/4였음)', () => {
    const s = builtinToSong({ id: 'c', title: '가짜', license: 'original', chordpro: cho('6/8', '[C:6]가') });
    expect(s.meta.strumPatternId).toBe('six8');
    expect(strumPattern(s.meta.strumPatternId, '6/8').cells).toHaveLength(6);
  });
  it('반주 패턴 전부를 악보 화면 표시도 같은 모양으로 그린다', () => {
    for (const p of PATTERNS) {
      const view = strumPattern(p.id, p.timeSig);
      const dirs = view.cells.filter((c) => c.dir).map((c) => c.dir).join('');
      const play = p.steps.map((st) => (st.dir === 'down' ? 'D' : 'U')).join('');
      expect(dirs, p.id).toBe(play);
    }
  });
  it('실제 기본곡: 지정한 패턴 id가 반주 패턴에 있고 박자표가 맞음, 앱에 그대로 반영', () => {
    for (const b of loadBuiltinSources()) {
      const id = (b as { meta?: { strumPatternId?: string } }).meta?.strumPatternId;
      const s = builtinToSong(b);
      if (id) {
        const p = PATTERNS.find((x) => x.id === id);
        expect(p, `${b.title}: ${id}`).toBeTruthy();
        expect(p!.timeSig, b.title).toBe(s.meta.timeSig);
        expect(s.meta.strumPatternId, b.title).toBe(id);
      }
    }
  });
});

describe('쉬운 조 추천: 코드 진행 연습곡은 띄우지 않음', () => {
  // Bb·E 등 어려운 코드 → 쉬운 조 추천 대상
  const hard = builtinToSong({ id: 'h', title: '가짜 바레', license: 'original', chordpro: cho('4/4', '[Bb:4]가 [E:4]나 [Bb:4]다 [Eb:4]라') });
  it('창작·만료곡(분류 없음 포함)은 그대로 추천', () => {
    for (const category of [undefined, 'original', 'traditional'] as const) {
      const d = doc(h(SongScreen, { song: hard, settings: STD, onBack: noop, onView: noop, onPractice: noop, category }));
      expect(d.querySelector('[data-testid="easy-key"]'), String(category)).not.toBeNull();
    }
  });
  it('progression이면 추천 없음', () => {
    const d = doc(h(SongScreen, { song: hard, settings: STD, onBack: noop, onView: noop, onPractice: noop, category: 'progression' }));
    expect(d.querySelector('[data-testid="easy-key"]')).toBeNull();
  });
});
