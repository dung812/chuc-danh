import type { PlateStyle, PresetId, PrintMode } from './types';

export interface Preset {
  id: PresetId;
  label: string;
  /** mm */
  w: number;
  h: number;
}

export const PRESETS: Preset[] = [
  { id: 'L', label: 'Lớn · 24 × 12,5 cm', w: 240, h: 125 },
  { id: 'S', label: 'Nhỏ · 15 × 9 cm *', w: 150, h: 90 }, // * estimate, to be confirmed by the unit
  { id: 'custom', label: 'Tuỳ chỉnh', w: 0, h: 0 },
];

/** mm -> "24" / "12,5" (Vietnamese decimal comma) */
export const cmText = (mm: number): string => String(Math.round(mm) / 10).replace('.', ',');
export const parseCm = (t: string): number => parseFloat(String(t).replace(',', '.'));

const MIN_MM = 20;
const MAX_MM = 1200;
const clamp = (v: number) => Math.min(MAX_MM, Math.max(MIN_MM, v));

/** Plate size in mm for the current style. */
export function plateSizeMm(style: Pick<PlateStyle, 'presetId' | 'customW' | 'customH'>): { w: number; h: number } {
  if (style.presetId === 'custom') {
    const w = parseCm(style.customW);
    const h = parseCm(style.customH);
    return { w: clamp((Number.isFinite(w) ? w : 24) * 10), h: clamp((Number.isFinite(h) ? h : 12.5) * 10) };
  }
  const p = PRESETS.find((x) => x.id === style.presetId) ?? PRESETS[0];
  return { w: p.w, h: p.h };
}

export interface Paper {
  /** e.g. "A4 ngang (297 × 210)" */
  label: string;
  /** e.g. "A4 ngang" */
  short: string;
  needsA3: boolean;
  tooBig: boolean;
}

const SHEETS: { name: string; w: number; h: number; orient: 'dọc' | 'ngang' }[] = [
  { name: 'A5', w: 148, h: 210, orient: 'dọc' },
  { name: 'A4', w: 210, h: 297, orient: 'dọc' },
  { name: 'A4', w: 297, h: 210, orient: 'ngang' },
  { name: 'A3', w: 297, h: 420, orient: 'dọc' },
  { name: 'A3', w: 420, h: 297, orient: 'ngang' },
];

/** Smallest standard sheet that holds the plate (fold mode needs W x 2H). Same rules as the design. */
export function choosePaper(w: number, h: number, mode: PrintMode): Paper {
  const fold = mode === 'fold';
  const totalH = fold ? 2 * h : h;
  const fits = (a: number, b: number) => w <= a && totalH <= b;
  // single / double-page: prefer A4 landscape first (design order); fold: A5, A4 portrait, A4 landscape, A3...
  const order = fold ? [0, 1, 2, 3, 4] : [2, 1, 3, 4];
  for (const i of order) {
    const s = SHEETS[i];
    if (fits(s.w, s.h)) {
      return { label: `${s.name} ${s.orient} (${s.w} × ${s.h})`, short: `${s.name} ${s.orient}`, needsA3: s.name === 'A3', tooBig: false };
    }
  }
  return { label: 'lớn hơn A3, cần in khổ lớn', short: 'khổ lớn', needsA3: false, tooBig: true };
}
