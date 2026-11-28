import type { FontDef } from '../fonts';
import type { PlateLayout } from '../layout';
import { lineOutline, placeText, type MeasureFont } from '../pdf/text';
import { computeSheet, sheetMargin, type Seg, type SheetOptions } from '../sheet';
import type { PrintMode } from '../types';

/**
 * One plate (or one folded sheet) as a standalone SVG file, in millimetres (width / height carry the unit, the viewBox
 * is in mm). Drawn from the same Sheet geometry as the print view and the PDF: the canvas is the trimmed sheet plus the
 * room the bleed / crop marks need. Text is real <text> (needs the font on the machine that opens the file) or, with
 * `faces`, filled paths taken from the font files (opens identically everywhere).
 */

const n = (v: number) => String(Math.round(v * 1000) / 1000);
const HAIR = 0.5 * (25.4 / 72); // 0.5 pt in mm, like the PDF marks

export const xmlEscape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** font-family for a SVG that is opened elsewhere: the real family names, never the internal id of an uploaded font. */
export function svgFontFamily(font: FontDef): string {
  return font.custom ? `'${font.label.replace(/'/g, '')}', sans-serif` : font.family;
}

export interface SvgResult {
  svg: string;
  /** canvas size in mm */
  w: number;
  h: number;
}

export function plateSvg(layout: PlateLayout, mode: PrintMode, options: SheetOptions, faces?: MeasureFont[]): SvgResult {
  const sheet = computeSheet(layout.w, layout.h, mode, options);
  const m = sheetMargin(mode, options);
  const vx = sheet.trim.x - m;
  const vy = sheet.trim.y - m;
  const w = sheet.trim.w + 2 * m;
  const h = sheet.trim.h + 2 * m;
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${n(w)}mm" height="${n(h)}mm" viewBox="${n(vx)} ${n(vy)} ${n(w)} ${n(h)}">`);

  const line = (s: Seg, color: string, width: number, dash?: string) =>
    out.push(`<line x1="${n(s.x1)}" y1="${n(s.y1)}" x2="${n(s.x2)}" y2="${n(s.y2)}" stroke="${color}" stroke-width="${n(width)}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`);

  if (sheet.bleed) out.push(`<rect x="${n(sheet.bleed.x)}" y="${n(sheet.bleed.y)}" width="${n(sheet.bleed.w)}" height="${n(sheet.bleed.h)}" fill="${layout.bg}"/>`);

  for (const c of sheet.cells) {
    const cx = c.x + c.w / 2;
    const cy = c.y + c.h / 2;
    const half = layout.border / 2;
    out.push(c.rotate ? `<g transform="rotate(180 ${n(cx)} ${n(cy)})">` : '<g>');
    out.push(`<rect x="${n(c.x)}" y="${n(c.y)}" width="${n(c.w)}" height="${n(c.h)}" fill="${layout.bg}"/>`);
    out.push(
      `<rect x="${n(c.x + layout.inset + half)}" y="${n(c.y + layout.inset + half)}" width="${n(c.w - 2 * layout.inset - layout.border)}" height="${n(c.h - 2 * layout.inset - layout.border)}" fill="none" stroke="${layout.frameColor}" stroke-width="${n(layout.border)}"/>`,
    );
    for (const l of layout.lines) {
      if (l.placeholder) continue; // hints are for the screen only
      const baseline = c.y + l.baseline;
      if (faces) {
        const { width } = placeText(l.text, faces, l.fontSize);
        const d = lineOutline(l.text, faces, l.fontSize, cx - width / 2, baseline);
        if (d) out.push(`<path d="${d}" fill="${layout.textColor}"/>`);
      } else {
        out.push(
          `<text x="${n(cx)}" y="${n(baseline)}" text-anchor="middle" fill="${layout.textColor}" font-family="${xmlEscape(svgFontFamily(layout.font))}" font-weight="${layout.font.weight}" font-size="${n(l.fontSize)}" style="font-kerning:normal;font-variant-ligatures:none">${xmlEscape(l.text)}</text>`,
        );
      }
    }
    out.push('</g>');
  }

  if (sheet.foldLine) line(sheet.foldLine, '#FFFFFF', 0.5, '3 2');
  for (const t of sheet.foldTicks) line(t, '#000000', HAIR);
  for (const k of sheet.cropMarks) line(k, '#000000', HAIR);
  out.push('</svg>');
  return { svg: out.join('\n') + '\n', w, h };
}
