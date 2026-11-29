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
/** Strict: digits with an optional decimal comma or dot ("12,5", "24"). Anything else ("24 cm", "abc", "") is NaN. */
export const parseCm = (t: string): number => (/^\d+([.,]\d+)?$/.test(String(t).trim()) ? parseFloat(String(t).trim().replace(',', '.')) : NaN);

export const MIN_MM = 20;
export const MAX_MM = 1200;
const clamp = (v: number) => Math.min(MAX_MM, Math.max(MIN_MM, v));

export type CmCheck = { ok: true; mm: number } | { ok: false; message: string };

/** Validates one size box (cm as typed). Used for inline error messages and before saving a size. */
export function checkCmInput(text: string): CmCheck {
  if (!text.trim()) return { ok: false, message: 'Nhập số đo (cm).' };
  const cm = parseCm(text);
  if (!Number.isFinite(cm)) return { ok: false, message: 'Chỉ nhập số, ví dụ 24 hoặc 12,5.' };
  const mm = Math.round(cm * 100) / 10;
  if (mm < MIN_MM || mm > MAX_MM) return { ok: false, message: `Nhập từ ${MIN_MM / 10} đến ${MAX_MM / 10} cm.` };
  return { ok: true, mm };
}

export interface SavedSize {
  id: string;
  name: string;
  /** mm */
  w: number;
  h: number;
}

export const defaultSizeName = (w: number, h: number) => `${cmText(w)} × ${cmText(h)} cm`;
export const MAX_SAVED_SIZES = 30;

/** Adds a named size. Returns the unchanged list and a reason when the size is a duplicate or the list is full. */
export function addSavedSize(
  list: SavedSize[],
  name: string,
  w: number,
  h: number,
  newId: () => string = () => Math.random().toString(36).slice(2, 10),
): { list: SavedSize[]; added?: SavedSize; reason?: 'duplicate' | 'full' } {
  const isPreset = PRESETS.some((p) => p.id !== 'custom' && p.w === w && p.h === h);
  if (isPreset || list.some((x) => x.w === w && x.h === h)) return { list, reason: 'duplicate' };
  if (list.length >= MAX_SAVED_SIZES) return { list, reason: 'full' };
  const added: SavedSize = { id: newId(), name: name.trim().slice(0, 40) || defaultSizeName(w, h), w, h };
  return { list: [...list, added], added };
}

export const removeSavedSize = (list: SavedSize[], id: string): SavedSize[] => list.filter((x) => x.id !== id);

/** Plate size in mm for the current style. */
export function plateSizeMm(style: Pick<PlateStyle, 'presetId' | 'customW' | 'customH'>): { w: number; h: number } {
  if (style.presetId === 'custom') {
    const w = parseCm(style.customW);
    const h = parseCm(style.customH);
    // round to 0.1 mm so 12.3 cm is exactly 123 mm (floating point would give 123.00000000000001)
    return { w: clamp(Math.round((Number.isFinite(w) ? w : 24) * 100) / 10), h: clamp(Math.round((Number.isFinite(h) ? h : 12.5) * 100) / 10) };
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
  /** page size in mm (for a plate bigger than A3: just the content plus margins) */
  w: number;
  h: number;
}

const SHEETS: { name: string; w: number; h: number; orient: 'dọc' | 'ngang' }[] = [
  { name: 'A5', w: 148, h: 210, orient: 'dọc' },
  { name: 'A4', w: 210, h: 297, orient: 'dọc' },
  { name: 'A4', w: 297, h: 210, orient: 'ngang' },
  { name: 'A3', w: 297, h: 420, orient: 'dọc' },
  { name: 'A3', w: 420, h: 297, orient: 'ngang' },
];

const paperOfSheet = (s: (typeof SHEETS)[number]): Paper => ({ label: `${s.name} ${s.orient} (${s.w} × ${s.h})`, short: `${s.name} ${s.orient}`, needsA3: s.name === 'A3', tooBig: false, w: s.w, h: s.h });

/** A4 or A3, landscape or portrait. */
export const standardPaper = (name: 'A4' | 'A3', landscape: boolean): Paper => paperOfSheet(SHEETS.find((s) => s.name === name && (s.orient === 'ngang') === landscape)!);

/** Smallest standard sheet that holds the plate (fold mode needs W x 2H). Same rules as the design. */
export function choosePaper(w: number, h: number, mode: PrintMode, margin = 0): Paper {
  const fold = mode === 'fold';
  const totalH = fold ? 2 * h : h;
  // `margin` (mm, each side) keeps room for bleed, crop marks and the fold ticks
  const fits = (a: number, b: number) => w + 2 * margin <= a && totalH + 2 * margin <= b;
  // single / double-page: prefer A4 landscape first (design order); fold: A5, A4 portrait, A4 landscape, A3...
  const order = fold ? [0, 1, 2, 3, 4] : [2, 1, 3, 4];
  for (const i of order) {
    const s = SHEETS[i];
    if (fits(s.w, s.h)) {
      return paperOfSheet(s);
    }
  }
  return { label: 'lớn hơn A3, cần in khổ lớn', short: 'khổ lớn', needsA3: false, tooBig: true, w: Math.ceil(w + 2 * margin), h: Math.ceil(totalH + 2 * margin) };
}
