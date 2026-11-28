import { getFont, type FontDef } from './fonts';
import { missingGlyphs } from './glyphs';
import { paletteOf, usesFreeColors } from './palettes';
import { plateSizeMm } from './size';
import type { FitNote, PlateContent, PlateStyle } from './types';

/**
 * Single source of truth for plate geometry. Everything is in MILLIMETRES.
 * The SVG preview renders this; the PDF / SVG / PNG exporters (Phase 3+) must render the same object.
 */

export interface TextMeasurer {
  /** Width of `text` set in `font`, expressed in em (multiply by font size to get mm). */
  widthEm(text: string, font: FontDef): number;
}

/** Rough estimate (average glyph width per font); only used by unit tests and when canvas measurement is unavailable. */
export const estimateMeasurer: TextMeasurer = {
  widthEm: (text, font) => Math.max([...text].length, 3) * font.k,
};

export interface PositionedLine {
  field: 'rank' | 'name' | 'role' | 'single';
  text: string;
  /** true when the field is empty and `text` is only a hint ("HỌ VÀ TÊN"). Previews draw it faded; exporters must NOT draw it. */
  placeholder?: boolean;
  /** mm */
  fontSize: number;
  /** vertical centre of the line box, mm from the top of the plate */
  cy: number;
  /** baseline of the text, mm from the top of the plate: the capitals are centred on cy. Every renderer draws on this baseline. */
  baseline: number;
}

export interface PlateLayout {
  w: number;
  h: number;
  /** distance from plate edge to the outer edge of the frame */
  inset: number;
  /** frame stroke width */
  border: number;
  bg: string;
  textColor: string;
  frameColor: string;
  font: FontDef;
  lines: PositionedLine[];
  notes: FitNote[];
  /** characters of the drawn text that the font cannot draw (also reported in `notes`) */
  missing: string[];
}

export const LINE_HEIGHT = 1.2;
const FILL = 0.8; // text may use 80% of the plate width
const WRAP_BELOW = 0.6; // shrink ratio under which the role wraps to 2 lines
const BASE = { rank: 0.13, name: 0.3, role: 0.115, single: 0.34 } as const;

const upperVi = (s: string) => s.toLocaleUpperCase('vi');

const PLACEHOLDER = { rank: 'CẤP BẬC', name: 'HỌ VÀ TÊN', role: 'CHỨC VỤ', single: 'NỘI DUNG' } as const;
const FIELD_LABEL = { rank: 'cấp bậc', name: 'họ và tên', role: 'chức vụ', single: 'nội dung' } as const;

/** Split at the space closest to the middle so both halves are of similar length. */
export function splitBalanced(text: string): string[] {
  const words = text.trim().split(/\s+/);
  if (words.length < 2) return [text];
  let best = 1;
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ').length;
    const b = words.slice(i).join(' ').length;
    if (Math.abs(a - b) < bestDiff) {
      bestDiff = Math.abs(a - b);
      best = i;
    }
  }
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
}

interface Fit {
  fontSize: number;
  rows: string[];
  placeholder: boolean;
  /** characters of this field the font cannot draw */
  missing: string[];
}

function fitLine(
  field: FitNote['field'],
  label: string,
  text: string,
  base: number,
  canWrap: boolean,
  plateW: number,
  font: FontDef,
  autofit: boolean,
  m: TextMeasurer,
  notes: FitNote[],
): Fit {
  const placeholder = !text.trim();
  if (placeholder) {
    text = PLACEHOLDER[field];
    notes.push({ field, level: 'warn', kind: 'empty', text: `Chưa nhập ${FIELD_LABEL[field]}` });
  }
  const missing = placeholder ? [] : missingGlyphs(text, font.glyphs);
  const done = (fontSize: number, rows: string[]): Fit => ({ fontSize, rows, placeholder, missing });
  const avail = plateW * FILL;
  const ratio = Math.min(1, avail / m.widthEm(text, font) / base);
  if (!autofit) {
    if (ratio < 1) notes.push({ field, level: 'err', kind: 'overflow', text: `${label} tràn khung` });
    return done(base, [text]);
  }
  if (canWrap && ratio < WRAP_BELOW) {
    const rows = splitBalanced(text);
    const widest = Math.max(...rows.map((r) => m.widthEm(r, font)));
    const fontSize = Math.min(base * 0.8, avail / widest);
    notes.push({ field, level: 'warn', kind: 'wrap', text: `${label} xuống 2 dòng` });
    return done(fontSize, rows);
  }
  if (ratio < 0.97) notes.push({ field, level: 'warn', kind: 'shrink', ratio, text: `${label} co còn ${Math.round(ratio * 100)}%` });
  return done(base * ratio, [text]);
}

export function computeLayout(style: PlateStyle, content: PlateContent, measurer: TextMeasurer = estimateMeasurer): PlateLayout {
  const { w, h } = plateSizeMm(style);
  const font = getFont(style.fontId);
  const free = usesFreeColors(style);
  const pal = paletteOf(style);
  const bg = free ? style.bgColor : pal.bg;
  const textColor = free ? style.textColor : pal.fg;
  const frameColor = free ? (style.frameLinked ? style.textColor : style.frameColor) : textColor;

  // NFC: Excel / Mac text may arrive with separate tone marks; the font and the glyph check expect composed letters
  const T = (s: string) => (style.upper ? upperVi(s || '') : s || '').normalize('NFC');
  const notes: FitNote[] = [];

  const blocks: { field: PositionedLine['field']; fit: Fit }[] = [];
  if (style.lines === 3) {
    blocks.push({ field: 'rank', fit: fitLine('rank', 'Cấp bậc', T(content.rank), h * BASE.rank, false, w, font, style.autofit, measurer, notes) });
    blocks.push({ field: 'name', fit: fitLine('name', 'Tên', T(content.name), h * BASE.name, false, w, font, style.autofit, measurer, notes) });
    blocks.push({ field: 'role', fit: fitLine('role', 'Chức vụ', T(content.role), h * BASE.role, true, w, font, style.autofit, measurer, notes) });
  } else {
    blocks.push({ field: 'single', fit: fitLine('single', 'Nội dung', T(content.single), h * BASE.single, false, w, font, style.autofit, measurer, notes) });
  }
  const missing = [...new Set(blocks.flatMap((b) => b.fit.missing))];
  if (missing.length) {
    const first = blocks.find((b) => b.fit.missing.length)!.field;
    notes.push({ field: first, level: 'err', kind: 'glyph', text: `Font ${font.short} thiếu chữ: ${missing.slice(0, 12).join(' ')}${missing.length > 12 ? ' ...' : ''}` });
  }
  if (!notes.length) notes.push({ field: 'name', level: 'ok', text: 'Chữ vừa khung, giữ cỡ chuẩn' });

  // stack the blocks, centred vertically in the plate
  const gap = h * 0.03;
  const heights = blocks.map((b) => b.fit.rows.length * b.fit.fontSize * LINE_HEIGHT);
  const total = heights.reduce((a, b) => a + b, 0) + gap * (blocks.length - 1);
  let y = (h - total) / 2;
  const lines: PositionedLine[] = [];
  blocks.forEach((b, i) => {
    b.fit.rows.forEach((row, r) => {
      const cy = y + b.fit.fontSize * LINE_HEIGHT * (r + 0.5);
      lines.push({ field: b.field, text: row, placeholder: b.fit.placeholder || undefined, fontSize: b.fit.fontSize, cy, baseline: cy + (font.capHeight / 2) * b.fit.fontSize });
    });
    y += heights[i] + gap;
  });

  return {
    w,
    h,
    inset: h * 0.045,
    border: Math.max(0.6, h * 0.014),
    bg,
    textColor,
    frameColor,
    font,
    lines,
    notes,
    missing,
  };
}

/** A person is missing data when a field needed by the current line mode is blank. */
export function missingField(style: Pick<PlateStyle, 'lines'>, c: PlateContent): string | null {
  if (style.lines === 1) return c.single.trim() ? null : 'nội dung';
  if (!c.rank.trim()) return 'cấp bậc';
  if (!c.name.trim()) return 'họ tên';
  if (!c.role.trim()) return 'chức vụ';
  return null;
}
