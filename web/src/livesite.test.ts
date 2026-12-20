import { describe, expect, it } from 'vitest';
import { build } from 'vite';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * The public site must never carry the preview's sample apartment. This builds the site the way the live
 * deployment does (a Supabase project set, no preview switch) and checks the files that would be published.
 */
describe('the live site build', () => {
  it('leaves the sample apartment out of the files it ships', async () => {
    const out = mkdtempSync(join(tmpdir(), 'niket-live-'));
    const saved = { ...process.env };
    process.env.VITE_SUPABASE_URL = 'https://example.supabase.co';
    process.env.VITE_SUPABASE_ANON_KEY = 'test-key';
    delete process.env.VITE_DEMO;
    process.env.NODE_ENV = 'production'; // vitest sets 'test', which Vite would treat as a dev build
    try {
      await build({ mode: 'production', logLevel: 'silent', build: { outDir: out, emptyOutDir: true } });
      const code = readdirSync(join(out, 'assets')).filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(out, 'assets', f), 'utf8')).join('\n');
      expect(code.length).toBeGreaterThan(100_000); // the app really was built
      for (const sample of ['Sunrise Residency', 'Priya Sharma', 'Arjun Rao', '+919876543210', '+919123456789', 'niket-demo-data', 'Try Niket']) {
        expect(code, `"${sample}" is in the live bundle`).not.toContain(sample);
      }
    } finally {
      process.env = saved;
      rmSync(out, { recursive: true, force: true });
    }
  }, 60_000);
});
