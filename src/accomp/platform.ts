/**
 * P4-4 기기 기능: 화면 꺼짐 방지(Screen Wake Lock), 오디오 세션(무음 스위치 대응), 화면 숨김 알림.
 * 모두 '지원 시에만' 쓰고, 미지원이면 capabilities로 알려 화면이 안내 문구를 띄운다.
 * 테스트에서는 같은 모양의 가짜 객체를 넣는다.
 */
import { requestSessionType } from '../audio/audio-session.ts';
import { currentPlatform, screenLockPath, silentModeText, type Platform } from '../ui/device.ts';

export interface WakeLockSentinelLike { release(): Promise<void>; released?: boolean }
export interface PlatformLike {
  /** navigator.wakeLock 지원 여부 */
  hasWakeLock: boolean;
  /** navigator.audioSession 지원 여부 */
  hasAudioSession: boolean;
  requestWakeLock(): Promise<WakeLockSentinelLike | null>;
  setAudioSessionType(type: 'playback' | 'auto' | 'ambient' | 'play-and-record'): void;
  isHidden(): boolean;
  /** visibilitychange 구독. 해제 함수 반환 */
  onVisibility(cb: (hidden: boolean) => void): () => void;
}

type NavExt = Navigator & {
  wakeLock?: { request(type: 'screen'): Promise<WakeLockSentinelLike> };
  audioSession?: { type: string };
};

export function browserPlatform(): PlatformLike {
  const nav = (typeof navigator !== 'undefined' ? navigator : undefined) as NavExt | undefined;
  const doc = typeof document !== 'undefined' ? document : undefined;
  return {
    hasWakeLock: !!nav?.wakeLock,
    hasAudioSession: !!nav && 'audioSession' in nav && !!nav.audioSession,
    async requestWakeLock() {
      try { return nav?.wakeLock ? await nav.wakeLock.request('screen') : null; } catch { return null; }
    },
    setAudioSessionType(type) {
      // 마이크 사용 중에는 'playback'으로 바꾸지 않음(iOS에서 마이크가 끊기거나 다음 마이크 시작이 실패)
      requestSessionType(type);
    },
    isHidden: () => doc?.visibilityState === 'hidden',
    onVisibility(cb) {
      if (!doc) return () => {};
      const h = () => cb(doc.visibilityState === 'hidden');
      doc.addEventListener('visibilitychange', h);
      // iOS 홈 화면 앱은 pagehide/pageshow만 오는 경우가 있어 함께 듣는다
      const hide = () => cb(true);
      const show = () => cb(doc.visibilityState === 'hidden');
      window.addEventListener('pagehide', hide);
      window.addEventListener('pageshow', show);
      return () => {
        doc.removeEventListener('visibilitychange', h);
        window.removeEventListener('pagehide', hide);
        window.removeEventListener('pageshow', show);
      };
    },
  };
}

/** 미지원 기능 안내 문구(화면 표시용). 지원하면 빈 배열 */
export function capabilityNotices(p: Pick<PlatformLike, 'hasWakeLock' | 'hasAudioSession'>, device: Platform = currentPlatform()): string[] {
  const out: string[] = [];
  // 무료판 D2: 안내 경로를 기기(아이폰·갤럭시)에 맞춘다
  if (!p.hasWakeLock) out.push(`이 기기에서는 화면 꺼짐 방지를 쓸 수 없습니다. 반주 중에는 ${screenLockPath(device)}을 길게 바꾸거나 화면을 가끔 눌러 주세요.`);
  if (!p.hasAudioSession) out.push(silentModeText(device));
  return out;
}
