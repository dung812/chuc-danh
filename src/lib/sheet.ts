import { choosePaper, type Paper } from './size';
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

  return { paper, pageW: paper.w, pageH: paper.h, trim, bleed, cells, cropMarks, foldLine, foldTicks };
}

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
