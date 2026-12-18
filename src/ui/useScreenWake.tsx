/** 화면 꺼짐 방지 훅과 미지원 안내 배너 */
import { currentPlatform, screenLockPath } from './device.ts';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ScreenWake, type WakeState } from '../practice/wake-lock.ts';
import { Banner } from './Common.tsx';

export function useScreenWake(active: boolean): WakeState {
  const [st, setSt] = useState<WakeState>('off');
  const w = useRef<ScreenWake | null>(null);
  useEffect(() => {
    if (!active) return;
    const lock = new ScreenWake(undefined, undefined, setSt);
    w.current = lock;
    void lock.acquire();
    return () => { void lock.release(); w.current = null; };
  }, [active]);
  return active ? st : 'off';
}

export function WakeNotice({ state }: { state: WakeState }) {
  if (state !== 'unsupported' && state !== 'denied') return null;
  return (
    <Banner kind="unsure" title="화면이 저절로 꺼질 수 있습니다" testid="wake-notice">
      이 기기에서는 화면 꺼짐 방지를 켜지 못했습니다. 연습하는 동안 {screenLockPath(currentPlatform())}을 길게 바꾸세요. 화면이 꺼지면 연습은 멈추고 그때까지 결과를 저장합니다.
    </Banner>
  );
}
