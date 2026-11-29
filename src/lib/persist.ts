import { defaultBack, defaultContent, defaultStyle } from './defaults';
import { MAX_SAVED_SIZES, MAX_MM, MIN_MM, type SavedSize } from './size';
import { HEX } from './color';
import type { PaletteOverrides } from './palettes';
import { addRecent } from './suggest';
import { DEFAULT_TEMPLATES, MAX_TEMPLATES, normalizeTemplate } from './templates';
import type { PlateContent, PlateStyle } from './types';

/**
 * What is remembered between visits (localStorage, this browser only). Everything read back is validated:
 * a corrupt, old or hand-edited value falls back to the default instead of crashing the app.
 * Uploaded fonts live in IndexedDB (customFonts.ts), not here.
 */
export const STORAGE_KEY = 'chuc-danh:v1';
/** Bump when the shape changes and extend `migrate`. */
export const STORAGE_VERSION = 5; // 2: added paletteOverrides; 3: paletteId may be 'custom' (free colours on a Mica plate); 4: mode 'duplex' + style.flipBack; 5: recentRoles, backContent, style.backSame

export interface PersistedState {
  style: PlateStyle;
  content: PlateContent;
  /** the "Mặt sau" boxes of the "2 mặt" mode */
  backContent: PlateContent;
  savedSizes: SavedSize[];
  quickTemplates: string[];
  paletteOverrides: PaletteOverrides;
  /** posts the user typed before, offered again in the "Chức vụ" box */
  recentRoles: string[];
}

export const defaultPersisted = (): PersistedState => ({
  style: { ...defaultStyle },
  content: { ...defaultContent },
  backContent: { ...defaultBack },
  savedSizes: [],
  quickTemplates: [...DEFAULT_TEMPLATES],
  paletteOverrides: {},
  recentRoles: [],
});

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const oneOf = <T extends string | number>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
const str = (v: unknown, fallback: string, max: number) => (typeof v === 'string' ? v.slice(0, max) : fallback);
const hex = (v: unknown, fallback: string) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : fallback);

export function sanitizeStyle(raw: unknown): PlateStyle {
  const d = defaultStyle;
  const r = isObj(raw) ? raw : {};
  return {
    type: oneOf(r.type, ['mica', 'bronze'], d.type),
    lines: oneOf(r.lines, [1, 3], d.lines),
    mode: oneOf(r.mode, ['single', 'fold', 'double', 'duplex'], d.mode),
    flipBack: bool(r.flipBack, d.flipBack),
    backSame: bool(r.backSame, d.backSame),
    // an unknown font id is kept here and resolved after the uploaded fonts are loaded (getFont falls back to the default)
    fontId: typeof r.fontId === 'string' && r.fontId.length <= 60 ? r.fontId : d.fontId,
    paletteId: oneOf(r.paletteId, ['std', 'blue', 'green', 'custom'], d.paletteId),
    presetId: oneOf(r.presetId, ['L', 'S', 'custom'], d.presetId),
    customW: str(r.customW, d.customW, 12),
    customH: str(r.customH, d.customH, 12),
    upper: bool(r.upper, d.upper),
    autofit: bool(r.autofit, d.autofit),
    textColor: hex(r.textColor, d.textColor),
    frameColor: hex(r.frameColor, d.frameColor),
    bgColor: hex(r.bgColor, d.bgColor),
    frameLinked: bool(r.frameLinked, d.frameLinked),
  };
}

export function sanitizeContent(raw: unknown): PlateContent {
  const d = defaultContent;
  const r = isObj(raw) ? raw : {};
  return { rank: str(r.rank, d.rank, 200), name: str(r.name, d.name, 200), role: str(r.role, d.role, 200), single: str(r.single, d.single, 200) };
}

export function sanitizeBack(raw: unknown): PlateContent {
  const r = isObj(raw) ? raw : {};
  return { rank: str(r.rank, '', 200), name: str(r.name, '', 200), role: str(r.role, '', 200), single: str(r.single, '', 200) };
}

export function sanitizeSizes(raw: unknown): SavedSize[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedSize[] = [];
  for (const x of raw) {
    if (!isObj(x) || typeof x.id !== 'string' || typeof x.name !== 'string') continue;
    const { w, h } = x;
    if (typeof w !== 'number' || typeof h !== 'number' || !(w >= MIN_MM && w <= MAX_MM) || !(h >= MIN_MM && h <= MAX_MM)) continue;
    if (out.some((o) => o.id === x.id)) continue;
    out.push({ id: x.id.slice(0, 40), name: x.name.slice(0, 40), w, h });
    if (out.length >= MAX_SAVED_SIZES) break;
  }
  return out;
}

export function sanitizeTemplates(raw: unknown): string[] {
  // missing / not a list -> built-in list; a list the user emptied on purpose stays empty
  if (!Array.isArray(raw)) return [...DEFAULT_TEMPLATES];
  const out: string[] = [];
  for (const x of raw) {
    if (typeof x !== 'string') continue;
    const t = normalizeTemplate(x);
    if (t && !out.includes(t)) out.push(t);
    if (out.length >= MAX_TEMPLATES) break;
  }
  return out;
}

export function sanitizeOverrides(raw: unknown): PaletteOverrides {
  const out: PaletteOverrides = {};
  if (!isObj(raw)) return out;
  for (const id of ['std', 'blue', 'green'] as const) {
    const v = raw[id];
    if (isObj(v) && typeof v.bg === 'string' && typeof v.fg === 'string' && HEX.test(v.bg) && HEX.test(v.fg)) out[id] = { bg: v.bg.toUpperCase(), fg: v.fg.toUpperCase() };
  }
  return out;
}

export function sanitizeRecent(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  let out: string[] = [];
  // oldest first, so the newest ends up on top
  for (const x of [...raw].reverse()) if (typeof x === 'string') out = addRecent(out, x);
  return out;
}

/** Turns anything read from storage into a valid state. */
export function sanitize(raw: unknown): PersistedState {
  const r = isObj(raw) ? raw : {};
  return {
    style: sanitizeStyle(r.style),
    content: sanitizeContent(r.content),
    backContent: sanitizeBack(r.backContent),
    savedSizes: sanitizeSizes(r.savedSizes),
    quickTemplates: sanitizeTemplates(r.quickTemplates),
    paletteOverrides: sanitizeOverrides(r.paletteOverrides),
    recentRoles: sanitizeRecent(r.recentRoles),
  };
}

/** Upgrades data saved by an older version. 1 -> 2 only adds the (empty) paletteOverrides, 2 -> 3 only allows a new paletteId value, 3 -> 4 a new mode and flipBack (default false), 4 -> 5 recentRoles, backContent (default empty) and backSame (default true): `sanitize` handles all of them. */
export function migrate(persisted: unknown, _fromVersion: number): PersistedState {
  return sanitize(persisted);
}
