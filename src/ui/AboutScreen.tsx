/** 설정 > 이 앱에 대해. 만든 사람(실명 없음)·만든 이유·무료 원칙·소스 주소·문의 */
import { Icon } from './Icons.tsx';
import './songbook.css';
import { CONTACT_EMAIL } from '../config/operator.ts';
import { FEEDBACK_URL } from './onboarding/onboarding-state.ts';
import { APP_VERSION } from './RecordScreen.tsx';

export const SOURCE_URL = 'https://github.com/cjh870619-star/WassupUkulele';

export function AboutScreen({ onClose }: { onClose: () => void }) {
  return (
    <div class="screen" data-testid="about-screen">
      <header class="appbar">
        <button type="button" class="btn ghost" onClick={onClose}><Icon id="i-back" />설정</button>
        <h1 class="small">이 앱에 대해</h1>
        <span class="appbar-gap" />
      </header>
      <div class="body privacy" data-testid="about-text">
        <h2 class="pv-title">와썹 우쿨렐레</h2>
        <p class="pv-p">우쿨렐레 줄을 맞추고, 코드를 익히고, 곡을 박자에 맞춰 연습하는 앱입니다.</p>
        <h3 class="pv-h">누가 만들었나요</h3>
        <p class="pv-p">우쿨렐레를 좋아하는 개인 개발자 한 사람이 만들고 있습니다. 회사나 단체가 운영하는 앱이 아닙니다.</p>
        <h3 class="pv-h">왜 만들었나요</h3>
        <p class="pv-p">동호회나 수업에서 배운 곡을 집에서 혼자 연습할 때, 박자가 맞는지 코드를 제대로 잡았는지 알려 줄 도구가 있으면 좋겠다고 생각했습니다. 선생님이 곡을 링크로 보내고 수강생이 그대로 받아 연습할 수 있게 하는 것도 목표입니다.</p>
        <h3 class="pv-h">기본곡</h3>
        <p class="pv-p" data-testid="about-songs">저작권이 끝난 옛 노래와, AI 도구와 함께 이 앱을 위해 새로 만든 창작곡을 담았습니다. 곡마다 출처와 저작권 확인 근거를 곡 화면의 '곡 출처·저작권'에서 볼 수 있습니다.</p>
        <h3 class="pv-h">약속</h3>
        <ul class="pv-ul" data-testid="about-promise">
          <li>무료입니다. 광고를 넣지 않습니다.</li>
          <li>가입이나 로그인이 없습니다. 곡과 연습 기록은 이 휴대폰에만 저장됩니다.</li>
          <li>마이크 소리는 연습 판정에만 휴대폰 안에서 쓰고, 밖으로 보내지 않습니다.</li>
        </ul>
        <h3 class="pv-h">소스 코드</h3>
        <p class="pv-p">앱의 소스 코드를 누구나 볼 수 있게 공개했습니다(MIT 라이선스).<br />
          <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer" data-testid="about-source">{SOURCE_URL}</a></p>
        <h3 class="pv-h">문의</h3>
        <p class="pv-p">불편한 점이나 바라는 기능은 메일로 알려 주세요.<br />
          <a href={FEEDBACK_URL} data-testid="about-mail">{CONTACT_EMAIL}</a></p>
        <p class="foot-note num">버전 {APP_VERSION}</p>
      </div>
    </div>
  );
}
