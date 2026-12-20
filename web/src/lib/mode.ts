import { isConfigured } from './supabase';

/**
 * Demo mode runs the whole site against an in-browser sample apartment. It is used on a developer's
 * machine without Supabase and in the hosted preview build (VITE_DEMO=1). The public site never uses it.
 */
export const isDemo = !isConfigured && (import.meta.env.DEV || import.meta.env.VITE_DEMO === '1');
