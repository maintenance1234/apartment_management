import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const configDir = dirname(fileURLToPath(import.meta.url));

function hasValidFirebaseConfig(): boolean {
  try {
    const file = resolve(configDir, '../firebase-applet-config.json');
    if (!existsSync(file)) return false;
    const c = JSON.parse(readFileSync(file, 'utf8')) as {
      apiKey?: string;
      projectId?: string;
      firestoreDatabaseId?: string;
    };
    return !!(
      typeof c.apiKey === 'string' &&
      /^AIza[0-9A-Za-z_-]{30,}$/.test(c.apiKey) &&
      typeof c.projectId === 'string' &&
      c.projectId.length > 0 &&
      typeof c.firestoreDatabaseId === 'string' &&
      c.firestoreDatabaseId.length > 0
    );
  } catch {
    return false;
  }
}

function isRealSupabaseConfigured(rawUrl: string, rawKey: string): boolean {
  const url = (rawUrl || '').trim();
  const key = (rawKey || '').trim();
  if (!url || /your-project-ref/i.test(url) || /^unset$/i.test(url)) return false;
  if (!key || /^(your-anon-key|unset|placeholder)$/i.test(key)) return false;
  return /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url);
}

function safeHost(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || /^unset$/i.test(trimmed) || /your-project-ref/i.test(trimmed)) return '';
  try {
    return new URL(trimmed).host;
  } catch {
    return '';
  }
}

// GitHub Pages cannot send security headers, so the production build carries a strict
// Content-Security-Policy as a meta tag. Scripts only from this site and Google Auth; data to Supabase/Firebase.
function csp(supabaseUrl: string): Plugin {
  const host = safeHost(supabaseUrl);
  const connect = [
    "'self'",
    ...(host ? [`https://${host}`, `wss://${host}`] : []),
    'https://identitytoolkit.googleapis.com',
    'https://securetoken.googleapis.com',
    'https://firestore.googleapis.com',
    'https://*.googleapis.com',
    'https://*.firebaseio.com',
    'wss://*.firebaseio.com',
  ].join(' ');
  const policy = [
    "default-src 'self'",
    "script-src 'self' https://apis.google.com https://www.gstatic.com",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    `img-src 'self' data: blob: https://lh3.googleusercontent.com${host ? ' https://' + host : ''}`,
    `connect-src ${connect}`,
    "frame-src 'self' https://accounts.google.com https://*.firebaseapp.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
  return {
    name: 'niket-csp',
    apply: 'build',
    // the hosted preview runs inside another site's frame, which sets its own policy
    transformIndexHtml: (html) => html.replace('<!--CSP-->', `<meta http-equiv="Content-Security-Policy" content="${policy}" />`),
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'VITE_');
  const supabaseUrl = env.VITE_SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
  const supabaseKey = env.VITE_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';
  const supabaseReady = isRealSupabaseConfigured(supabaseUrl, supabaseKey);
  const demoEnabled = !supabaseReady && (mode !== 'production' || env.VITE_DEMO === '1' || process.env.VITE_DEMO === '1' || hasValidFirebaseConfig());
  const previewPort = Number(process.env.PORT) || 3000;
  return {
    base: env.VITE_BASE_PATH || '/',
    define: {
      __NIKET_DEMO__: JSON.stringify(demoEnabled),
    },
    plugins: [react(), ...(env.VITE_DEMO === '1' ? [] : [csp(supabaseUrl)])],
    server: { host: '0.0.0.0', port: 3000, allowedHosts: true, fs: { allow: ['..'] } },
    preview: { host: '0.0.0.0', port: previewPort, allowedHosts: true },
    build: { outDir: '../dist', emptyOutDir: true, sourcemap: false, target: 'es2022' },
    test: { environment: 'node' },
  };
});
