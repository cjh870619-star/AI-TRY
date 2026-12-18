/** 첫 화면 안내 배너: 아이폰 전용 고지 + 내장곡으로 바로 해 보기. 기존 Banner 모양을 그대로 쓴다 */
import { Banner } from './Common.tsx';
import { noticeText, type DeviceHint } from './first-run-notice.ts';
import { currentPlatform } from './device.ts';

export function FirstRunNotice({ hint, onTry, onDismiss }: { hint: DeviceHint; onTry(): void; onDismiss(): void }) {
  const t = noticeText(hint, currentPlatform().browser);
  return (
    <Banner kind="info" icon="i-help" title={t.title} testid="first-run-notice">
      <p class="first-run-body">{t.body}</p>
      <div class="ob-acts">
        <button type="button" class="btn primary" data-testid="first-run-try" onClick={onTry}>{t.tryLabel}</button>
        <button type="button" class="btn" data-testid="first-run-dismiss" onClick={onDismiss}>닫기</button>
      </div>
    </Banner>
  );
}
