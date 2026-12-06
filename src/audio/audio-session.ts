/**
 * iOS Safari 오디오 세션(navigator.audioSession) 조정.
 * 반주는 무음 스위치에서도 들리도록 'playback'을 쓰지만, 'playback' 상태에서는 마이크(getUserMedia)가
 * "AudioSession category is not compatible with audio capture"로 실패한다.
 * 그래서 마이크를 쓰는 동안에는 'auto'(마이크와 재생을 함께 허용하는 기본값)를 유지하고,
 * 마이크가 없을 때만 'playback'을 허용한다.
 */
type SessionType = 'playback' | 'auto' | 'ambient' | 'play-and-record';
type NavExt = { audioSession?: { type: string } };

let micUsers = 0;

function nav(): NavExt | undefined {
  return typeof navigator !== 'undefined' ? (navigator as unknown as NavExt) : undefined;
}

function apply(type: SessionType): void {
  try { const n = nav(); if (n?.audioSession) n.audioSession.type = type; } catch { /* 지원 안 하는 값 */ }
}

/** 재생 쪽(반주·클릭)이 원하는 세션. 마이크 사용 중이면 'playback'으로 바꾸지 않는다. */
export function requestSessionType(type: SessionType): void {
  if (micUsers > 0 && type === 'playback') { apply('auto'); return; }
  apply(type);
}

/** 마이크 시작 직전(사용자 탭 안)에 부른다. */
export function micAcquire(): void {
  micUsers++;
  const n = nav();
  if (n?.audioSession && n.audioSession.type !== 'auto' && n.audioSession.type !== 'play-and-record') apply('auto');
}

/** 마이크를 닫을 때 부른다(실패 포함). */
export function micRelease(): void {
  micUsers = Math.max(0, micUsers - 1);
}

/** 시험용 */
export function _micUsers(): number { return micUsers; }
export function _resetAudioSession(): void { micUsers = 0; }

/** 세션 관련 오류인지(사용자 안내용) */
export function isSessionError(e: unknown): boolean {
  return /AudioSession/i.test(String((e as Error)?.message ?? e));
}
