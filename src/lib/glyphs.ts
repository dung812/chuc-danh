/**
 * Glyph coverage helpers: which characters of a text the chosen font cannot draw.
 * Pure (no DOM) so it can be unit-tested; font files are parsed elsewhere (customFonts.ts).
 */

/** All precomposed Vietnamese letters (upper + lower, with tones; đ/Đ). 148 characters. Same set as scripts/check-vietnamese-glyphs.mjs. */
export const VIETNAMESE_LETTERS: string[] = (() => {
  const bases = ['aăâ', 'eê', 'i', 'oôơ', 'uư', 'y'];
  const tones = ['̀', '́', '̃', '̉', '̣'];
  const set = new Set<string>();
  for (const group of bases) {
    for (const ch of group) {
      for (const c of [ch, ch.toUpperCase()]) {
        set.add(c.normalize('NFC'));
        for (const t of tones) set.add((c + t).normalize('NFC'));
      }
    }
  }
  for (const ch of 'dđ') {
    set.add(ch);
    set.add(ch.toUpperCase());
  }
  return [...set].filter((s) => [...s].length === 1);
})();

export interface GlyphSet {
  has(codePoint: number): boolean;
}

/** "20-7e,a0" (hex) -> set. Used for the bundled fonts (src/lib/fontCoverage.generated.json). */
export function glyphSetFromRanges(ranges: string): GlyphSet {
  const spans: [number, number][] = ranges
    .split(',')
    .filter(Boolean)
    .map((p) => {
      const [a, b] = p.split('-');
      const lo = parseInt(a, 16);
      return [lo, b === undefined ? lo : parseInt(b, 16)];
    });
  return { has: (cp) => spans.some(([lo, hi]) => cp >= lo && cp <= hi) };
}

export function glyphSetFromCodePoints(cps: Iterable<number>): GlyphSet {
  const s = new Set(cps);
  return { has: (cp) => s.has(cp) };
}

/** Characters that never need a glyph (spaces, line breaks, zero-width marks). */
const isInvisible = (cp: number) => cp <= 0x20 || (cp >= 0x7f && cp <= 0xa0) || (cp >= 0x200b && cp <= 0x200f) || cp === 0xfeff;

/** Distinct characters of `text` (as drawn, so after upper-casing) that `glyphs` cannot draw, in order of appearance. */
export function missingGlyphs(text: string, glyphs: GlyphSet | undefined): string[] {
  if (!glyphs) return [];
  const out: string[] = [];
  for (const ch of text.normalize('NFC')) {
    const cp = ch.codePointAt(0)!;
    if (isInvisible(cp) || glyphs.has(cp) || out.includes(ch)) continue;
    out.push(ch);
  }
  return out;
}

export function missingVietnamese(glyphs: GlyphSet): string[] {
  return VIETNAMESE_LETTERS.filter((ch) => !glyphs.has(ch.codePointAt(0)!));
}
