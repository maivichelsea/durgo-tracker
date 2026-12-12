import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import './styles/tokens.css';
import './styles/base.css';
import './components/components.css';
import './styles/app.css';
import './features/cards/cards.css';
import './features/account/account.css';
import './app/shell.css';
import './features/pages.css';
import App from './app/App';
import { startSync } from './sync/engine';
import { applyTheme, watchSystemTheme } from './lib/theme';

applyTheme();
watchSystemTheme();
startSync();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Instalable y usable sin conexión. En desarrollo no, para no servir archivos viejos;
// en la app Android tampoco: ahí los archivos ya vienen dentro del APK.
if ('serviceWorker' in navigator && import.meta.env.PROD && !Capacitor.isNativePlatform()) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
  });
}
