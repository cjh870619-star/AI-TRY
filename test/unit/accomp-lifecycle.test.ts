// P4-4 iOS 중단·복귀 상태 전이(순수 함수)
import { describe, it, expect } from 'vitest';
import { transition, type LcState, type LcEvent } from '../../src/accomp/lifecycle.ts';

const run = (s: LcState, ...evs: LcEvent[]) => {
  const acts: string[][] = [];
  for (const e of evs) { const r = transition(s, e); s = r.state; acts.push(r.actions); }
  return { state: s, acts };
};

describe('P4-4 lifecycle', () => {
  it('재생: 세션 playback → 컨텍스트 재개 → 예약 시작 → 화면 켜둠', () => {
    const r = transition('idle', { type: 'play' });
    expect(r.state).toBe('playing');
    expect(r.actions).toEqual(['setSessionPlayback', 'resumeContext', 'startScheduling', 'acquireWakeLock']);
  });
  it('일시정지: 예약 멈춤 + 화면 켜둠 해제', () => {
    expect(transition('playing', { type: 'pause' })).toEqual({ state: 'paused', actions: ['stopScheduling', 'releaseWakeLock'] });
  });
  it('재생 중 화면 숨김(잠금·앱 전환) → 중단, 돌아와도 자동 재생 안 함(탭하여 이어서 재생)', () => {
    const r = run('playing', { type: 'hidden' }, { type: 'visible' });
    expect(r.state).toBe('interrupted');
    expect(r.acts[0]).toEqual(['savePosition', 'stopScheduling', 'releaseWakeLock']);
    expect(r.acts[1]).toEqual([]);
  });
  for (const cs of ['interrupted', 'suspended'] as const) {
    it(`재생 중 AudioContext '${cs}'(전화·시리·다른 앱 소리) → 중단`, () => {
      const r = transition('playing', { type: 'ctx', state: cs });
      expect(r.state).toBe('interrupted');
      expect(r.actions).toContain('stopScheduling');
    });
  }
  it('중단 상태에서 탭 → 저장 위치부터 재생', () => {
    const r = transition('interrupted', { type: 'resumeTap' });
    expect(r.state).toBe('playing');
    expect(r.actions).toEqual(['setSessionPlayback', 'resumeContext', 'restorePosition', 'startScheduling', 'acquireWakeLock']);
  });
  it('재생 중 running 알림·visible은 상태 유지(visible이면 화면 켜둠 다시 요청)', () => {
    expect(transition('playing', { type: 'ctx', state: 'running' })).toEqual({ state: 'playing', actions: [] });
    expect(transition('playing', { type: 'visible' })).toEqual({ state: 'playing', actions: ['acquireWakeLock'] });
  });
  it('일시정지·정지 중 숨김/컨텍스트 변화는 무시', () => {
    for (const s of ['idle', 'paused', 'ended'] as const) {
      expect(transition(s, { type: 'hidden' })).toEqual({ state: s, actions: [] });
      expect(transition(s, { type: 'ctx', state: 'suspended' })).toEqual({ state: s, actions: [] });
    }
  });
  it('곡 끝 → ended, 컨텍스트 closed → idle', () => {
    expect(transition('playing', { type: 'ended' })).toEqual({ state: 'ended', actions: ['stopScheduling', 'releaseWakeLock'] });
    expect(transition('playing', { type: 'ctx', state: 'closed' }).state).toBe('idle');
  });
  it('중단 상태에서 일시정지 버튼 → paused(위치 유지)', () => {
    expect(transition('interrupted', { type: 'pause' })).toEqual({ state: 'paused', actions: [] });
  });
});
