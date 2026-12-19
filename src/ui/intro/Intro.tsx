/** 첫 화면 인트로(대표 요청 12. 18.). 앱 위에 잠깐 덮였다가 사라진다. 누르면 바로 닫힌다. */
import { useEffect, useState } from 'preact/hooks';
import { INTRO_FADE_MS, INTRO_SEEN_KEY, INTRO_TEST_KEY, introDuration, shouldShowIntro } from './intro-policy.ts';
import './intro.css';

function read(store: Storage | undefined, k: string): string | null {
  try { return store?.getItem(k) ?? null; } catch { return null; }
}

export function introWanted(): boolean {
  // 곡 링크(#import=)로 열면 받기 확인 화면을 가리지 않게 건너뜀
  if (typeof location !== 'undefined' && location.hash.startsWith('#import')) return false;
  return shouldShowIntro({
    seen: read(globalThis.sessionStorage, INTRO_SEEN_KEY) === '1',
    webdriver: typeof navigator !== 'undefined' && navigator.webdriver === true,
    testOn: read(globalThis.localStorage, INTRO_TEST_KEY) === '1',
  });
}

const STRINGS = ['G', 'C', 'E', 'A'] as const;

export function Intro() {
  const [state, setState] = useState<'on' | 'leaving' | 'off'>(() => (introWanted() ? 'on' : 'off'));
  useEffect(() => {
    if (state !== 'on') return;
    try { sessionStorage.setItem(INTRO_SEEN_KEY, '1'); } catch { /* 저장 못 해도 이번만 보임 */ }
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t = setTimeout(() => setState('leaving'), introDuration(reduced));
    return () => clearTimeout(t);
  }, [state]);
  // 키보드로도 닫힘(아무 키)
  useEffect(() => {
    if (state !== 'on') return;
    const onKey = () => setState('leaving');
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [state]);
  useEffect(() => {
    if (state !== 'leaving') return;
    const t = setTimeout(() => setState('off'), INTRO_FADE_MS);
    return () => clearTimeout(t);
  }, [state]);
  if (state === 'off') return null;
  return (
    <div class={`intro${state === 'leaving' ? ' leaving' : ''}`} data-testid="intro" aria-hidden="true" onClick={() => setState('leaving')}>
      <div class="intro-stage">
        <img class="intro-icon" src="./icon-v2.svg" alt="" width="112" height="112" />
        <div class="intro-strings" aria-hidden="true">
          {STRINGS.map((n, i) => (
            <span key={n} class="intro-string" style={{ '--i': i } as Record<string, number>}><i /><b>{n}</b></span>
          ))}
        </div>
        <p class="intro-title">Wassup Ukulele</p>
        <p class="intro-ko">와썹 우쿨렐레</p>
        <p class="intro-tag">네 줄로 시작하는 오늘의 연습</p>
      </div>
      <span class="intro-skip">누르면 바로 시작</span>
    </div>
  );
}
