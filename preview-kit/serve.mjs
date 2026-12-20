// Serves the Niket preview at http://localhost:4173 using only Node's built-in modules.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exec } from 'node:child_process';

const root = join(fileURLToPath(new URL('.', import.meta.url)), 'site');
const port = Number(process.env.PORT) || 4173;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.png': 'image/png' };

createServer(async (req, res) => {
  let path = decodeURIComponent((req.url || '/').split('?')[0]);
  if (path.endsWith('/')) path += 'index.html';
  // Firebase settings live beside this script so they're easy to find and edit
  if (path === '/firebase-config.json') {
    let cfg;
    try { cfg = await readFile(join(root, '..', 'firebase-config.json')); }
    catch { res.writeHead(404).end('No Firebase settings: the preview uses code 123456'); return; }
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(cfg);
    return;
  }
  const file = normalize(join(root, path));
  if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
  let body;
  try { body = await readFile(file); } catch {
    // a page address typed without the #, such as /resident/login: send it to the same page inside the site
    if (!extname(path)) { res.writeHead(302, { Location: '/#' + path }).end(); return; }
    res.writeHead(404).end('Not found'); return;
  }
  res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }).end(body);
}).listen(port, '127.0.0.1', () => {
  const url = `http://localhost:${port}/`;
  const fb = existsSync(join(root, '..', 'firebase-config.json'));
  console.log(`\n  Niket preview is running at ${url}\n  Sign-in codes:  ${fb ? 'Firebase (firebase-config.json)' : 'built-in, code 123456 (no firebase-config.json found)'}\n  Resident app:   ${url}#/resident/login\n  Management:     ${url}#/management/login\n\n  Keep this window open. Press Ctrl+C to stop.\n`);
  const open = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
  exec(open);
});
