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

/** An area painted in the background colour of the plate in `cell` (bleed). */
export interface Bleed extends Rect {
  cell: number;
}

export interface Sheet {
  paper: Paper;
  pageW: number;
  pageH: number;
  /** the trimmed sheet: one plate, or two plates stacked when folding */
  trim: Rect;
  /** trim grown by the bleed, or null */
  bleed: Rect | null;
  /** every bleed area to paint: the one above, or one per plate (per folded card) when several share the sheet */
  bleeds: Bleed[];
  cells: SheetCell[];
  cropMarks: Seg[];
  /** dashed line across the plates at the fold (one per folded card) */
  foldLines: Seg[];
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

  const cells: SheetCell[] = fold ? foldCells(trim.x, trim.y, plateW, plateH) : [{ x: trim.x, y: trim.y, w: plateW, h: plateH, rotate: false }];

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

  const foldLines: Seg[] = [];
  const foldTicks: Seg[] = [];
  if (fold && o.foldLine) {
    const y = trim.y + plateH;
    foldLines.push({ x1: trim.x, y1: y, x2: trim.x + trim.w, y2: y });
    foldTicks.push(...ticksAt(trim.x, trim.x + trim.w, y));
  }

  return { paper, pageW: paper.w, pageH: paper.h, trim, bleed, bleeds: bleed ? [{ ...bleed, cell: 0 }] : [], cells, cropMarks, foldLines, foldTicks };
}

/** The two short ticks left of `left` and right of `right` at the height of a fold. */
const ticksAt = (left: number, right: number, y: number): Seg[] => [
  { x1: left - FOLD_TICK_GAP_MM - FOLD_TICK_MM, y1: y, x2: left - FOLD_TICK_GAP_MM, y2: y },
  { x1: right + FOLD_TICK_GAP_MM, y1: y, x2: right + FOLD_TICK_GAP_MM + FOLD_TICK_MM, y2: y },
];

/** The two plates of a folded card stacked in a cell of plateW x 2·plateH: the top one turned by 180°. */
function foldCells(x: number, y: number, plateW: number, plateH: number): SheetCell[] {
  return [
    { x, y, w: plateW, h: plateH, rotate: true },
    { x, y: y + plateH, w: plateW, h: plateH, rotate: false },
  ];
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
  /** plates per sheet (folded cards when `fold`) */
  perPage: number;
  /** space between two plates, mm */
  gap: number;
  /** top-left corner of the first plate */
  x0: number;
  y0: number;
  /** "Gập đôi": each cell of the grid is a folded card, plateW x 2·plateH (top half turned by 180°) */
  fold: boolean;
}

/** Print modes that can put several plates on one sheet: 1 mặt, and gập đôi (each plate is a card of two halves). */
export const nupSupports = (mode: PrintMode): boolean => mode === 'single' || mode === 'fold';

/** Blank space around the plates: room for the marks (fold ticks included), never less than what most printers cannot reach. */
export const nupMargin = (o: SheetOptions, mode: PrintMode = 'single'): number =>
  Math.max(o.crop ? 8 : 5, mode === 'fold' && o.foldLine ? FOLD_TICK_MM + FOLD_TICK_GAP_MM + 0.5 : 0);
/** Space between plates: the bleed of both sides plus a little, or room for the marks. */
export const nupGap = (o: SheetOptions): number => (o.bleed ? 2 * BLEED_MM + 2 : o.crop ? 6 : 4);

/**
 * The sheet of the chosen size (A4 or A3, whichever way up fits more plates; landscape on a tie). perPage is 0 when
 * not even one fits. "Gập đôi": the grid holds folded cards (plateW x 2·plateH).
 */
export function nupGrid(plateW: number, plateH: number, name: 'A4' | 'A3', o: SheetOptions, mode: PrintMode = 'single'): NUpGrid {
  const fold = mode === 'fold';
  const unitH = fold ? 2 * plateH : plateH;
  const m = nupMargin(o, mode);
  const gap = nupGap(o);
  let best: NUpGrid | null = null;
  for (const landscape of [true, false]) {
    const paper = standardPaper(name, landscape);
    const cols = Math.max(0, Math.floor((paper.w - 2 * m + gap) / (plateW + gap)));
    const rows = Math.max(0, Math.floor((paper.h - 2 * m + gap) / (unitH + gap)));
    const used = { w: cols * plateW + (cols - 1) * gap, h: rows * unitH + (rows - 1) * gap };
    const g: NUpGrid = { paper, cols, rows, perPage: cols * rows, gap, x0: (paper.w - used.w) / 2, y0: (paper.h - used.h) / 2, fold };
    if (!best || g.perPage > best.perPage) best = g;
  }
  return best!;
}

/**
 * One sheet of a grid with its first `count` plates (the last sheet of a job is often not full). With a fold grid each
 * plate is a folded card: two cells (top one turned), one bleed, crop marks around the card, a fold line across it
 * and, when asked, ticks in the margin left and right of every row.
 */
export function nupSheet(plateW: number, plateH: number, grid: NUpGrid, count: number, o: SheetOptions): Sheet {
  const unitH = grid.fold ? 2 * plateH : plateH;
  const units: Rect[] = [];
  for (let i = 0; i < Math.min(count, grid.perPage); i++) {
    units.push({ x: grid.x0 + (i % grid.cols) * (plateW + grid.gap), y: grid.y0 + Math.floor(i / grid.cols) * (unitH + grid.gap), w: plateW, h: unitH });
  }
  const per = grid.fold ? 2 : 1;
  const cells: SheetCell[] = units.flatMap((u) => (grid.fold ? foldCells(u.x, u.y, plateW, plateH) : [{ ...u, rotate: false }]));
  const bleeds: Bleed[] = o.bleed ? units.map((u, i) => ({ x: u.x - BLEED_MM, y: u.y - BLEED_MM, w: u.w + 2 * BLEED_MM, h: u.h + 2 * BLEED_MM, cell: i * per })) : [];
  const cropMarks: Seg[] = [];
  if (o.crop) {
    for (const c of units) {
      for (const [cx, sx] of [[c.x, -1], [c.x + c.w, 1]] as const) {
        for (const [cy, sy] of [[c.y, -1], [c.y + c.h, 1]] as const) {
          cropMarks.push({ x1: cx + sx * NUP_CROP_OFFSET_MM, y1: cy, x2: cx + sx * (NUP_CROP_OFFSET_MM + NUP_CROP_LENGTH_MM), y2: cy });
          cropMarks.push({ x1: cx, y1: cy + sy * NUP_CROP_OFFSET_MM, x2: cx, y2: cy + sy * (NUP_CROP_OFFSET_MM + NUP_CROP_LENGTH_MM) });
        }
      }
    }
  }
  const foldLines: Seg[] = [];
  const foldTicks: Seg[] = [];
  if (grid.fold && o.foldLine && units.length) {
    for (const u of units) foldLines.push({ x1: u.x, y1: u.y + plateH, x2: u.x + u.w, y2: u.y + plateH });
    // every card of a row folds at the same height: ticks only in the outer margin, where they cannot touch a plate
    const right = grid.x0 + grid.cols * plateW + (grid.cols - 1) * grid.gap;
    for (const y of new Set(units.map((u) => u.y + plateH))) foldTicks.push(...ticksAt(grid.x0, right, y));
  }
  const last = units[units.length - 1];
  const trim: Rect = units.length ? { x: grid.x0, y: grid.y0, w: grid.cols * plateW + (grid.cols - 1) * grid.gap, h: last.y + unitH - grid.y0 } : { x: 0, y: 0, w: 0, h: 0 };
  return { paper: grid.paper, pageW: grid.paper.w, pageH: grid.paper.h, trim, bleed: null, bleeds, cells, cropMarks, foldLines, foldTicks };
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
 * Without `nup`: each copy gives pagesPerCopy() pages (front and back for "2 mặt"). With `nup` (1 mặt or gập đôi):
 * the plates (folded cards) of all copies fill the grid sheet after sheet, in list order.
 */
export function planPages(items: PlanItem[], mode: PrintMode, o: SheetOptions, nup: NUpGrid | null = null): PlannedPage[] {
  const pages: PlannedPage[] = [];
  if (useGrid(mode, nup)) {
    const plates = items.flatMap((it) => Array.from({ length: Math.max(1, Math.floor(it.copies)) }, () => it.layout));
    const full = plates.length ? nupSheet(plates[0].w, plates[0].h, nup, nup.perPage, o) : null;
    for (let i = 0; i < plates.length; i += nup.perPage) {
      const chunk = plates.slice(i, i + nup.perPage);
      const sheet = chunk.length === nup.perPage && full ? full : nupSheet(chunk[0].w, chunk[0].h, nup, chunk.length, o);
      // a folded card has two cells, both showing its plate
      pages.push({ sheet, layouts: nup.fold ? chunk.flatMap((l) => [l, l]) : chunk });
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

/** A grid is used only for the mode it was made for (1 mặt or gập đôi); otherwise it is ignored. */
const useGrid = (mode: PrintMode, nup: NUpGrid | null): nup is NUpGrid => !!nup && nup.perPage > 0 && nupSupports(mode) && nup.fold === (mode === 'fold');

/** Pages of `plates` plates (copies already counted): one copy gives pagesPerCopy() pages, a grid fits perPage plates per page. */
export const pageCount = (plates: number, mode: PrintMode, nup: NUpGrid | null = null): number =>
  useGrid(mode, nup) ? Math.ceil(plates / nup.perPage) : plates * pagesPerCopy(mode);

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
