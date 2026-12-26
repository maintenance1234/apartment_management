import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Removes leading/trailing whitespace, newlines, and accidental surrounding quotes from hosting dashboards
const cleanEnv = (value: unknown): string => {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/^["']|["']$/g, '').trim();
};

const rawUrl = cleanEnv(import.meta.env.VITE_SUPABASE_URL);
const rawKey = cleanEnv(import.meta.env.VITE_SUPABASE_ANON_KEY);

// Strip trailing slashes (e.g., "https://xyz.supabase.co/" -> "https://xyz.supabase.co")
const supabaseUrl = rawUrl.replace(/\/+$/, '');
const supabaseAnonKey = rawKey;

const isPlaceholder = (v: string): boolean =>
  !v ||
  /^(your-project-ref|your-anon-key|unset|placeholder|undefined|null)$/i.test(v) ||
  /your-project-ref/i.test(v);

const isValidUrl = (v: string): boolean => {
  try {
    const parsed = new URL(v);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};

// Prevent accidentally exposing a secret / service_role key in the frontend
const isSecretKey = (key: string): boolean => {
  if (key.startsWith('sb_secret_')) return true;
  if (key.startsWith('eyJ')) {
    try {
      const payload = JSON.parse(atob(key.split('.')[1]));
      return payload?.role === 'service_role';
    } catch {
      return false;
    }
  }
  return false;
};

const hasValidUrl = !isPlaceholder(supabaseUrl) && isValidUrl(supabaseUrl);
const hasValidKey = !isPlaceholder(supabaseAnonKey) && !isSecretKey(supabaseAnonKey);

export const isConfigured = hasValidUrl && hasValidKey;

if (!isConfigured && typeof window !== 'undefined') {
  console.warn('[Supabase] Application is not configured:', {
    hasUrl: Boolean(supabaseUrl),
    hasValidUrl,
    hasKey: Boolean(supabaseAnonKey),
    hasValidKey,
    fix: 'Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your hosting environment variables and trigger a new build/redeploy.',
  });
}

export const supabase: SupabaseClient | null = isConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
