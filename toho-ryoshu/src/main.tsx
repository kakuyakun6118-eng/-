import { uiBus } from './core/uiBus';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { store } from './core/store';
import './styles.css';

registerSW({ immediate: true });
// 自動テスト・不具合調査用（ゲーム状態の参照のみ）
(window as unknown as { __store: typeof store }).__store = store;
(window as unknown as { __uiBus: typeof uiBus }).__uiBus = uiBus;
// iOS Safari のピンチ拡大・ダブルタップ拡大でページ全体が動かないように
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
