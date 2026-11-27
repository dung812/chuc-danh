import { registerCustomFont, unregisterCustomFont, type FontDef } from './fonts';
import { glyphSetFromCodePoints, missingVietnamese } from './glyphs';

/**
 * Fonts the user adds: an uploaded .ttf/.otf or a font installed on this computer (Local Font Access API).
 * The file bytes stay on this device: they are parsed with fontkit (lazy-loaded), registered with the FontFace API
 * and kept in IndexedDB so they are still there next time.
 */

export const MAX_FONT_BYTES = 30 * 1024 * 1024;
export const MAX_CUSTOM_FONTS = 20;

export interface FontMeta {
  label: string;
  source: 'upload' | 'local';
  fileName: string;
}

export interface StoredFont extends FontMeta {
  id: string;
  data: ArrayBuffer;
}

export class FontError extends Error {}

/** FNV-1a over the bytes: stable id for the same file, no crypto.subtle (not available on plain http). */
export function fontId(data: ArrayBuffer): string {
  const b = new Uint8Array(data);
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) {
    h ^= b[i];
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `cf-${h.toString(36)}${b.length.toString(36)}`;
}

const faces = new Map<string, FontFace>();
/** File bytes of the fonts added in this session, needed again when a PDF embeds them. */
const bytesById = new Map<string, ArrayBuffer>();
export const getCustomFontBytes = (id: string): ArrayBuffer | undefined => bytesById.get(id);

interface ParsedFont {
  label: string;
  weight: number;
  codePoints: number[];
  embeddable: boolean;
  capHeight: number;
}

/** Reads the font file (TTF, OTF, WOFF, WOFF2, TTC). Throws FontError when it is not a usable font. */
export async function parseFontFile(data: ArrayBuffer): Promise<ParsedFont> {
  if (data.byteLength < 1000) throw new FontError('File này không phải file font.');
  const fontkit = await import('fontkit');
  let font;
  try {
    const parsed = fontkit.create(new Uint8Array(data) as never);
    font = 'fonts' in parsed ? parsed.fonts[0] : parsed;
  } catch {
    throw new FontError('Không đọc được file này. Hãy chọn file font đuôi .ttf hoặc .otf.');
  }
  if (!font || !font.characterSet?.length) throw new FontError('Font này không có chữ nào để dùng.');
  const os2 = font['OS/2'];
  const weightClass = Number(os2?.usWeightClass);
  const weight = Number.isFinite(weightClass) && weightClass >= 100 ? Math.min(900, Math.max(100, Math.round(weightClass / 100) * 100)) : 400;
  return {
    label: font.fullName || font.familyName || '',
    weight,
    codePoints: font.characterSet,
    capHeight: ((font.capHeight || font.glyphForCodePoint(72).bbox.maxY || 0.7 * font.unitsPerEm) / font.unitsPerEm),
    // fsType bit 1: "Restricted license embedding" = the vendor forbids putting the font into documents
    embeddable: !os2?.fsType?.noEmbedding,
  };
}

/** Parses, registers (FontFace) and returns the FontDef. Does not touch IndexedDB. */
export async function installFont(stored: StoredFont): Promise<FontDef> {
  const p = await parseFontFile(stored.data);
  const glyphs = glyphSetFromCodePoints(p.codePoints);
  const missing = missingVietnamese(glyphs);
  const label = (stored.label || p.label || stored.fileName).trim().slice(0, 60) || 'Font của bạn';

  let face = faces.get(stored.id);
  if (!face) {
    face = new FontFace(stored.id, stored.data.slice(0), { weight: String(p.weight) });
    try {
      await face.load();
    } catch {
      throw new FontError('Trình duyệt không mở được font này. Hãy thử file khác.');
    }
    document.fonts.add(face);
    faces.set(stored.id, face);
  }

  const def: FontDef = {
    id: stored.id,
    label,
    short: label,
    group: 'Font của bạn',
    family: `"${stored.id}", sans-serif`,
    weight: p.weight,
    k: 0.7,
    substitute: label,
    vietnameseOk: missing.length === 0,
    capHeight: p.capHeight,
    glyphs,
    custom: { source: stored.source, fileName: stored.fileName, embeddable: p.embeddable, missingVietnamese: missing },
  };
  bytesById.set(stored.id, stored.data);
  registerCustomFont(def);
  return def;
}

export function uninstallFont(id: string) {
  const face = faces.get(id);
  if (face) document.fonts.delete(face);
  faces.delete(id);
  bytesById.delete(id);
  unregisterCustomFont(id);
}

/* ───────────── IndexedDB (fonts survive a reload; failure is never fatal) ───────────── */

const DB = 'chuc-danh';
const STORE = 'fonts';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('no indexedDB'));
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = run(t.objectStore(STORE));
      t.oncomplete = () => resolve(req.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

export const saveStoredFont = (f: StoredFont) => tx('readwrite', (s) => s.put(f));
export const deleteStoredFont = (id: string) => tx('readwrite', (s) => s.delete(id));
export const loadStoredFonts = () => tx<StoredFont[]>('readonly', (s) => s.getAll());
