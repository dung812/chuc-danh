import fontkit from '@pdf-lib/fontkit';
import { cmyk, degrees, Duplex, LineCapStyle, PDFDocument, rgb, type Color, type PDFFont, type PDFPage } from 'pdf-lib';
import { hexToCmyk, parseHex } from '../color';
import type { PlateLayout } from '../layout';
import { copySheets, duplexEdge, planPages, type NUpGrid, type Seg, type Sheet, type SheetOptions } from '../sheet';
import type { PrintMode } from '../types';
import { FaceCache, lineOutline, placeText, type Face, type FontBytesProvider } from './text';

export type { FontBytesProvider, FontFileData } from './text';
export { placeText } from './text';

/**
 * Draws PlateLayout objects (millimetres) into a PDF. Page geometry comes from computeSheet() and the plate itself
 * from PlateLayout, exactly like the on-screen print view, so nothing is re-measured here.
 * Loaded lazily (dynamic import) because pdf-lib and fontkit are big.
 */

export const PT_PER_MM = 72 / 25.4;
const pt = (mm: number) => mm * PT_PER_MM;

export interface PdfItem {
  layout: PlateLayout;
  /** page 2 of a copy in "2 mặt", when the back has text of its own */
  back?: PlateLayout;
  copies: number;
}

export type ColorMode = 'rgb' | 'cmyk';

export interface PdfJob {
  items: PdfItem[];
  mode: PrintMode;
  options: SheetOptions;
  /** several plates per sheet (1 mặt or gập đôi): the grid; see planPages */
  nup?: NUpGrid | null;
  title?: string;
  /** colour operators: DeviceRGB (default) or DeviceCMYK (see docs/COLOR.md for the conversion) */
  color?: ColorMode;
  /** draw the letters as filled paths taken from the font file: the PDF then contains no font at all */
  outline?: boolean;
}

/** Colour in the mode of the job. White and black stay pure (CMYK black is K only). */
export function paint(mode: ColorMode = 'rgb') {
  const of = (hex: string): Color => {
    if (mode === 'cmyk') {
      const [c, m, y, k] = hexToCmyk(hex);
      return cmyk(c, m, y, k);
    }
    const [r, g, b] = parseHex(hex);
    return rgb(r / 255, g / 255, b / 255);
  };
  return { of, black: mode === 'cmyk' ? cmyk(0, 0, 0, 1) : rgb(0, 0, 0), white: mode === 'cmyk' ? cmyk(0, 0, 0, 0) : rgb(1, 1, 1) };
}

/** Called now and then while pages are drawn; the renderer also hands the browser a turn so the page never freezes. */
export type ProgressFn = (done: number, total: number) => void;

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/** Embeds a font file into one document the first time a glyph of it is drawn (subsets the text never touches stay out). */
export class FontPool {
  private embedded = new Map<Face, PDFFont>();
  constructor(private pdf: PDFDocument) {}
  async font(face: Face): Promise<PDFFont> {
    let f = this.embedded.get(face);
    if (!f) {
      f = await this.pdf.embedFont(face.bytes, { subset: true });
      this.embedded.set(face, f);
    }
    return f;
  }
}

export async function newDocument(title?: string): Promise<PDFDocument> {
  // updateMetadata: false keeps pdf-lib from overwriting Producer with its own name and URL
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.registerFontkit(fontkit);
  pdf.setTitle(title || 'Bảng chức danh');
  pdf.setProducer('In bảng chức danh');
  pdf.setCreator('In bảng chức danh');
  pdf.setCreationDate(new Date());
  return pdf;
}

/** One line of text drawn glyph by glyph as real text. `x` is the middle of the line (or its start with align 'start'), all in page mm. */
export async function drawTextLine(
  page: PDFPage,
  pool: FontPool,
  faces: Face[],
  text: string,
  size: number,
  at: { x: number; baseline: number; pageH: number; align?: 'middle' | 'start'; rotateAbout?: { cx: number; cy: number } },
  color: Color,
) {
  const { glyphs, width } = placeText(text, faces.map((f) => f.fk), size);
  const startX = at.align === 'start' ? at.x : at.x - width / 2;
  for (const g of glyphs) {
    if (!g.ch.trim()) continue;
    const gx = startX + g.x;
    const r = at.rotateAbout;
    const [px, py] = r ? [2 * r.cx - gx, 2 * r.cy - at.baseline] : [gx, at.baseline];
    page.drawText(g.ch, { x: pt(px), y: pt(at.pageH - py), size: pt(size), font: await pool.font(faces[g.face]), color, rotate: r ? degrees(180) : undefined });
  }
}

export async function renderPdf(job: PdfJob, fontBytes: FontBytesProvider, onProgress?: ProgressFn, cache: FaceCache = new FaceCache(fontBytes)): Promise<Uint8Array> {
  const pdf = await newDocument(job.title);
  const pool = new FontPool(pdf);
  const colors = paint(job.color);

  const plan = planPages(job.items, job.mode, job.options, job.nup);
  const total = plan.length;
  let done = 0;
  let lastTick = Date.now();
  onProgress?.(0, total);
  for (const { sheet, layouts } of plan) {
    const faces = await cache.get(layouts[0].font);
    await drawPage(pdf.addPage([pt(sheet.pageW), pt(sheet.pageH)]), sheet, layouts, faces, pool, colors, !!job.outline);
    done++;
    // every ~50 ms: report and give the browser a turn (progress bar repaints, buttons stay alive)
    if (Date.now() - lastTick > 50) {
      onProgress?.(done, total);
      await tick();
      lastTick = Date.now();
    }
  }
  // "2 mặt": tell the PDF viewer to print on both sides, flipped on the edge that keeps the back upright
  // (Acrobat preselects it; browsers ignore it, the screen says which option to pick)
  if (job.mode === 'duplex' && job.items.length) {
    const first = copySheets(job.items[0].layout.w, job.items[0].layout.h, job.mode, job.options)[0];
    const edge = duplexEdge({ w: first.pageW, h: first.pageH }, !!job.options.flipBack);
    pdf.catalog.getOrCreateViewerPreferences().setDuplex(edge === 'short' ? Duplex.DuplexFlipShortEdge : Duplex.DuplexFlipLongEdge);
  }
  onProgress?.(total, total);
  await tick();
  return pdf.save();
}

async function drawPage(page: PDFPage, sheet: Sheet, layouts: PlateLayout[], faces: Face[], pool: FontPool, colors: ReturnType<typeof paint>, outline: boolean) {
  const H = sheet.pageH;
  const X = (x: number) => pt(x);
  const Y = (y: number) => pt(H - y); // layout y grows downwards, PDF y upwards
  // the plate in cell i is layouts[i] (the same one in every cell, except on a sheet of several different plates)
  const layoutAt = (i: number) => layouts[Math.min(i, layouts.length - 1)];

  // one bleed area per plate (or one for the whole sheet of a folded card): painted in the background colour of its plate
  sheet.bleeds.forEach((b) => page.drawRectangle({ x: X(b.x), y: Y(b.y + b.h), width: pt(b.w), height: pt(b.h), color: colors.of(layoutAt(b.cell).bg) }));

  for (const [cellIndex, cell] of sheet.cells.entries()) {
    const layout = layoutAt(cellIndex);
    const bg = colors.of(layout.bg);
    const frame = colors.of(layout.frameColor);
    const ink = colors.of(layout.textColor);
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
      const baseline = cell.y + line.baseline;
      if (outline) {
        const fks = faces.map((f) => f.fk);
        const { width } = placeText(line.text, fks, line.fontSize);
        const d = lineOutline(line.text, fks, line.fontSize, cx - width / 2, baseline, cell.rotate ? (x, y) => [2 * cx - x, 2 * cy - y] : undefined);
        // the path is in page mm, y down: put its origin at the top-left corner of the page
        if (d) page.drawSvgPath(d, { x: 0, y: pt(H), scale: PT_PER_MM, color: ink, borderWidth: 0 });
      } else {
        await drawTextLine(page, pool, faces, line.text, line.fontSize, { x: cx, baseline, pageH: H, rotateAbout: cell.rotate ? { cx, cy } : undefined }, ink);
      }
    }
  }

  const stroke = (s: Seg, color: Color, width: number, dash?: number[]) =>
    page.drawLine({ start: { x: X(s.x1), y: Y(s.y1) }, end: { x: X(s.x2), y: Y(s.y2) }, color, thickness: width, dashArray: dash, lineCap: LineCapStyle.Butt });

  for (const f of sheet.foldLines) stroke(f, colors.white, pt(0.5), [pt(3), pt(2)]);
  for (const t of sheet.foldTicks) stroke(t, colors.black, 0.5);
  for (const m of sheet.cropMarks) stroke(m, colors.black, 0.5);
}
