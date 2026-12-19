/** 12. 19. 홍보 전 R1: 앱 안 브라우저(카카오톡 등)로 열었을 때 맨 위 안내. 이번 방문 동안만 닫을 수 있다 */
import { useState } from 'preact/hooks';
import { currentPlatform, inAppBrowser, inAppText, openOutsideUrl } from './device.ts';

/** 앱이 처음 열린 주소(가져오기 링크는 해석 전에 해시가 지워지므로 미리 잡아 둔다, R12) */
const START_HREF = typeof location === 'undefined' ? '' : location.href;
/** 바깥 브라우저로 넘길 주소: 처음 주소에 #lesson=·#import= 링크가 있었으면 그 주소 */
export function outsideHref(start: string, now: string): string {
  return /#(lesson|import|importraw)=/.test(start) ? start : now;
}

export function InAppNotice() {
  const [closed, setClosed] = useState(false);
  const app = typeof navigator === 'undefined' ? null : inAppBrowser(navigator.userAgent);
  if (!app || closed) return null;
  const os = currentPlatform().os;
  const t = inAppText(app, os);
  const out = t.button ? openOutsideUrl(app, outsideHref(START_HREF, location.href), os) : null;
  return (
    <div class="inapp-wrap">
      <section class="inapp" role="note" data-testid="inapp-notice">
        <div class="inapp-txt"><b>{t.title}</b><span>{t.body}</span></div>
        <div class="inapp-acts">
          {out ? <a class="btn primary small" href={out} data-testid="inapp-open">{t.button}</a> : null}
          <button type="button" class="btn ghost small" data-testid="inapp-close" aria-label="안내 닫기" onClick={() => setClosed(true)}>닫기</button>
        </div>
      </section>
    </div>
  );
}
