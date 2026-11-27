import coverage from './fontCoverage.generated.json';
import { glyphSetFromRanges, type GlyphSet } from './glyphs';

export type FontGroup = 'Font của bạn' | 'Sans-serif' | 'Serif' | 'Chữ viết tay';

export interface FontDef {
  id: string;
  /** Name shown in the UI (the commercial font the unit knows). */
  label: string;
  /** Short name used in summaries. */
  short: string;
  group: FontGroup;
  /** CSS family of the free, self-hosted equivalent. */
  family: string;
  weight: number;
  /** Average glyph width in em for UPPERCASE text. Only used when canvas measurement is unavailable (unit tests). */
  k: number;
  isDefault?: boolean;
  /** Free equivalent actually used for rendering. */
  substitute: string;
  /** true when every precomposed Vietnamese letter exists in the font (bundled: scripts/check-vietnamese-glyphs.mjs; custom: read from the file). */
  vietnameseOk: boolean;
  /** Height of the capital letters in em. The layout centres the capitals of each line on the line's centre and stores the resulting baseline, so preview, print and PDF agree on every platform. */
  capHeight: number;
  /** Every character the font can draw. */
  glyphs?: GlyphSet;
  /** @fontsource package of a bundled font (its woff2 files are embedded in PDFs) */
  pkg?: string;
  /** Set for fonts the user added (uploaded file or installed on this computer). */
  custom?: CustomFontInfo;
}

export interface CustomFontInfo {
  source: 'upload' | 'local';
  fileName: string;
  /** false when the OS/2 fsType flags say the vendor forbids embedding the font in documents */
  embeddable: boolean;
  /** Vietnamese letters the font lacks (empty = fully usable) */
  missingVietnamese: string[];
}

type Cov = Record<string, { missingCount: number; ranges: string; pkg: string; metrics: { capHeight: number } }>;
const cov = coverage as Cov;
const vn = (id: string) => (cov[id] ? cov[id].missingCount === 0 : false);

const raw: Omit<FontDef, 'vietnameseOk' | 'glyphs' | 'capHeight' | 'pkg'>[] = [
  { id: 'sans', label: 'Sans-serif · đậm, hẹp', short: 'Sans-serif đậm', group: 'Sans-serif', family: "Anton, Impact, sans-serif", weight: 400, k: 0.5, isDefault: true, substitute: 'Anton' },
  { id: 'arial', label: 'Arial', short: 'Arial', group: 'Sans-serif', family: "Arimo, Arial, sans-serif", weight: 700, k: 0.72, substitute: 'Arimo' },
  { id: 'helv', label: 'Helvetica', short: 'Helvetica', group: 'Sans-serif', family: "Inter, Helvetica, sans-serif", weight: 700, k: 0.74, substitute: 'Inter' },
  { id: 'calibri', label: 'Calibri', short: 'Calibri', group: 'Sans-serif', family: "Carlito, Calibri, sans-serif", weight: 700, k: 0.62, substitute: 'Carlito' },
  { id: 'myriad', label: 'Myriad', short: 'Myriad', group: 'Sans-serif', family: "'Source Sans 3', sans-serif", weight: 700, k: 0.64, substitute: 'Source Sans 3' },
  { id: 'franklin', label: 'Franklin Gothic', short: 'Franklin Gothic', group: 'Sans-serif', family: "'Libre Franklin', sans-serif", weight: 700, k: 0.7, substitute: 'Libre Franklin' },
  { id: 'futura', label: 'Futura', short: 'Futura', group: 'Sans-serif', family: "'League Spartan', sans-serif", weight: 700, k: 0.68, substitute: 'League Spartan' },
  { id: 'optima', label: 'Optima', short: 'Optima', group: 'Sans-serif', family: "Philosopher, serif", weight: 700, k: 0.7, substitute: 'Philosopher' },
  { id: 'times', label: 'Times New Roman', short: 'Times New Roman', group: 'Serif', family: "Tinos, 'Times New Roman', serif", weight: 700, k: 0.7, substitute: 'Tinos' },
  { id: 'garamond', label: 'Garamond', short: 'Garamond', group: 'Serif', family: "'EB Garamond', serif", weight: 700, k: 0.64, substitute: 'EB Garamond' },
  { id: 'bodoni', label: 'Bodoni', short: 'Bodoni', group: 'Serif', family: "'Playfair Display', serif", weight: 700, k: 0.72, substitute: 'Playfair Display' },
  { id: 'clarendon', label: 'Clarendon', short: 'Clarendon', group: 'Serif', family: "'Roboto Slab', serif", weight: 700, k: 0.76, substitute: 'Roboto Slab' },
  { id: 'trajan', label: 'Trajan', short: 'Trajan', group: 'Serif', family: "'Cormorant SC', serif", weight: 700, k: 0.8, substitute: 'Cormorant SC' },
  { id: 'corsiva', label: 'Monotype Corsiva', short: 'Monotype Corsiva', group: 'Chữ viết tay', family: "'Dancing Script', cursive", weight: 700, k: 0.62, substitute: 'Dancing Script' },
];

export const FONTS: FontDef[] = raw.map((f) => ({
  ...f,
  vietnameseOk: vn(f.id),
  glyphs: cov[f.id] ? glyphSetFromRanges(cov[f.id].ranges) : undefined,
  pkg: cov[f.id]?.pkg,
  capHeight: cov[f.id]?.metrics.capHeight ?? 0.7,
}));
export const DEFAULT_FONT_ID = 'sans';
/** Fonts the user added in this browser (see customFonts.ts). Kept here so getFont() stays synchronous. */
const customRegistry = new Map<string, FontDef>();
export const registerCustomFont = (f: FontDef) => void customRegistry.set(f.id, f);
export const unregisterCustomFont = (id: string) => void customRegistry.delete(id);
export const isCustomFontId = (id: string) => id.startsWith('cf-');

export const getFont = (id: string): FontDef => customRegistry.get(id) ?? FONTS.find((f) => f.id === id) ?? FONTS[0];

export const FONT_GROUPS: FontGroup[] = ['Sans-serif', 'Serif', 'Chữ viết tay'];
