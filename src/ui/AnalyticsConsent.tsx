/** D9 이용 통계 선택 화면(첫 실행 1회)·설정 줄. 문구: 15_안내문안.md v0.2 1-5절. 두 단추는 같은 크기, 미리 고른 쪽 없음 */
import type { AnalyticsChoice } from '../analytics/track.ts';
import { Dialog } from './Common.tsx';
import { Icon } from './Icons.tsx';

/** e2e에서 선택 화면 자체를 시험할 때만 켜는 표시(localStorage). 자동 시험(webdriver)에서는 기본으로 띄우지 않는다(기존 시험 흐름 유지) */
export const CONSENT_TEST_KEY = 'wu-consent-test';
export function consentAllowed(): boolean {
  if (typeof navigator === 'undefined' || navigator.webdriver !== true) return true;
  try { return localStorage.getItem(CONSENT_TEST_KEY) === '1'; } catch { return false; }
}

export const CONSENT_SEND = '보내기';
export const CONSENT_NO = '보내지 않기';
/** 보관 기간(대표 확인 전 자리표시: 남아 있으면 배포가 멈춘다) */
export const CONSENT_RETENTION = '앱 운영을 마칠 때까지';

export function AnalyticsConsent({ onChoose, onClose, onMore }: { onChoose: (c: 'on' | 'off') => void; onClose: () => void; onMore: () => void }) {
  return (
    <Dialog title="이용 통계를 보내 주시겠어요?" onClose={onClose} testid="consent-dialog">
      <div class="consent">
        {/* 처음 포커스가 '보내기'에 가지 않게 닫기 단추를 먼저 둔다(미리 고른 쪽 없음) */}
        <button type="button" class="btn ghost small consent-later" data-testid="consent-later" onClick={onClose}>나중에 고르기</button>
        <p>앱을 고치고, 얼마나 쓰이는지 알리려고<br />쓴 기능과 횟수를 숫자로 셉니다.</p>
        <ul>
          <li>보내는 것: 앱을 연 날, 쓴 기능, 앱에 든 곡 번호, 들어온 안내 링크</li>
          <li>접속할 때 인터넷 주소(IP)와 브라우저 종류가 함께 갑니다</li>
          <li>보내지 않는 것: 이름, 연락처, 녹음, 연습 점수, 직접 가져온 곡</li>
          <li>받는 곳: GoatCounter(통계 서비스), 서버는 핀란드·독일</li>
          <li>보관: {CONSENT_RETENTION}</li>
        </ul>
        <p>보내지 않아도 모든 기능을 똑같이 쓸 수 있습니다.<br />설정에서 언제든 바꿀 수 있습니다.<br />만 14세 미만이면 ‘{CONSENT_NO}’를 눌러 주세요.</p>
        <div class="btns2 consent-btns">
          <button type="button" class="btn l" data-testid="consent-on" aria-pressed="false" onClick={() => onChoose('on')}>{CONSENT_SEND}</button>
          <button type="button" class="btn l" data-testid="consent-off" aria-pressed="false" onClick={() => onChoose('off')}>{CONSENT_NO}</button>
        </div>
        <button type="button" class="btn ghost block" data-testid="consent-more" onClick={onMore}>자세히 보기</button>
      </div>
    </Dialog>
  );
}

export function AnalyticsRow({ choice, onChoose, onMore }: { choice: AnalyticsChoice; onChoose: (c: 'on' | 'off') => void; onMore: () => void }) {
  return (
    <section class="set-group" data-testid="analytics-group">
      <div class="set-row"><span class="lbl">이용 통계<small data-testid="analytics-state">지금: {choice === 'on' ? '보내는 중' : '보내지 않음'}</small></span></div>
      <div class="set-pad">
        {/* 12. 19. 전 화면 점검(C9): 둘 중 하나 고르기는 튜닝·손잡이와 같은 칸 모양 */}
        <div class="seg" role="radiogroup" aria-label="이용 통계">
          <button type="button" role="radio" aria-checked={choice === 'on'} data-testid="analytics-on" onClick={() => onChoose('on')}>{CONSENT_SEND}</button>
          <button type="button" role="radio" aria-checked={choice !== 'on'} data-testid="analytics-off" onClick={() => onChoose('off')}>{CONSENT_NO}</button>
        </div>
        <p class="set-help-note">쓴 기능과 횟수를 숫자로 셉니다. 보내지 않아도 모든 기능을 씁니다.</p>
        <button type="button" class="btn ghost block" data-testid="analytics-more" onClick={onMore}>개인정보·이용 안내<Icon id="i-chev" class="chev" /></button>
      </div>
    </section>
  );
}
