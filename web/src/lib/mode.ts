import { isConfigured } from './supabase';

/**
 * Demo mode runs the whole site against an in-browser sample apartment. It is used on a developer's
 * machine without Supabase and in the hosted preview build (VITE_DEMO=1). The public site never uses it.
 */
// The build-time switches come first so a build for the live site (no VITE_DEMO, not a dev server) is known to be
// false at build time, and the bundler then leaves the sample apartment out of the files it ships.
export const isDemo = (import.meta.env.DEV || import.meta.env.VITE_DEMO === '1') && !isConfigured;
