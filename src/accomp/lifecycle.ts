/**
 * P4-4 재생 상태 전이(순수 함수). player.ts가 actions를 실제 동작으로 옮긴다.
 *
 * iOS 사파리 규칙(10_research 4-2):
 *  - 화면 잠금·앱 전환(hidden)이나 전화·시리(AudioContext 'interrupted'/'suspended')가 오면 재생이 끊긴다.
 *  - 돌아와도 사용자 제스처 없이는 다시 소리를 못 낼 수 있으므로 자동 재개하지 않고
 *    '탭하여 이어서 재생' 상태(interrupted)로 둔다. 탭하면 저장한 박부터 다시 예약.
 */
export type LcState = 'idle' | 'playing' | 'paused' | 'interrupted' | 'ended';
export type CtxState = 'running' | 'suspended' | 'interrupted' | 'closed';
export type LcEvent =
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'resumeTap' }
  | { type: 'hidden' }
  | { type: 'visible' }
  | { type: 'ctx'; state: CtxState }
  | { type: 'ended' };
export type LcAction =
  | 'setSessionPlayback'
  | 'resumeContext'
  | 'startScheduling'
  | 'stopScheduling'
  | 'acquireWakeLock'
  | 'releaseWakeLock'
  | 'savePosition'
  | 'restorePosition';

const START: LcAction[] = ['setSessionPlayback', 'resumeContext', 'startScheduling', 'acquireWakeLock'];
const STOP: LcAction[] = ['stopScheduling', 'releaseWakeLock'];

export function transition(s: LcState, e: LcEvent): { state: LcState; actions: LcAction[] } {
  if (e.type === 'ctx' && e.state === 'closed') return { state: 'idle', actions: s === 'playing' ? [...STOP] : [] };
  switch (s) {
    case 'idle':
    case 'paused':
    case 'ended':
      if (e.type === 'play' || e.type === 'resumeTap') return { state: 'playing', actions: [...START] };
      return { state: s, actions: [] };
    case 'interrupted':
      if (e.type === 'play' || e.type === 'resumeTap')
        return { state: 'playing', actions: ['setSessionPlayback', 'resumeContext', 'restorePosition', 'startScheduling', 'acquireWakeLock'] };
      if (e.type === 'pause') return { state: 'paused', actions: [] };
      return { state: s, actions: [] };
    case 'playing':
      switch (e.type) {
        case 'pause': return { state: 'paused', actions: [...STOP] };
        case 'ended': return { state: 'ended', actions: [...STOP] };
        case 'hidden': return { state: 'interrupted', actions: ['savePosition', ...STOP] };
        case 'visible': return { state: 'playing', actions: ['acquireWakeLock'] };
        case 'ctx':
          if (e.state === 'running') return { state: 'playing', actions: [] };
          return { state: 'interrupted', actions: ['savePosition', ...STOP] };
        default: return { state: s, actions: [] };
      }
  }
}
