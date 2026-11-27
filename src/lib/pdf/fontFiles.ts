import { getCustomFontBytes } from '../customFonts';
import type { FontDef } from '../fonts';
import coverage from '../fontCoverage.generated.json';
import { glyphSetFromRanges } from '../glyphs';
import type { FontFileData } from './render';

/**
 * Where the PDF exporter gets font files in the browser. Bundled fonts: the same self-hosted woff files the page
 * already loads (Vite gives each a hashed URL on our own origin). Fonts the user added: the bytes kept in memory.
 * Lazy-loaded together with the PDF code.
 *
 * woff, not woff2: @pdf-lib/fontkit cannot subset woff2 (it throws while saving).
 */
const urls = import.meta.glob('../../../node_modules/@fontsource/*/files/*-{latin,latin-ext,vietnamese}-{400,700}-normal.woff', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>;

type Cov = Record<string, { pkg: string; faces: { subset: string; ranges: string }[] }>;
const cov = coverage as Cov;
const cache = new Map<string, Promise<Uint8Array>>();

const load = (url: string) => {
  let p = cache.get(url);
  if (!p) {
    p = fetch(url).then(async (r) => {
      if (!r.ok) throw new Error(`font ${url}: ${r.status}`);
      return new Uint8Array(await r.arrayBuffer());
    });
    cache.set(url, p);
  }
  return p;
};

/**
 * Bundled fonts come as several subset files. The page declares them in the order of `faces` and the browser prefers the
 * LAST one that owns a character, so the PDF tries them from the end (latin, latin-ext, vietnamese).
 */
export async function browserFontBytes(font: FontDef): Promise<FontFileData[]> {
  if (font.custom) {
    const b = getCustomFontBytes(font.id);
    if (!b) throw new Error('Không tìm thấy dữ liệu font ' + font.label);
    return [{ bytes: new Uint8Array(b) }];
  }
  const faces = [...(cov[font.id]?.faces ?? [])].reverse();
  const files = faces
    .map((f) => ({ url: urls[`../../../node_modules/@fontsource/${font.pkg}/files/${font.pkg}-${f.subset}-${font.weight}-normal.woff`], owns: glyphSetFromRanges(f.ranges) }))
    .filter((f) => f.url);
  if (!files.length) throw new Error('Không tìm thấy file font ' + font.label);
  return Promise.all(files.map(async (f) => ({ bytes: await load(f.url), owns: f.owns })));
}
