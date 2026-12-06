import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { requestSessionType, micAcquire, micRelease, _micUsers, _resetAudioSession, isSessionError } from '../../src/audio/audio-session.ts';
import { browserPlatform } from '../../src/accomp/platform.ts';

const session = { type: 'auto' };
beforeEach(() => {
  _resetAudioSession();
  session.type = 'auto';
  vi.stubGlobal('navigator', { audioSession: session });
});
afterEach(() => vi.unstubAllGlobals());

describe('iOS 오디오 세션과 마이크', () => {
  it('반주 재생 뒤(playback) 마이크를 켜면 auto로 되돌린다 — 아이폰 "not compatible with audio capture" 재현 경로', () => {
    browserPlatform().setAudioSessionType('playback');
    expect(session.type).toBe('playback');
    micAcquire();
    expect(session.type).toBe('auto');
  });

  it('마이크 사용 중에는 반주·카운트인이 playback으로 바꾸지 못한다', () => {
    micAcquire();
    browserPlatform().setAudioSessionType('playback');
    expect(session.type).toBe('auto');
    micRelease();
    browserPlatform().setAudioSessionType('playback');
    expect(session.type).toBe('playback');
  });

  it('release는 0 아래로 내려가지 않고, 여러 사용자를 센다', () => {
    micRelease();
    expect(_micUsers()).toBe(0);
    micAcquire(); micAcquire(); micRelease();
    expect(_micUsers()).toBe(1);
  });

  it('audioSession이 없는 브라우저에서도 오류 없이 동작', () => {
    vi.stubGlobal('navigator', {});
    expect(() => { micAcquire(); requestSessionType('playback'); micRelease(); }).not.toThrow();
  });

  it('세션 오류 문구 판별', () => {
    expect(isSessionError(new Error('AudioSession category is not compatible with audio capture.'))).toBe(true);
    expect(isSessionError(new Error('Permission denied'))).toBe(false);
  });
});
