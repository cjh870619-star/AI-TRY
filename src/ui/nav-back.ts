/**
 * 12. 19. 대표 지적("돌아갈 땐 반드시 맨 위로 올려서 돌아가기 단추를 눌러야 한다") 반영: 어디서든 돌아가기.
 *  - 휴대폰 뒤로 동작(안드로이드 뒤로 키·뒤로 제스처, 사파리 가장자리 밀기) → 브라우저 기록 한 칸을 써서 받는다.
 *  - 홈 화면 앱(아이폰)처럼 브라우저 밀기가 없는 곳: 화면 왼쪽 가장자리에서 오른쪽으로 밀면 돌아가기.
 * 실제 화면 이동은 그 화면의 '돌아가기' 단추를 누르는 것과 같게 한다(화면마다 돌아갈 곳·확인 절차가 다르므로).
 */
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';

const MARK = 'ukeSub';
const EDGE_PX = 24;
const SWIPE_MIN_PX = 80;

/** 지금 화면의 돌아가기 단추(머리말의 ‹ 단추). 없으면 null */
export function findBackButton(doc: Document = document): HTMLButtonElement | null {
  const byId = doc.querySelector<HTMLButtonElement>('.screen [data-testid="back"]');
  if (byId) return byId;
  for (const b of doc.querySelectorAll<HTMLButtonElement>('.screen .appbar button')) {
    if (b.querySelector('use[href="#i-back"]')) return b;
  }
  return null;
}

/** 열린 대화 상자가 있으면 그 닫기 단추 */
function findDialogClose(doc: Document): HTMLElement | null {
  const dlg = doc.querySelector('[role="dialog"]');
  if (!dlg) return null;
  return dlg.querySelector<HTMLElement>('[data-testid$="close"], .dlg-close, button[aria-label="닫기"]');
}

/**
 * isSub: 탭 화면이 아닌 하위 화면인가. screenKey가 바뀔 때마다 하위 화면이면 기록 한 칸을 확보한다(최대 한 칸만).
 */
export function useBackNavigation(isSub: boolean, screenKey: unknown): void {
  const last = useRef<{ at: number; btn: HTMLElement | null }>({ at: 0, btn: null });
  const sub = useRef(isSub);
  sub.current = isSub;

  // 하위 화면에 들어오면 기록 한 칸(이미 있으면 그대로 — 쌓이지 않게). 화면이 그려지는 즉시
  useLayoutEffect(() => {
    if (!isSub) return;
    try {
      const st = (history.state ?? {}) as Record<string, unknown>;
      if (st[MARK] !== 1) history.pushState({ ...st, [MARK]: 1 }, '');
    } catch { /* 기록을 못 쓰는 환경 */ }
  }, [isSub, screenKey]);

  useEffect(() => {
    // 브라우저가 기록을 오갈 때 스크롤을 제멋대로 되돌리지 않게(앱이 화면마다 직접 정함)
    try { history.scrollRestoration = 'manual'; } catch { /* 무시 */ }
    const goBack = (): boolean => {
      const now = Date.now();
      const btn = findDialogClose(document) ?? findBackButton(document);
      if (!btn) return false;
      // 밀기와 브라우저 뒤로가 한 번에 함께 온 경우(같은 단추) 한 번만 누른다
      if (now - last.current.at < 600 && last.current.btn === btn) return true;
      last.current = { at: now, btn };
      btn.click();
      return true;
    };
    const onPop = () => {
      if (!sub.current) return; // 탭 화면에서는 남은 한 칸만 지나감
      if (!goBack()) {
        // 돌아가기 단추가 없는 화면(연습 진행 중 등): 그대로 머문다
        try { history.pushState({ ...((history.state ?? {}) as object), [MARK]: 1 }, ''); } catch { /* 무시 */ }
      }
    };
    let sx = -1, sy = 0;
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      sx = sub.current && e.touches.length === 1 && t && t.clientX <= EDGE_PX && !(e.target as Element | null)?.closest?.('input, textarea, [role="slider"]') ? t.clientX : -1;
      sy = t?.clientY ?? 0;
    };
    const onEnd = (e: TouchEvent) => {
      if (sx < 0) return;
      const t = e.changedTouches[0];
      const dx = (t?.clientX ?? 0) - sx, dy = Math.abs((t?.clientY ?? 0) - sy);
      sx = -1;
      if (dx >= SWIPE_MIN_PX && dy < dx * 0.6) goBack();
    };
    window.addEventListener('popstate', onPop);
    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchend', onEnd, { passive: true });
    return () => {
      window.removeEventListener('popstate', onPop);
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchend', onEnd);
    };
  }, []);
}
