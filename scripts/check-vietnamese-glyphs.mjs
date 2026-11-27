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

const FAMILY = {"anton":"Anton","arimo":"Arimo","inter":"Inter","carlito":"Carlito","source-sans-3":"Source Sans 3","libre-franklin":"Libre Franklin","league-spartan":"League Spartan","philosopher":"Philosopher","tinos":"Tinos","eb-garamond":"EB Garamond","playfair-display":"Playfair Display","roboto-slab":"Roboto Slab","cormorant-sc":"Cormorant SC","dancing-script":"Dancing Script"};
// Weights of Inter used by the app UI (the plate font "Helvetica" is Inter 700).
const UI_FACES = [{ pkg: 'inter', wt: 400 }, { pkg: 'inter', wt: 500 }, { pkg: 'inter', wt: 600 }];

const cssRules = [];

/** "U+0102-0103,U+0110" -> [[0x102,0x103],[0x110,0x110]] */
const parseUnicodeRange = (t) =>
  t.split(',').map((p) => {
    const [lo, hi] = p.trim().replace(/^U\+/i, '').split('-');
    return [parseInt(lo, 16), parseInt(hi ?? lo, 16)];
  });
const inRanges = (spans, cp) => spans.some(([lo, hi]) => cp >= lo && cp <= hi);

/**
 * The faces of one font weight, in the order Google declares them (the browser prefers later faces when ranges overlap),
 * each with the code points it OWNS = its original unicode-range ∩ what the file really contains.
 * (@fontsource's per-subset css files, e.g. latin-700.css, carry no unicode-range at all.)
 */
function faces(pkg, wt) {
  const css = fs.readFileSync(path.join(FS, pkg, `${wt}.css`), 'utf8');
  const out = [];
  for (const m of css.matchAll(/@font-face\s*\{[^}]*\}/g)) {
    const block = m[0];
    const file = block.match(/files\/(.+?)-(latin|latin-ext|vietnamese)-(\d+)-normal\.woff2/);
    const range = block.match(/unicode-range:\s*([^;]+);/);
    if (!file || !range || +file[3] !== wt) continue;
    const base = `${pkg}-${file[2]}-${wt}-normal`;
    const font = fontkit.create(fs.readFileSync(path.join(FS, pkg, 'files', base + '.woff2')));
    const declared = parseUnicodeRange(range[1]);
    const cps = [...font.characterSet].filter((c) => c >= 0x20 && inRanges(declared, c));
    out.push({ subset: file[2], base, cps });
  }
  return out;
}

function faceRules(pkg, wt) {
  return faces(pkg, wt).map(({ base, cps }) => {
    const range = toRanges(cps).split(',').map((r) => 'U+' + r.toUpperCase()).join(',');
    const url = (ext) => `url('../node_modules/@fontsource/${pkg}/files/${base}.${ext}') format('${ext}')`;
    return `@font-face {\n  font-family: '${FAMILY[pkg]}';\n  font-style: normal;\n  font-display: swap;\n  font-weight: ${wt};\n  src: ${url('woff2')}, ${url('woff')};\n  unicode-range: ${range};\n}`;
  });
}

const out = {};
let anyMissing = false;
for (const f of FONTS) {
  const dir = path.join(FS, f.pkg, 'files');
  // Only the subsets imported by src/fonts.css count: the browser never loads the others.
  const subsetRe = new RegExp(`^${f.pkg}-(latin|latin-ext|vietnamese)-${f.wt}-normal\.woff2$`);
  const files = fs.readdirSync(dir).filter((n) => subsetRe.test(n));
  const have = new Set();
  const owned = faces(f.pkg, f.wt);
  for (const face of owned) for (const cp of face.cps) have.add(cp);
  let metrics;
  for (const n of files) {
    const font = fontkit.create(fs.readFileSync(path.join(dir, n)));
    // same in every subset of one font: height of the capitals in em; the layout centres the capitals of each line on its centre line
    metrics ??= { capHeight: +((font.capHeight || font.glyphForCodePoint(72).bbox.maxY) / font.unitsPerEm).toFixed(4) };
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
    // faces in declaration order (the browser prefers later ones; the PDF exporter picks from the end), with the code points each owns
    faces: owned.map((x) => ({ subset: x.subset, ranges: toRanges(x.cps) })),
    metrics,
  };
  if (missing.length) anyMissing = true;
}

console.log('font        subsets                         thiếu(tổng)  thiếu(chữ HOA)');
for (const [id, r] of Object.entries(out)) {
  console.log(id.padEnd(11), r.subsets.join(',').padEnd(30), String(r.missingCount).padStart(5), String(r.missingUpperCount).padStart(12));
}
console.log(`\nRequired precomposed Vietnamese letters: ${required.length}`);

// src/fonts.css: written here so each face carries the code points it really has. The per-subset CSS files of
// @fontsource have NO unicode-range, so with three faces per font the browser tried the last one (vietnamese) first and
// rendered letters it lacks (e.g. A + a loose accent for Á in Dancing Script) instead of using the right subset.
for (const f of FONTS) cssRules.push(...faceRules(f.pkg, f.wt));
for (const u of UI_FACES) cssRules.push(...faceRules(u.pkg, u.wt));
const cssTarget = path.join(root, 'src/fonts.css');
fs.writeFileSync(cssTarget, '/* GENERATED by `npm run check:fonts` (scripts/check-vietnamese-glyphs.mjs). Do not edit by hand.\n   Self-hosted fonts, no CDN. Subsets: latin + latin-ext + vietnamese, each with the code points it really contains. */\n' + cssRules.join('\n') + '\n');
console.log('Wrote', path.relative(root, cssTarget));

const target = path.join(root, 'src/lib/fontCoverage.generated.json');
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, JSON.stringify(out, null, 2) + '\n');
console.log('Wrote', path.relative(root, target));
process.exit(0);
