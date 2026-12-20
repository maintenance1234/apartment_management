import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages cannot send security headers, so the production build carries a strict
// Content-Security-Policy as a meta tag. Scripts only from this site; data only to Supabase.
function csp(supabaseUrl: string): Plugin {
  const host = supabaseUrl ? new URL(supabaseUrl).host : '';
  const connect = host ? `'self' https://${host} wss://${host}` : `'self'`;
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    `img-src 'self' data: blob:${host ? ' https://' + host : ''}`,
    `connect-src ${connect}`,
    "frame-src 'none'",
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
  return {
    base: env.VITE_BASE_PATH || '/',
    plugins: [react(), ...(env.VITE_DEMO === '1' ? [] : [csp(env.VITE_SUPABASE_URL || '')])],
    server: { host: '0.0.0.0', port: 3000, allowedHosts: true, fs: { allow: ['..'] } },
    preview: { host: '0.0.0.0', port: 3000, allowedHosts: true },
    build: { sourcemap: false, target: 'es2022' },
    test: { environment: 'node' },
  };
});
