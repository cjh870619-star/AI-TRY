// 코드 확인 화면 상태 전이(개발팀 F, 품질검수 재작업 중1): 워커 신호 chordcheckStrum{active}로 '듣는 중'·직전 결과 흐리게.
import { describe, it, expect } from 'vitest';
import { initialCheckState, reduceCheck, strumSignal, type CheckState } from '../../src/ui/chord-check-state.ts';
import type { CheckInput } from '../../src/ui/chord-check-view.ts';
import { bestShape } from '../../src/music/index.ts';

const C = bestShape('C')!;
const res = (p: Partial<CheckInput> = {}): CheckInput => ({
  verdict: 'match', strings: ['rang', 'rang', 'rang', 'rang'], stringConfidence: ['high', 'high', 'high', 'high'], frets: [0, 0, 0, 3], chord: 'C', ...p,
});
const run = (s: CheckState, ...ev: Parameters<typeof reduceCheck>[1][]) => ev.reduce(reduceCheck, s);

describe('strumSignal: 워커 메시지 해석', () => {
  it('chordcheckStrum만 boolean, 나머지는 null', () => {
    expect(strumSignal({ type: 'chordcheckStrum', active: true })).toBe(true);
    expect(strumSignal({ type: 'chordcheckStrum', active: false })).toBe(false);
    expect(strumSignal({ type: 'level', db: -40 })).toBeNull();
    expect(strumSignal({ type: 'chordcheckStrum' })).toBeNull();
  });
});

describe('reduceCheck', () => {
  it('대기 → 스트럼 감지 → 듣는 중(흐릴 결과 없음) → 결과', () => {
    let s = initialCheckState(0);
    s = reduceCheck(s, { type: 'strum', active: true, now: 1 });
    expect(s.phase).toBe('listening');
    expect(s.dim).toBe(false);
    s = reduceCheck(s, { type: 'result', result: res(), shape: C, now: 2 });
    expect(s.phase).toBe('result');
    expect(s.result?.verdict).toBe('match');
    expect(s.recent.map((x) => x.look.text)).toEqual(['맞음']);
  });

  it('결과 뒤 새 스트럼 감지 → 직전 결과를 흐리게 + 듣는 중, 새 결과가 오면 흐림 해제', () => {
    let s = run(initialCheckState(0), { type: 'strum', active: true, now: 1 }, { type: 'result', result: res({ verdict: 'mismatch', likely: 'C6' }), shape: C, now: 2 });
    s = reduceCheck(s, { type: 'strum', active: true, now: 2.3 });
    expect(s.phase).toBe('listening');
    expect(s.dim).toBe(true);
    expect(s.result?.verdict).toBe('mismatch'); // 화면에는 흐리게 남음
    s = reduceCheck(s, { type: 'result', result: res(), shape: C, now: 3 });
    expect(s.dim).toBe(false);
    expect(s.result?.verdict).toBe('match');
    expect(s.recent.map((x) => x.look.text)).toEqual(['다름', '맞음']);
  });

  it('감지 뒤 결과 없이 끝남(active false) → 판정 못함 안내, 직전 결과는 계속 흐리게', () => {
    let s = run(initialCheckState(0), { type: 'result', result: res(), shape: C, now: 1 }, { type: 'strum', active: true, now: 2 });
    s = reduceCheck(s, { type: 'strum', active: false, now: 2.6 });
    expect(s.phase).toBe('result');
    expect(s.missed).toBe(true);
    expect(s.dim).toBe(true);
    // 결과가 이미 온 뒤의 active:false는 아무것도 바꾸지 않음
    let t = run(initialCheckState(0), { type: 'strum', active: true, now: 1 }, { type: 'result', result: res(), shape: C, now: 1.5 });
    t = reduceCheck(t, { type: 'strum', active: false, now: 1.6 });
    expect(t.missed).toBe(false);
    expect(t.dim).toBe(false);
  });

  it('최근 기록 4개, 연속 안 울림 판단용 prevMuted 전달', () => {
    let s = initialCheckState(0);
    for (let k = 0; k < 6; k++) s = reduceCheck(s, { type: 'result', result: res({ strings: ['rang', 'muted', 'rang', 'rang'], stringConfidence: ['high', 'medium', 'high', 'high'] }), shape: C, now: k });
    expect(s.recent).toHaveLength(4);
    expect(s.prevMuted).toEqual([1]);
    expect(s.recent.at(-1)!.look.text).toBe('맞음');
  });

  it('활동 시각(1분 무음 판단)은 스트럼·결과로 갱신', () => {
    const s = run(initialCheckState(0), { type: 'strum', active: true, now: 5000 });
    expect(s.lastAct).toBe(5000);
  });
});
