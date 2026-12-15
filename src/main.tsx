import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { registerServiceWorker } from './pwa/registerPwa.ts';
import './styles/theme.css';

if (typeof window !== 'undefined') {
  window.addEventListener('load', () => {
    void registerServiceWorker({
      onUpdateAvailable: (applyUpdate) => {
        window.dispatchEvent(new CustomEvent('pwa-update-available', { detail: { applyUpdate } }));
      },
      onReadyOffline: () => {
        window.dispatchEvent(new CustomEvent('pwa-ready-offline'));
      },
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
