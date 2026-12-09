import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { App } from './ui/App.tsx';
import './ui/tokens.css';
// 7차 D2-0: app.css를 화면 묶음별로 나눔(순서 유지: 공통 → 튜너·보정 → 라이브러리·곡·연습 → 코드). 소유는 42_theme_guide.md
import './ui/styles/base.css';
import './ui/styles/tuner.css';
import './ui/styles/songs.css';
import './ui/styles/chords.css';

render(<App />, document.getElementById('app')!);
if ('serviceWorker' in navigator) registerSW({ immediate: true });
