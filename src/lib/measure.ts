import { useEffect, useMemo, useState } from 'react';
import { getFont, type FontDef } from './fonts';
import { computeLayout, estimateMeasurer, type PlateLayout, type TextMeasurer } from './layout';
import type { PlateContent, PlateStyle } from './types';
import { useStore } from '../store';

/**
 * Real text measurement through a 2D canvas, using the exact font the preview draws with.
 * Phase 3 decides whether the PDF exporter can use these same numbers or needs glyph advances read from the font
 * file (fontkit); the preview and the PDF must end up with one measurement (see docs/PLAN.md, Phase 3 spike).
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

/** Resolves when the font and the glyph subsets `texts` need are loaded (never rejects). */
export const loadFont = (fontId: string, texts: string[]): Promise<void> => {
  const key = texts.join(' ');
  return document.fonts
    .load(fontSpec(getFont(fontId)), `${key} ${upperVi(key)}`)
    .catch(() => undefined)
    .then(() => undefined);
};

/**
 * Loads the font (with the glyph subsets needed for `texts`). `version` changes when loading finishes, so layouts
 * measured with a fallback font get recomputed; `ready` is false until the chosen font has loaded once, so the
 * preview can stay hidden instead of jumping when the real font arrives.
 */
export function useFontsReady(fontId: string, texts: string[]): { version: number; ready: boolean } {
  const [state, setState] = useState({ version: 0, loadedFont: '' });
  const key = texts.join('\n');
  useEffect(() => {
    let alive = true;
    const spec = fontSpec(getFont(fontId));
    const sample = `${key}\n${upperVi(key)}`;
    document.fonts
      .load(spec, sample)
      .catch(() => undefined)
      .then(() => alive && setState((s) => ({ version: s.version + 1, loadedFont: fontId })));
    return () => {
      alive = false;
    };
  }, [fontId, key]);
  return { version: state.version, ready: state.loadedFont === fontId };
}

/** Layout of one plate, measured with the real font. */
export function useLayoutState(style: PlateStyle, content: PlateContent): { layout: PlateLayout; ready: boolean } {
  const { version, ready } = useFontsReady(style.fontId, [content.rank, content.name, content.role, content.single]);
  // the palette colours the manager adjusted are read by computeLayout, so a change must recompute the layout
  const palettes = useStore((s) => s.paletteOverrides);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const layout = useMemo(() => computeLayout(style, content, canvasMeasurer), [style, content, version, palettes]);
  return { layout, ready };
}

export const useLayout = (style: PlateStyle, content: PlateContent): PlateLayout => useLayoutState(style, content).layout;
