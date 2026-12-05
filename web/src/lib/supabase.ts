import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// The anon key is designed to be public: every table is protected by row-level security.
// Never put the service_role key in this app or in any VITE_ variable.
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isConfigured = !!(url && key && /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url));

export const supabase: SupabaseClient | null = isConfigured
  ? createClient(url!, key!, { auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  : null;
