import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// The anon key is designed to be public: every table is protected by row-level security.
// Never put the service_role key in this app or in any VITE_ variable.
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

const isPlaceholderUrl = (v: string | undefined) => !v || /your-project-ref/i.test(v) || /^unset$/i.test(v.trim());
const isPlaceholderKey = (v: string | undefined) => !v || /^(your-anon-key|unset|placeholder)$/i.test(v.trim());

export const isConfigured = !(
  isPlaceholderUrl(url) ||
  isPlaceholderKey(key) ||
  !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url!.trim())
);

export const supabase: SupabaseClient | null = isConfigured
  ? createClient(url!, key!, { auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  : null;
