/**
 * Compile-time flag computed in vite.config.ts:
 * - false whenever a real Supabase URL and anon key are configured (live Supabase bundle strips demo.ts completely)
 * - true in dev, when VITE_DEMO=1, or when Firebase is configured without Supabase (keeps the published site linked to Firebase)
 */
export const isDemo = __NIKET_DEMO__;
