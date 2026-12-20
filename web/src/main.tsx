import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { isDemo } from './lib/mode';
import { routeFormsInSandbox } from './lib/sandboxForms';
import { embedded } from './lib/nav';
import { loadFirebaseSettings } from './lib/firebase';
import { FirebaseErrorBoundary } from './portal/FirebaseErrorBoundary';
// Fonts are bundled with the site: no third-party font requests, and they work offline and in previews.
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/instrument-serif/latin-400.css';
import '@fontsource/instrument-serif/latin-400-italic.css';
import '@fontsource/tiro-devanagari-hindi/devanagari-400.css';
import '@fontsource/kalam/latin-700.css';
import '@fontsource/kalam/devanagari-700.css';
import './styles.css';
import './portal.css';

if (isDemo) routeFormsInSandbox();

// Someone typed a plain address such as /resident/login instead of /#/resident/login: take them to that page.
(() => {
  const base = import.meta.env.BASE_URL;
  if (embedded || window.location.hash || !base.startsWith('/')) return;
  const path = window.location.pathname;
  if (!path.startsWith(base)) return;
  const rest = '/' + path.slice(base.length).replace(/^\/+/, '');
  if (rest !== '/' && !/\.[a-z0-9]+$/i.test(rest)) window.history.replaceState(null, '', base + '#' + rest + window.location.search);
})();

if (isDemo) void loadFirebaseSettings();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <FirebaseErrorBoundary>
      <App />
    </FirebaseErrorBoundary>
  </StrictMode>
);
