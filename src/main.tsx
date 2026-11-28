import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './fonts.css';
import './index.css';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { setupPwa } from './pwa';
import { useStore } from './store';

// The user's own fonts live in IndexedDB. Load them before the first paint so the saved font shows at once
// (no jump from the default font). A slow or broken database must never block the app: give up after 3 s.
const fontsReady = Promise.race([useStore.getState().initFonts().catch(() => undefined), new Promise((resolve) => setTimeout(resolve, 3000))]);

setupPwa();

fontsReady.then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  );
});
