import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { App } from './ui/App.tsx';
import './ui/tokens.css';
import './ui/app.css';

render(<App />, document.getElementById('app')!);
if ('serviceWorker' in navigator) registerSW({ immediate: true });
