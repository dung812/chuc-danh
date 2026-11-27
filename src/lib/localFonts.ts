/** Local Font Access API (Chrome / Edge on desktop, secure context, asks the user for permission). */

interface FontDataLike {
  family: string;
  fullName: string;
  postscriptName: string;
  style: string;
  blob(): Promise<Blob>;
}

export interface LocalFontEntry {
  family: string;
  fullName: string;
  style: string;
  read(): Promise<ArrayBuffer>;
}

type Query = () => Promise<FontDataLike[]>;
const query = (): Query | undefined => (window as unknown as { queryLocalFonts?: Query }).queryLocalFonts?.bind(window);

export const localFontsSupported = (): boolean => typeof window !== 'undefined' && window.isSecureContext && !!query();

export class LocalFontsError extends Error {
  constructor(public code: 'unsupported' | 'denied' | 'other') {
    super(code);
  }
}

/** Must be called from a click handler (the browser asks for permission the first time). Sorted by name. */
export async function listLocalFonts(): Promise<LocalFontEntry[]> {
  const q = query();
  if (!q || !window.isSecureContext) throw new LocalFontsError('unsupported');
  let list: FontDataLike[];
  try {
    list = await q();
  } catch (e) {
    const name = (e as { name?: string }).name;
    throw new LocalFontsError(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'other');
  }
  return list
    .map((f) => ({ family: f.family, fullName: f.fullName || `${f.family} ${f.style}`, style: f.style, read: async () => (await f.blob()).arrayBuffer() }))
    .sort((a, b) => a.fullName.localeCompare(b.fullName, 'vi'));
}
