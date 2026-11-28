import fontkit from '@pdf-lib/fontkit';
import type { FontDef } from '../fonts';
import type { GlyphSet } from '../glyphs';

/**
 * Text placement and glyph outlines read from the font files (fontkit). Shared by the PDF, SVG and PNG exporters, so
 * a line is positioned identically everywhere. No PDF code in here. Loaded lazily with the exporters.
 */

/** One font file. `owns` (bundled subsets) lists the characters this file is responsible for, exactly like its unicode-range in the page. */
export interface FontFileData {
  bytes: Uint8Array;
  owns?: GlyphSet;
}

/** Font files of one font, most preferred first (bundled fonts come as three subsets: latin, latin-ext, vietnamese). */
export type FontBytesProvider = (font: FontDef) => Promise<FontFileData[]>;

export interface PathCommand {
  command: 'moveTo' | 'lineTo' | 'quadraticCurveTo' | 'bezierCurveTo' | 'closePath';
  args: number[];
}

/** The part of a fontkit font the placement needs. */
export interface MeasureFont {
  unitsPerEm: number;
  hasGlyphForCodePoint(cp: number): boolean;
  glyphsForString(s: string): { advanceWidth: number }[];
  layout(s: string): { glyphs: unknown[]; positions: { xAdvance: number }[] };
  glyphForCodePoint(cp: number): { path: { commands: PathCommand[] } };
}

export interface PlacedGlyph {
  ch: string;
  /** index into the font's faces */
  face: number;
  /** mm from the start of the line */
  x: number;
}

/**
 * Puts the characters of a line side by side. Each character uses the first face that has it (like the browser picks
 * the font by unicode-range), kerning is applied inside runs of one face (like the browser). Width in mm.
 */
export function placeText(text: string, faces: MeasureFont[], size: number): { glyphs: PlacedGlyph[]; width: number } {
  const chars = [...text.normalize('NFC')];
  const faceOf = chars.map((c) => {
    const cp = c.codePointAt(0)!;
    const i = faces.findIndex((f) => f.hasGlyphForCodePoint(cp));
    return i < 0 ? 0 : i; // a missing glyph is drawn as the font's .notdef; the app warns about it before exporting
  });
  const glyphs: PlacedGlyph[] = [];
  let x = 0;
  for (let i = 0; i < chars.length; ) {
    let j = i;
    while (j + 1 < chars.length && faceOf[j + 1] === faceOf[i]) j++;
    const f = faces[faceOf[i]];
    const s = chars.slice(i, j + 1).join('');
    const mm = size / f.unitsPerEm;
    let advances: number[];
    try {
      const run = f.layout(s);
      // ligatures / mark merging would change the glyph count: then fall back to plain per-character advances
      advances = run.glyphs.length === j - i + 1 ? run.positions.map((p) => p.xAdvance) : f.glyphsForString(s).map((g) => g.advanceWidth);
    } catch {
      advances = f.glyphsForString(s).map((g) => g.advanceWidth);
    }
    for (let k = i; k <= j; k++) {
      glyphs.push({ ch: chars[k], face: faceOf[i], x });
      x += advances[k - i] * mm;
    }
    i = j + 1;
  }
  return { glyphs, width: x };
}

/** A face that only claims the characters it owns (so a subset's stray glyphs are never used). */
export function restrictTo(f: MeasureFont, owns: GlyphSet): MeasureFont {
  return {
    unitsPerEm: f.unitsPerEm,
    hasGlyphForCodePoint: (cp) => owns.has(cp) && f.hasGlyphForCodePoint(cp),
    glyphsForString: (s) => f.glyphsForString(s),
    layout: (s) => f.layout(s),
    glyphForCodePoint: (cp) => f.glyphForCodePoint(cp),
  };
}

export interface Face {
  bytes: Uint8Array;
  fk: MeasureFont;
}

/** Parsed fonts, shared between documents (parsing a font file is the slow part of making many small files). */
export class FaceCache {
  private cache = new Map<string, Promise<Face[]>>();
  constructor(private provider: FontBytesProvider) {}

  get(font: FontDef): Promise<Face[]> {
    let p = this.cache.get(font.id);
    if (!p) {
      p = this.provider(font).then((files) =>
        files.map(({ bytes, owns }) => {
          const fk = (fontkit as unknown as { create(b: Uint8Array): MeasureFont }).create(bytes);
          return { bytes, fk: owns ? restrictTo(fk, owns) : fk };
        }),
      );
      this.cache.set(font.id, p);
    }
    return p;
  }
}

/* ───────────────────────── outlines ───────────────────────── */

const num = (n: number) => String(Math.round(n * 1000) / 1000);

/** Where a plate-local point (mm) ends up on the page. */
export type PointMap = (x: number, y: number) => [number, number];

/**
 * One line of text as SVG path data (mm), outlines taken from the font files: the same glyphs and the same positions
 * as placeText gives. `startX` / `baseline` are in plate-local mm; `map` moves the points to page coordinates.
 */
export function lineOutline(text: string, faces: MeasureFont[], size: number, startX: number, baseline: number, map: PointMap = (x, y) => [x, y]): string {
  const { glyphs } = placeText(text, faces, size);
  const parts: string[] = [];
  for (const g of glyphs) {
    if (!g.ch.trim()) continue;
    const f = faces[g.face];
    const k = size / f.unitsPerEm;
    const gx = startX + g.x;
    const pt = (x: number, y: number) => {
      const [px, py] = map(gx + x * k, baseline - y * k);
      return `${num(px)} ${num(py)}`;
    };
    for (const c of f.glyphForCodePoint(g.ch.codePointAt(0)!).path.commands) {
      const a = c.args;
      if (c.command === 'moveTo') parts.push(`M${pt(a[0], a[1])}`);
      else if (c.command === 'lineTo') parts.push(`L${pt(a[0], a[1])}`);
      else if (c.command === 'quadraticCurveTo') parts.push(`Q${pt(a[0], a[1])} ${pt(a[2], a[3])}`);
      else if (c.command === 'bezierCurveTo') parts.push(`C${pt(a[0], a[1])} ${pt(a[2], a[3])} ${pt(a[4], a[5])}`);
      else parts.push('Z');
    }
  }
  return parts.join('');
}
