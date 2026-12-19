/** 12. 19. 홍보 전 R1: 앱 안 브라우저(카카오톡 등)로 열었을 때 맨 위 안내. 이번 방문 동안만 닫을 수 있다 */
import { useState } from 'preact/hooks';
import { Banner } from './Common.tsx';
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
      <Banner kind="unsure" icon="i-help" title={t.title} testid="inapp-notice">
        <p class="first-run-body">{t.body}</p>
        <div class="ob-acts">
          {out ? <a class="btn primary" href={out} data-testid="inapp-open">{t.button}</a> : null}
          <button type="button" class="btn" data-testid="inapp-close" onClick={() => setClosed(true)}>그래도 여기서 보기</button>
        </div>
      </Banner>
    </div>
  );
}
