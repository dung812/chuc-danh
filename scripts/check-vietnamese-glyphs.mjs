// Checks which bundled fonts really contain every precomposed Vietnamese letter.
// Usage: npm run check:fonts
// Output: a table + src/lib/fontCoverage.generated.json (consumed by the app for the glyph warning).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as fontkit from 'fontkit';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FS = path.join(root, 'node_modules/@fontsource');

// id must match src/lib/fonts.ts
const FONTS = [
  { id: 'sans', pkg: 'anton', wt: 400 },
  { id: 'arial', pkg: 'arimo', wt: 700 },
  { id: 'helv', pkg: 'inter', wt: 700 },
  { id: 'calibri', pkg: 'carlito', wt: 700 },
  { id: 'myriad', pkg: 'source-sans-3', wt: 700 },
  { id: 'franklin', pkg: 'libre-franklin', wt: 700 },
  { id: 'futura', pkg: 'league-spartan', wt: 700 },
  { id: 'optima', pkg: 'philosopher', wt: 700 },
  { id: 'times', pkg: 'tinos', wt: 700 },
  { id: 'garamond', pkg: 'eb-garamond', wt: 700 },
  { id: 'bodoni', pkg: 'playfair-display', wt: 700 },
  { id: 'clarendon', pkg: 'roboto-slab', wt: 700 },
  { id: 'trajan', pkg: 'cormorant-sc', wt: 700 },
  { id: 'corsiva', pkg: 'dancing-script', wt: 700 },
];

// Build the full set of precomposed Vietnamese letters (upper + lower).
const bases = { a: 'aăâ', e: 'eê', i: 'i', o: 'oôơ', u: 'uư', y: 'y' };
const tones = ['̀', '́', '̃', '̉', '̣'];
const letters = new Set();
for (const group of Object.values(bases)) {
  for (const ch of group) {
    for (const up of [ch, ch.toUpperCase()]) {
      letters.add(up.normalize('NFC'));
      for (const t of tones) letters.add((up + t).normalize('NFC'));
    }
  }
}
// d and đ carry no tone marks in Vietnamese
for (const ch of 'dđ') { letters.add(ch); letters.add(ch.toUpperCase()); }
const required = [...letters].filter((s) => [...s].length === 1).map((s) => s.codePointAt(0));

const probe = process.argv.find((a) => a.startsWith('--probe='));
if (probe) {
  for (const spec of probe.slice(8).split(',')) {
    const [pkg, wt] = spec.split(':');
    const dir = path.join(FS, pkg, 'files');
    const files = fs.readdirSync(dir).filter((n) => n.endsWith(`-${wt}-normal.woff2`));
    const have = new Set();
    for (const n of files) for (const cp of fontkit.create(fs.readFileSync(path.join(dir, n))).characterSet) have.add(cp);
    const missing = required.filter((cp) => !have.has(cp));
    console.log(pkg.padEnd(20), wt, 'missing:', missing.length, String.fromCodePoint(...missing.slice(0, 12)));
  }
  process.exit(0);
}

/** [32,33,34,40] -> "20-22,28" */
function toRanges(cps) {
  const sorted = [...new Set(cps)].sort((a, b) => a - b);
  const parts = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    parts.push(i === j ? sorted[i].toString(16) : `${sorted[i].toString(16)}-${sorted[j].toString(16)}`);
    i = j + 1;
  }
  return parts.join(',');
}

const out = {};
let anyMissing = false;
for (const f of FONTS) {
  const dir = path.join(FS, f.pkg, 'files');
  // Only the subsets imported by src/fonts.css count: the browser never loads the others.
  const subsetRe = new RegExp(`^${f.pkg}-(latin|latin-ext|vietnamese)-${f.wt}-normal\.woff2$`);
  const files = fs.readdirSync(dir).filter((n) => subsetRe.test(n));
  const have = new Set();
  for (const n of files) {
    const font = fontkit.create(fs.readFileSync(path.join(dir, n)));
    for (const cp of font.characterSet) have.add(cp);
  }
  const missing = required.filter((cp) => !have.has(cp));
  const missingUpper = missing.filter((cp) => String.fromCodePoint(cp) !== String.fromCodePoint(cp).toLowerCase());
  out[f.id] = {
    pkg: f.pkg,
    subsets: files.map((n) => n.replace(`${f.pkg}-`, '').replace(`-${f.wt}-normal.woff2`, '')),
    missingCount: missing.length,
    missingUpperCount: missingUpper.length,
    missing: missing.map((cp) => String.fromCodePoint(cp)).join(''),
    // every code point the font can draw, as hex ranges ("20-7e,a0-17f"), used by the glyph warning
    ranges: toRanges([...have]),
  };
  if (missing.length) anyMissing = true;
}

console.log('font        subsets                         thiếu(tổng)  thiếu(chữ HOA)');
for (const [id, r] of Object.entries(out)) {
  console.log(id.padEnd(11), r.subsets.join(',').padEnd(30), String(r.missingCount).padStart(5), String(r.missingUpperCount).padStart(12));
}
console.log(`\nRequired precomposed Vietnamese letters: ${required.length}`);

const target = path.join(root, 'src/lib/fontCoverage.generated.json');
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, JSON.stringify(out, null, 2) + '\n');
console.log('Wrote', path.relative(root, target));
process.exit(0);
