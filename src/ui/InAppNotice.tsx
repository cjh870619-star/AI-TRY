/** 12. 19. 홍보 전 R1: 앱 안 브라우저(카카오톡 등)로 열었을 때 맨 위 안내. 이번 방문 동안만 닫을 수 있다 */
import { useState } from 'preact/hooks';
import { currentPlatform, inAppBrowser, inAppText, openOutsideUrl } from './device.ts';

export function InAppNotice() {
  const [closed, setClosed] = useState(false);
  const app = typeof navigator === 'undefined' ? null : inAppBrowser(navigator.userAgent);
  if (!app || closed) return null;
  const os = currentPlatform().os;
  const t = inAppText(app, os);
  const out = t.button ? openOutsideUrl(app, location.href, os) : null;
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
