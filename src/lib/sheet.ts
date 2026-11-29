import type { PlateLayout } from './layout';
import { choosePaper, standardPaper, type Paper } from './size';
import type { PrintMode } from './types';

/**
 * Geometry of ONE printed page, in millimetres: where the plate(s) sit on the paper, the bleed area, crop marks and
 * fold line. The on-screen print view (SVG) and the PDF exporter both draw from this, so they cannot disagree.
 * The plate itself (colours, frame, text) always comes from PlateLayout.
 */

export interface SheetOptions {
  foldLine: boolean;
  crop: boolean;
  bleed: boolean;
  /** "2 mặt": the back page is turned by 180° (style.flipBack) */
  flipBack?: boolean;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Seg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface SheetCell extends Rect {
  /** the plate is drawn turned by 180° around the middle of the cell (top half of a folded sheet) */
  rotate: boolean;
}

export interface Sheet {
  paper: Paper;
  pageW: number;
  pageH: number;
  /** the trimmed sheet: one plate, or two plates stacked when folding */
  trim: Rect;
  /** trim grown by the bleed, or null */
  bleed: Rect | null;
  /** every bleed area to paint: the one above, or one per plate when several plates share the sheet */
  bleeds: Rect[];
  cells: SheetCell[];
  cropMarks: Seg[];
  /** dashed line across the plates at the fold */
  foldLine: Seg | null;
  /** short ticks beside the sheet at the fold height */
  foldTicks: Seg[];
}

export const BLEED_MM = 3;
export const CROP_OFFSET_MM = 3;
export const CROP_LENGTH_MM = 5;
export const FOLD_TICK_MM = 5;
const FOLD_TICK_GAP_MM = 1.5;

/** Room needed around the sheet for the marks that were switched on. */
export function sheetMargin(mode: PrintMode, o: SheetOptions): number {
  let m = 0;
  if (o.bleed) m = BLEED_MM;
  if (o.crop) m = Math.max(m, CROP_OFFSET_MM + CROP_LENGTH_MM + 2);
  if (o.foldLine && mode === 'fold') m = Math.max(m, FOLD_TICK_MM + FOLD_TICK_GAP_MM + 0.5);
  return m;
}

/** The paper the sheet needs, including room for the marks (same rule as the page the exporters produce). */
export const sheetPaper = (plateW: number, plateH: number, mode: PrintMode, o: SheetOptions): Paper => choosePaper(plateW, plateH, mode, sheetMargin(mode, o));

export function computeSheet(plateW: number, plateH: number, mode: PrintMode, o: SheetOptions): Sheet {
  const fold = mode === 'fold';
  const paper = sheetPaper(plateW, plateH, mode, o);
  const sheetH = fold ? 2 * plateH : plateH;
  const trim: Rect = { x: (paper.w - plateW) / 2, y: (paper.h - sheetH) / 2, w: plateW, h: sheetH };

  const cells: SheetCell[] = fold
    ? [
        { x: trim.x, y: trim.y, w: plateW, h: plateH, rotate: true },
        { x: trim.x, y: trim.y + plateH, w: plateW, h: plateH, rotate: false },
      ]
    : [{ x: trim.x, y: trim.y, w: plateW, h: plateH, rotate: false }];

  const bleed = o.bleed ? { x: trim.x - BLEED_MM, y: trim.y - BLEED_MM, w: trim.w + 2 * BLEED_MM, h: trim.h + 2 * BLEED_MM } : null;

  const cropMarks: Seg[] = [];
  if (o.crop) {
    for (const [cx, sx] of [[trim.x, -1], [trim.x + trim.w, 1]] as const) {
      for (const [cy, sy] of [[trim.y, -1], [trim.y + trim.h, 1]] as const) {
        cropMarks.push({ x1: cx + sx * CROP_OFFSET_MM, y1: cy, x2: cx + sx * (CROP_OFFSET_MM + CROP_LENGTH_MM), y2: cy });
        cropMarks.push({ x1: cx, y1: cy + sy * CROP_OFFSET_MM, x2: cx, y2: cy + sy * (CROP_OFFSET_MM + CROP_LENGTH_MM) });
      }
    }
  }

  let foldLine: Seg | null = null;
  const foldTicks: Seg[] = [];
  if (fold && o.foldLine) {
    const y = trim.y + plateH;
    foldLine = { x1: trim.x, y1: y, x2: trim.x + trim.w, y2: y };
    foldTicks.push({ x1: trim.x - FOLD_TICK_GAP_MM - FOLD_TICK_MM, y1: y, x2: trim.x - FOLD_TICK_GAP_MM, y2: y });
    foldTicks.push({ x1: trim.x + trim.w + FOLD_TICK_GAP_MM, y1: y, x2: trim.x + trim.w + FOLD_TICK_GAP_MM + FOLD_TICK_MM, y2: y });
  }

  return { paper, pageW: paper.w, pageH: paper.h, trim, bleed, bleeds: bleed ? [bleed] : [], cells, cropMarks, foldLine, foldTicks };
}

/* ───────────── several plates on one sheet ("Xếp nhiều biển trên một tờ") ───────────── */

/** Crop marks between plates are short, so they fit in the gap (the gap is also where the bleed of both neighbours goes). */
export const NUP_CROP_OFFSET_MM = 1.5;
export const NUP_CROP_LENGTH_MM = 4;

/** Where the plates go on one sheet: a grid of columns x rows, centred. Same for every page of a job. */
export interface NUpGrid {
  paper: Paper;
  cols: number;
  rows: number;
  /** plates per sheet */
  perPage: number;
  /** space between two plates, mm */
  gap: number;
  /** top-left corner of the first plate */
  x0: number;
  y0: number;
}

/** Blank space around the plates: room for the marks, never less than what most printers cannot reach. */
export const nupMargin = (o: SheetOptions): number => (o.crop ? 8 : 5);
/** Space between plates: the bleed of both sides plus a little, or room for the marks. */
export const nupGap = (o: SheetOptions): number => (o.bleed ? 2 * BLEED_MM + 2 : o.crop ? 6 : 4);

/** The sheet of the chosen size (A4 or A3, whichever way up fits more plates; landscape on a tie). perPage is 0 when not even one fits. */
export function nupGrid(plateW: number, plateH: number, name: 'A4' | 'A3', o: SheetOptions): NUpGrid {
  const m = nupMargin(o);
  const gap = nupGap(o);
  let best: NUpGrid | null = null;
  for (const landscape of [true, false]) {
    const paper = standardPaper(name, landscape);
    const cols = Math.max(0, Math.floor((paper.w - 2 * m + gap) / (plateW + gap)));
    const rows = Math.max(0, Math.floor((paper.h - 2 * m + gap) / (plateH + gap)));
    const used = { w: cols * plateW + (cols - 1) * gap, h: rows * plateH + (rows - 1) * gap };
    const g: NUpGrid = { paper, cols, rows, perPage: cols * rows, gap, x0: (paper.w - used.w) / 2, y0: (paper.h - used.h) / 2 };
    if (!best || g.perPage > best.perPage) best = g;
  }
  return best!;
}

/** One sheet of a grid with its first `count` plates (the last sheet of a job is often not full). */
export function nupSheet(plateW: number, plateH: number, grid: NUpGrid, count: number, o: SheetOptions): Sheet {
  const cells: SheetCell[] = [];
  for (let i = 0; i < Math.min(count, grid.perPage); i++) {
    cells.push({ x: grid.x0 + (i % grid.cols) * (plateW + grid.gap), y: grid.y0 + Math.floor(i / grid.cols) * (plateH + grid.gap), w: plateW, h: plateH, rotate: false });
  }
  const bleeds: Rect[] = o.bleed ? cells.map((c) => ({ x: c.x - BLEED_MM, y: c.y - BLEED_MM, w: c.w + 2 * BLEED_MM, h: c.h + 2 * BLEED_MM })) : [];
  const cropMarks: Seg[] = [];
  if (o.crop) {
    for (const c of cells) {
      for (const [cx, sx] of [[c.x, -1], [c.x + c.w, 1]] as const) {
        for (const [cy, sy] of [[c.y, -1], [c.y + c.h, 1]] as const) {
          cropMarks.push({ x1: cx + sx * NUP_CROP_OFFSET_MM, y1: cy, x2: cx + sx * (NUP_CROP_OFFSET_MM + NUP_CROP_LENGTH_MM), y2: cy });
          cropMarks.push({ x1: cx, y1: cy + sy * NUP_CROP_OFFSET_MM, x2: cx, y2: cy + sy * (NUP_CROP_OFFSET_MM + NUP_CROP_LENGTH_MM) });
        }
      }
    }
  }
  const last = cells[cells.length - 1];
  const trim: Rect = cells.length ? { x: grid.x0, y: grid.y0, w: grid.cols * plateW + (grid.cols - 1) * grid.gap, h: last.y + plateH - grid.y0 } : { x: 0, y: 0, w: 0, h: 0 };
  return { paper: grid.paper, pageW: grid.paper.w, pageH: grid.paper.h, trim, bleed: null, bleeds, cells, cropMarks, foldLine: null, foldTicks: [] };
}

/** A page to print: its geometry and the plate in each cell. */
export interface PlannedPage {
  sheet: Sheet;
  /** one layout per cell of the sheet */
  layouts: PlateLayout[];
}

export interface PlanItem {
  layout: PlateLayout;
  /** back page of "2 mặt" with a text of its own */
  back?: PlateLayout;
  copies: number;
}

/**
 * Every page of a job, in print order. The PDF and the print view both walk this list, so they cannot disagree.
 * Without `nup`: each copy gives pagesPerCopy() pages (front and back for "2 mặt"). With `nup` (1 mặt only): the plates
 * of all copies fill the grid sheet after sheet, in list order.
 */
export function planPages(items: PlanItem[], mode: PrintMode, o: SheetOptions, nup: NUpGrid | null = null): PlannedPage[] {
  const pages: PlannedPage[] = [];
  if (nup && nup.perPage > 0 && mode === 'single') {
    const plates = items.flatMap((it) => Array.from({ length: Math.max(1, Math.floor(it.copies)) }, () => it.layout));
    const full = plates.length ? nupSheet(plates[0].w, plates[0].h, nup, nup.perPage, o) : null;
    for (let i = 0; i < plates.length; i += nup.perPage) {
      const chunk = plates.slice(i, i + nup.perPage);
      pages.push({ sheet: chunk.length === nup.perPage && full ? full : nupSheet(chunk[0].w, chunk[0].h, nup, chunk.length, o), layouts: chunk });
    }
    return pages;
  }
  for (const it of items) {
    const sheets = copySheets(it.layout.w, it.layout.h, mode, o);
    for (let c = 0; c < Math.max(1, Math.floor(it.copies)); c++) {
      sheets.forEach((sheet, side) => {
        const layout = side === 1 && it.back ? it.back : it.layout;
        pages.push({ sheet, layouts: sheet.cells.map(() => layout) });
      });
    }
  }
  return pages;
}

/** Pages of `plates` plates (copies already counted): one copy gives pagesPerCopy() pages, a grid fits perPage plates per page. */
export const pageCount = (plates: number, mode: PrintMode, nup: NUpGrid | null = null): number =>
  nup && nup.perPage > 0 && mode === 'single' ? Math.ceil(plates / nup.perPage) : plates * pagesPerCopy(mode);

/** Number of pages one copy of a plate produces. */
export const pagesPerCopy = (mode: PrintMode): number => (mode === 'double' || mode === 'duplex' ? 2 : 1);

/**
 * The pages of ONE copy, in print order. "2 trang (dán)": the same page twice. "2 mặt": front and back of one sheet.
 * The plate is centred on the page and bleed and crop marks are symmetric, so turning the back page by 180° (for a
 * printer that flips the sheet the other way) is the same page with the plate cell rotated: nothing moves.
 */
export function copySheets(plateW: number, plateH: number, mode: PrintMode, o: SheetOptions): Sheet[] {
  const front = computeSheet(plateW, plateH, mode, o);
  if (mode === 'duplex') return [front, { ...front, cells: front.cells.map((c) => ({ ...c, rotate: !!o.flipBack })) }];
  return Array.from({ length: pagesPerCopy(mode) }, () => front);
}

/**
 * "2 mặt": which edge the printer must flip the sheet on so the back reads the right way up when the plate is turned
 * around (left to right, like a page of a book). Landscape paper: the short edge; portrait: the long edge.
 * A back page turned by 180° needs the other edge.
 */
export function duplexEdge(paper: { w: number; h: number }, flipBack: boolean): 'short' | 'long' {
  const bookTurn = paper.w >= paper.h ? 'short' : 'long';
  return flipBack ? (bookTurn === 'short' ? 'long' : 'short') : bookTurn;
}
