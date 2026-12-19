// 연습 결과 글 요약(대표 요청 12. 18.)
import { describe, it, expect } from 'vitest';
import { practiceFeedback } from '../../src/practice/feedback.ts';
import type { Judgment } from '../../src/dsp/eval/index.ts';

function j(i: number, expected: string, chord: Judgment['chord'], timing: Judgment['timing'], muted: number[] = []): Judgment {
  return {
    index: i, beat: i, bar: Math.floor(i / 4), expected, expectedTime: i, chord, chordScore: null, chordAltScore: null, bestAlt: null,
    strings: [0, 1, 2, 3].map((k) => (muted.includes(k) ? 'muted' : 'ok')) as Judgment['strings'],
    stringConf: ['high', 'high', 'high', 'high'], pairWeak: [false, false], onsetTime: null, onsetOffsetMs: 0, timing, emittedAt: 0,
  } as unknown as Judgment;
}
const song = (n: number, f: (i: number) => [Judgment['chord'], Judgment['timing']], chordOf = (i: number) => (Math.floor(i / 4) % 2 ? 'G7' : 'C')) =>
  Array.from({ length: n }, (_, i) => { const [c, t] = f(i); return j(i, chordOf(i), c, t); });

describe('practiceFeedback', () => {
  it('모두 맞으면 칭찬 + 다음 도전', () => {
    const fb = practiceFeedback(song(32, () => ['match', 'ok']));
    expect(fb.tone).toBe('great');
    expect(fb.headline).toContain('아주 잘했습니다');
    expect(fb.points).toEqual(['다음엔 빠르기를 5 BPM 올리거나, 다른 곡에 도전해 보세요.']);
  });
  it('거의 안 들리면 마이크·거리 안내', () => {
    const fb = practiceFeedback(song(16, (i) => (i < 2 ? ['match', 'ok'] : [null, 'missed'])));
    expect(fb.tone).toBe('quiet');
    expect(fb.points.join(' ')).toContain('가까이');
  });
  it('코드 바뀌는 첫 박을 자주 틀리면 미리 옮기라고, 많이 틀린 코드 이름(조사 포함)', () => {
    const fb = practiceFeedback(song(32, (i) => (i % 4 === 0 && i > 0 ? ['mismatch', 'late'] : ['match', 'ok'])), { display: (c) => c });
    const all = fb.points.join('\n');
    expect(all).toContain('코드가 바뀌는 첫 박');
    expect(all).toMatch(/(C|G7) 코드에서 \d번 틀렸습니다/);
    expect(fb.points.length).toBeLessThanOrEqual(3);
  });
  it('빠름이 많으면 클릭을 끝까지 들으라고', () => {
    const fb = practiceFeedback(song(20, (i) => (i % 2 ? ['match', 'early'] : ['match', 'ok'])));
    expect(fb.points.join(' ')).toContain('조금 빠릅니다');
  });
  it('안 울린 줄 안내(번호·이름)', () => {
    const list = Array.from({ length: 12 }, (_, i) => j(i, 'C', 'match', 'ok', [3]));
    expect(practiceFeedback(list).points.join(' ')).toContain('1번 줄(A)이 12번 안 울렸습니다');
  });
  it('박자만 판정(빠른 곡)이면 코드 이야기는 하지 않음', () => {
    const fb = practiceFeedback(song(16, () => ['mismatch', 'ok']), { timingOnly: true });
    expect(fb.headline).not.toContain('코드');
    expect(fb.points.join(' ')).not.toContain('코드에서');
  });
  it('판정이 없으면 안내만', () => {
    expect(practiceFeedback([]).headline).toBe('판정할 박이 없었습니다.');
  });
});

describe('코드 이름 조사', () => {
  it('G7을 / C를', () => {
    const only = (name: string) => practiceFeedback(Array.from({ length: 8 }, (_, i) => j(i, name, i < 4 ? 'mismatch' : 'match', 'ok'))).points.join(' ');
    expect(only('G7')).toContain('G7을 눌러');
    expect(only('C')).toContain('C를 눌러');
  });
});

describe('지난번과 비교', () => {
  it('같은 곡 직전 기록보다 오르면 %p로 알림', () => {
    const list = Array.from({ length: 16 }, (_, i) => j(i, 'C', 'match', i < 12 ? 'ok' : 'late'));
    const fb = practiceFeedback(list, { previous: { chordMatchRate: 0.8, timingOkRate: 0.5 } });
    expect(fb.progress).toBe('지난번보다 코드가 20%p, 박자가 25%p 좋아졌습니다.');
  });
  // 리텐션 1차 ③: 좋아진 것 먼저, 내려간 숫자는 말하지 않음
  const half = Array.from({ length: 16 }, (_, i) => j(i, 'C', i < 8 ? 'match' : 'mismatch', 'ok'));
  const rec = { nth: 5, best: { label: '코드', pct: 88, date: '12. 3.' } };
  it('하나만 오르면 오른 것만', () => {
    expect(practiceFeedback(half, { previous: { chordMatchRate: 0.9, timingOkRate: 0.5 }, record: rec }).progress).toBe('지난번보다 박자가 50%p 좋아졌습니다.');
  });
  it('내려가기만 하면 숫자 없이 몇 번째와 가장 좋았던 기록', () => {
    const fb = practiceFeedback(half, { previous: { chordMatchRate: 0.9, timingOkRate: 1 }, record: rec });
    expect(fb.progress).toBe('이 곡 5번째 연습입니다. 이 곡 가장 좋았던 기록: 코드 88%(12. 3.).');
    expect(fb.progress).not.toMatch(/내려|떨어/);
  });
  it('같으면 안정됐다', () => {
    expect(practiceFeedback(half, { previous: { chordMatchRate: 0.5, timingOkRate: 1 } }).progress).toBe('지난번과 같은 수준으로 안정됐습니다.');
  });
  it('내려갔는데 기록 정보가 없으면 비교 문구 없음', () => {
    expect(practiceFeedback(half, { previous: { chordMatchRate: 0.9, timingOkRate: 1 } }).progress).toBeUndefined();
  });
  it('기록이 없으면 비교 문구 없음', () => {
    expect(practiceFeedback([j(0, 'C', 'match', 'ok')]).progress).toBeUndefined();
  });
});

describe('다시 볼 마디', () => {
  it('잘했어도 틀린 마디가 있으면 마디 번호를 알려 줌', () => {
    const list = song(32, (i) => (i === 5 || i === 29 ? ['mismatch', 'ok'] : ['match', 'ok']));
    const fb = practiceFeedback(list);
    expect(fb.tone).toBe('great');
    expect(fb.points.join('\n')).toContain('2, 8마디에서 틀리거나 놓친 박');
    expect(fb.points.length).toBeLessThanOrEqual(3);
  });
});
