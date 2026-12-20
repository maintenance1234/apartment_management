import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Inside a preview viewer or file preview, a plain <a href> tap is treated as "open this link" and lands on a
 * page that doesn't exist. Every in-site link therefore comes from lib/nav, which drops the href there.
 */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.tsx?$/.test(n) && !/\.test\./.test(n) ? [p] : [];
  });
}

describe('in-site links', () => {
  it('never import Link or NavLink straight from react-router-dom', () => {
    const bad = sources('src').filter((f) => !f.endsWith('lib/nav.tsx')).filter((f) => {
      const imports = readFileSync(f, 'utf8').match(/import\s*\{[^}]*\}\s*from\s*'react-router-dom'/g) ?? [];
      return imports.some((i) => /\b(Link|NavLink)\b/.test(i));
    });
    expect(bad).toEqual([]);
  });
});
