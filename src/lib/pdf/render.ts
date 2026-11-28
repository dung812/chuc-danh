import fontkit from '@pdf-lib/fontkit';
import { degrees, LineCapStyle, PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type { FontDef } from '../fonts';
import type { GlyphSet } from '../glyphs';
import type { PlateLayout } from '../layout';
import { computeSheet, pagesPerCopy, type Seg, type Sheet, type SheetOptions } from '../sheet';
import type { PrintMode } from '../types';

/**
 * Draws PlateLayout objects (millimetres) into a PDF. Page geometry comes from computeSheet() and the plate itself
 * from PlateLayout, exactly like the on-screen print view, so nothing is re-measured here.
 * Loaded lazily (dynamic import) because pdf-lib and fontkit are big.
 */

export const PT_PER_MM = 72 / 25.4;
const pt = (mm: number) => mm * PT_PER_MM;

export interface PdfItem {
  layout: PlateLayout;
  copies: number;
}

export interface PdfJob {
  items: PdfItem[];
  mode: PrintMode;
  options: SheetOptions;
  title?: string;
}

/** One font file. `owns` (bundled subsets) lists the characters this file is responsible for, exactly like its unicode-range in the page. */
export interface FontFileData {
  bytes: Uint8Array;
  owns?: GlyphSet;
}

/** Font files of one font, most preferred first (bundled fonts come as three subsets: latin, latin-ext, vietnamese). */
export type FontBytesProvider = (font: FontDef) => Promise<FontFileData[]>;

/* ───────────────────────── text placement (pure, no pdf-lib objects) ───────────────────────── */

/** The part of a fontkit font the placement needs. */
export interface MeasureFont {
  unitsPerEm: number;
  hasGlyphForCodePoint(cp: number): boolean;
  glyphsForString(s: string): { advanceWidth: number }[];
  layout(s: string): { glyphs: unknown[]; positions: { xAdvance: number }[] };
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

/* ───────────────────────── drawing ───────────────────────── */

interface Face {
  bytes: Uint8Array;
  fk: MeasureFont;
  /** embedded on first use, so subsets the text never touches (e.g. latin-ext) are not written into the file */
  pdf?: PDFFont;
}

/** A face that only claims the characters it owns (so a subset's stray glyphs are never used). */
function restrictTo(f: MeasureFont, owns: GlyphSet): MeasureFont {
  return {
    unitsPerEm: f.unitsPerEm,
    hasGlyphForCodePoint: (cp) => owns.has(cp) && f.hasGlyphForCodePoint(cp),
    glyphsForString: (s) => f.glyphsForString(s),
    layout: (s) => f.layout(s),
  };
}

const hexColor = (hex: string) => {
  const n = parseInt(hex.replace('#', ''), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

const black = rgb(0, 0, 0);

/** Called now and then while pages are drawn; the renderer also hands the browser a turn so the page never freezes. */
export type ProgressFn = (done: number, total: number) => void;

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

export async function renderPdf(job: PdfJob, fontBytes: FontBytesProvider, onProgress?: ProgressFn): Promise<Uint8Array> {
  // updateMetadata: false keeps pdf-lib from overwriting Producer with its own name and URL
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.registerFontkit(fontkit);
  pdf.setTitle(job.title || 'Bảng chức danh');
  pdf.setProducer('In bảng chức danh');
  pdf.setCreator('In bảng chức danh');
  pdf.setCreationDate(new Date());

  const faceCache = new Map<string, Face[]>();
  const facesOf = async (font: FontDef): Promise<Face[]> => {
    let faces = faceCache.get(font.id);
    if (!faces) {
      const files = await fontBytes(font);
      faces = [];
      for (const { bytes, owns } of files) {
        const fk = (fontkit as unknown as { create(b: Uint8Array): MeasureFont }).create(bytes);
        faces.push({ bytes, fk: owns ? restrictTo(fk, owns) : fk });
      }
      faceCache.set(font.id, faces);
    }
    return faces;
  };

  const total = job.items.reduce((n, i) => n + Math.max(1, Math.floor(i.copies)) * pagesPerCopy(job.mode), 0);
  let done = 0;
  let lastTick = Date.now();
  onProgress?.(0, total);
  for (const item of job.items) {
    const { layout } = item;
    const sheet = computeSheet(layout.w, layout.h, job.mode, job.options);
    const faces = await facesOf(layout.font);
    const pages = Math.max(1, Math.floor(item.copies)) * pagesPerCopy(job.mode);
    for (let p = 0; p < pages; p++) {
      await drawPage(pdf, pdf.addPage([pt(sheet.pageW), pt(sheet.pageH)]), sheet, layout, faces);
      done++;
      // every ~50 ms: report and give the browser a turn (progress bar repaints, buttons stay alive)
      if (Date.now() - lastTick > 50) {
        onProgress?.(done, total);
        await tick();
        lastTick = Date.now();
      }
    }
  }
  onProgress?.(total, total);
  await tick();
  return pdf.save();
}

async function drawPage(pdf: PDFDocument, page: PDFPage, sheet: Sheet, layout: PlateLayout, faces: Face[]) {
  const H = sheet.pageH;
  const X = (x: number) => pt(x);
  const Y = (y: number) => pt(H - y); // layout y grows downwards, PDF y upwards
  const bg = hexColor(layout.bg);
  const frame = hexColor(layout.frameColor);
  const ink = hexColor(layout.textColor);

  if (sheet.bleed) page.drawRectangle({ x: X(sheet.bleed.x), y: Y(sheet.bleed.y + sheet.bleed.h), width: pt(sheet.bleed.w), height: pt(sheet.bleed.h), color: bg });

  for (const cell of sheet.cells) {
    page.drawRectangle({ x: X(cell.x), y: Y(cell.y + cell.h), width: pt(cell.w), height: pt(cell.h), color: bg });
    const half = layout.border / 2;
    page.drawRectangle({
      x: X(cell.x + layout.inset + half),
      y: Y(cell.y + cell.h - layout.inset - half),
      width: pt(cell.w - 2 * layout.inset - layout.border),
      height: pt(cell.h - 2 * layout.inset - layout.border),
      borderColor: frame,
      borderWidth: pt(layout.border),
    });

    // a rotated cell is the same drawing turned 180° around its middle
    const cx = cell.x + cell.w / 2;
    const cy = cell.y + cell.h / 2;
    for (const line of layout.lines) {
      if (line.placeholder) continue; // hints are for the screen only
      const { glyphs, width } = placeText(line.text, faces.map((f) => f.fk), line.fontSize);
      const startX = cx - width / 2;
      const baseline = cell.y + line.baseline;
      for (const g of glyphs) {
        if (!g.ch.trim()) continue;
        const gx = startX + g.x;
        const [px, py] = cell.rotate ? [2 * cx - gx, 2 * cy - baseline] : [gx, baseline];
        const face = faces[g.face];
        face.pdf ??= await pdf.embedFont(face.bytes, { subset: true });
        page.drawText(g.ch, { x: X(px), y: Y(py), size: pt(line.fontSize), font: face.pdf, color: ink, rotate: cell.rotate ? degrees(180) : undefined });
      }
    }
  }

  const stroke = (s: Seg, color: ReturnType<typeof rgb>, width: number, dash?: number[]) =>
    page.drawLine({ start: { x: X(s.x1), y: Y(s.y1) }, end: { x: X(s.x2), y: Y(s.y2) }, color, thickness: width, dashArray: dash, lineCap: LineCapStyle.Butt });

  if (sheet.foldLine) stroke(sheet.foldLine, rgb(1, 1, 1), pt(0.5), [pt(3), pt(2)]);
  for (const t of sheet.foldTicks) stroke(t, black, 0.5);
  for (const m of sheet.cropMarks) stroke(m, black, 0.5);
}
