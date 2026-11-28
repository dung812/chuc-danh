// Serves dist/ the way Cloudflare Pages does: the rules of public/_headers (cache, security headers, CSP) are applied.
// Used for the end-to-end tests and for trying the production build locally:  npm run build && npm run serve:dist
// (`vite preview` ignores _headers, so it can hide a Content-Security-Policy problem.)
// Usage: node scripts/serve-dist.mjs [dir=dist] [port=4180]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.resolve(process.argv[2] ?? 'dist');
const port = Number(process.argv[3] ?? 4180);

// _headers: a path line, then indented "Name: value" lines
const rules = [];
let cur = null;
for (const raw of fs.readFileSync(path.join(root, '_headers'), 'utf8').split(/\r?\n/)) {
  if (!raw.trim() || raw.trim().startsWith('#')) continue;
  if (!/^\s/.test(raw)) {
    cur = { pat: raw.trim(), h: {} };
    rules.push(cur);
  } else {
    const i = raw.indexOf(':');
    cur.h[raw.slice(0, i).trim()] = raw.slice(i + 1).trim();
  }
}
const match = (pat, url) => pat === url || (pat.endsWith('*') && url.startsWith(pat.slice(0, -1)));

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

http
  .createServer((req, res) => {
    const pathname = decodeURIComponent(req.url.split('?')[0]);
    const url = pathname === '/' ? '/index.html' : pathname;
    const file = path.join(root, url);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      return res.end('Not found');
    }
    const headers = { 'Content-Type': mime[path.extname(file)] ?? 'application/octet-stream' };
    for (const r of rules) if (match(r.pat, pathname) || match(r.pat, url)) Object.assign(headers, r.h);
    // Cloudflare Pages compresses text files (brotli / gzip) by itself; do the same so timings here are realistic
    const ext = path.extname(file);
    if (/gzip/.test(req.headers['accept-encoding'] ?? '') && ['.html', '.js', '.css', '.json', '.svg', '.webmanifest'].includes(ext)) {
      res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' });
      fs.createReadStream(file).pipe(zlib.createGzip()).pipe(res);
      return;
    }
    res.writeHead(200, headers);
    fs.createReadStream(file).pipe(res);
  })
  .listen(port, () => console.log(`serving ${root} on http://localhost:${port}`));
