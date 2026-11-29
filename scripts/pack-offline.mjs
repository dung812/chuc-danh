// Builds the offline pack: one zip with the built app, a tiny local web server for Windows (PowerShell, nothing to
// install) and instructions in Vietnamese. For computers with no Internet: copy the zip over with a USB stick.
//   npm run pack:offline        (runs the build first)  ->  release/bien-chuc-danh-offline-<date>.zip
// Why a server at all: browsers refuse to run the app's modules from file://, and the service worker (offline mode,
// installing as an app) and "use fonts installed on this computer" need http://localhost or https://.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const offline = path.join(root, 'scripts', 'offline');
const FOLDER = 'bien-chuc-danh-offline';

if (!fs.existsSync(path.join(dist, 'index.html'))) {
  console.error('dist/index.html not found: run "npm run build" first (or use "npm run pack:offline").');
  process.exit(1);
}

const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const rel = (base, file) => path.relative(base, file).split(path.sep).join('/');

/** Text files for Windows tools: CRLF line ends and a UTF-8 byte order mark (PowerShell 5 and Notepad need it for accents). */
const winText = (text, bom) => Buffer.from((bom ? '﻿' : '') + text.replace(/\r?\n/g, '\r\n'), 'utf8');
const BINARY = /\.(woff2?|png|ico|zip)$/i;

const entries = {};
const add = (name, data) => {
  entries[`${FOLDER}/${name}`] = [new Uint8Array(data), { level: BINARY.test(name) ? 0 : 6 }];
};

// the app (never the Cloudflare _headers file's effect: the local server ignores it, but it is harmless to ship)
for (const f of walk(dist)) add(`app/${rel(dist, f)}`, fs.readFileSync(f));

// server, launcher, instructions
add('server.ps1', winText(fs.readFileSync(path.join(offline, 'server.ps1'), 'utf8'), true));
add('CHAY-APP.bat', winText(fs.readFileSync(path.join(offline, 'CHAY-APP.bat'), 'utf8'), false)); // ASCII only: cmd.exe and UTF-8 do not mix
add('HUONG-DAN-CAI-DAT.txt', winText(fs.readFileSync(path.join(offline, 'HUONG-DAN-CAI-DAT.txt'), 'utf8'), true));

// the user guide, with its pictures, and the file the owner makes from it when there is one
const docs = path.join(root, 'docs');
if (fs.existsSync(path.join(docs, 'HUONG-DAN.md'))) {
  add('HUONG-DAN/HUONG-DAN.md', fs.readFileSync(path.join(docs, 'HUONG-DAN.md')));
  const pics = path.join(docs, 'huong-dan');
  if (fs.existsSync(pics)) for (const f of walk(pics)) add(`HUONG-DAN/huong-dan/${rel(pics, f)}`, fs.readFileSync(f));
  for (const ext of ['pdf', 'docx']) {
    const f = path.join(docs, `HUONG-DAN.${ext}`);
    if (fs.existsSync(f)) add(`HUONG-DAN/HUONG-DAN.${ext}`, fs.readFileSync(f));
  }
}

const today = new Date().toISOString().slice(0, 10);
let commit = 'unknown';
try {
  commit = execSync('git rev-parse --short HEAD', { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
} catch {
  /* not a git checkout */
}
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
add('PHIEN-BAN.txt', winText(`In bảng chức danh\nBản đóng gói: ${today}\nMã phiên bản: ${pkg.version} (${commit})\n`, true));

const out = path.join(root, 'release');
fs.mkdirSync(out, { recursive: true });
const file = path.join(out, `${FOLDER}-${today}.zip`);
fs.writeFileSync(file, zipSync(entries));
const mb = (fs.statSync(file).size / 1024 / 1024).toFixed(1);
console.log(`${path.relative(root, file)}  ${mb} MB  (${Object.keys(entries).length} files)`);
