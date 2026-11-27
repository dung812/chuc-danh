import { useEffect, useMemo, useState } from 'react';
import { getFont, type FontDef } from './fonts';
import { computeLayout, estimateMeasurer, type PlateLayout, type TextMeasurer } from './layout';
import type { PlateContent, PlateStyle } from './types';

/**
 * Real text measurement through a 2D canvas, using the exact font the preview draws with.
 * Phase 2 replaces this with glyph advances read from the font file (fontkit / opentype.js) so that
 * the PDF exporter and the preview share one measurement even for uploaded fonts.
 */
let ctx: CanvasRenderingContext2D | null | undefined;
const getCtx = () => {
  if (ctx === undefined) {
    try {
      ctx = document.createElement('canvas').getContext('2d');
    } catch {
      ctx = null;
    }
  }
  return ctx;
};

const fontSpec = (f: FontDef) => `${f.weight} 100px ${f.family}`;

export const canvasMeasurer: TextMeasurer = {
  widthEm(text, font) {
    const c = getCtx();
    if (!c) return estimateMeasurer.widthEm(text, font);
    c.font = fontSpec(font);
    return Math.max(c.measureText(text).width / 100, 0.01);
  },
};

const upperVi = (s: string) => s.toLocaleUpperCase('vi');

/**
 * Loads the font (with the glyph subsets needed for `texts`) and returns a counter that changes when loading
 * finishes, so layouts measured with a fallback font get recomputed.
 */
export function useFontsReady(fontId: string, texts: string[]): number {
  const [version, setVersion] = useState(0);
  const key = texts.join('\n');
  useEffect(() => {
    let alive = true;
    const spec = fontSpec(getFont(fontId));
    const sample = `${key}\n${upperVi(key)}`;
    document.fonts
      .load(spec, sample)
      .catch(() => undefined)
      .then(() => alive && setVersion((v) => v + 1));
    return () => {
      alive = false;
    };
  }, [fontId, key]);
  return version;
}

/** Layout of one plate, measured with the real font. */
export function useLayout(style: PlateStyle, content: PlateContent): PlateLayout {
  const v = useFontsReady(style.fontId, [content.rank, content.name, content.role, content.single]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => computeLayout(style, content, canvasMeasurer), [style, content, v]);
}
