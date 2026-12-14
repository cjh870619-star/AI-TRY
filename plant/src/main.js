import './fonts.css';
import './styles.css';
import './app.css';
import { start } from './app.js';

const preview = !!window.__PN_PREVIEW__;
start({ preview }).catch((e) => {
  console.error(e);
  document.getElementById('app').textContent = '앱을 여는 중 문제가 생겼어요. 새로 고침해 주세요.';
});

// 서비스워커(오프라인). 단일 미리보기 파일에서는 등록하지 않음.
if (!preview && import.meta.env.PROD && 'serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('./sw.js', { scope: './' }).catch((e) => console.warn('sw', e)));
}
