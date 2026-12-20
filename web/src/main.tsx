import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { isDemo } from './lib/mode';
import { routeFormsInSandbox } from './lib/sandboxForms';
import { loadFirebaseSettings } from './lib/firebase';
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

// The preview checks for Firebase settings before it starts, so sign-in knows how codes are sent.
(isDemo ? loadFirebaseSettings() : Promise.resolve()).finally(() => {
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
});
