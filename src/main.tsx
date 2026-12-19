import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { App } from './ui/App.tsx';
import { Intro } from './ui/intro/Intro.tsx';
import './ui/tokens.css';
// 7차 D2-0: app.css를 화면 묶음별로 나눔(순서 유지: 공통 → 튜너·보정 → 라이브러리·곡·연습 → 코드). 소유는 42_theme_guide.md
import './ui/styles/base.css';
import './ui/styles/tuner.css';
import './ui/styles/songs.css';
import './ui/styles/chords.css';
// 12. 19. 전 화면 시각 전수 점검 반영(맨 뒤에 읽어 덮어씀)
import './ui/styles/polish.css';

// 대표 요청(12. 18.): 앱 위에 첫 화면 인트로를 잠깐 덮는다(앱은 그 아래에서 미리 준비)
render(<><App /><Intro /></>, document.getElementById('app')!);
if ('serviceWorker' in navigator) registerSW({ immediate: true });
