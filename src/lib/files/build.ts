import { zipSync, type Zippable } from 'fflate';
import type { PlateLayout } from '../layout';
import { renderPdf, type ColorMode, type ProgressFn } from '../pdf/render';
import { FaceCache, type FontBytesProvider } from '../pdf/text';
import type { NUpGrid, SheetOptions } from '../sheet';
import type { PrintMode } from '../types';
import { zipEntryName } from './names';
import { svgToPng } from './png';
import { plateSvg } from './svg';

/**
 * Makes the file(s) the Export screen asks for: one merged PDF, a ZIP of one PDF per person, SVG or PNG per person
 * (a ZIP, or the bare file when there is only one plate). Loaded lazily together with pdf-lib.
 */

export type Format = 'pdf' | 'zip' | 'svg' | 'png';

export interface BuildItem {
  layout: PlateLayout;
  /** layout of the back page ("2 mặt" with a back of its own) */
  back?: PlateLayout;
  copies: number;
  /** used for the file name inside a ZIP */
  name: string;
}

export interface BuildRequest {
  items: BuildItem[];
  format: Format;
  mode: PrintMode;
  options: SheetOptions;
  /** several plates per sheet (PDF, not ZIP: a ZIP holds one file per person) */
  nup?: NUpGrid | null;
  color: ColorMode;
  outline: boolean;
  dpi: number;
  /** file name without extension */
  baseName: string;
}

export interface BuildResult {
  blob: Blob;
  fileName: string;
  /** files inside the ZIP (1 for a bare file) */
  files: number;
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));
const MIME = { pdf: 'application/pdf', zip: 'application/zip', svg: 'image/svg+xml', png: 'image/png' } as const;
const blobOf = (bytes: Uint8Array, type: string) => new Blob([bytes as BlobPart], { type });

export async function buildExport(req: BuildRequest, fonts: FontBytesProvider, onProgress?: ProgressFn): Promise<BuildResult> {
  const { items, format } = req;
  const cache = new FaceCache(fonts);

  if (format === 'pdf') {
    const bytes = await renderPdf({ items, mode: req.mode, options: req.options, nup: req.nup, title: req.baseName, color: req.color, outline: req.outline }, fonts, onProgress, cache);
    return { blob: blobOf(bytes, MIME.pdf), fileName: `${req.baseName}.pdf`, files: 1 };
  }

  const entries: Zippable = {};
  const ext = format === 'zip' ? 'pdf' : format;
  let lastTick = Date.now();
  onProgress?.(0, items.length);
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    let data: Uint8Array;
    if (format === 'zip') {
      // one PDF per person, with that person's copies as pages
      data = await renderPdf({ items: [item], mode: req.mode, options: req.options, title: item.name || req.baseName, color: req.color, outline: req.outline }, fonts, undefined, cache);
    } else {
      // SVG and PNG are one design per person: copies do not apply. PNG always uses outlined text (an image has no fonts).
      const faces = format === 'png' || req.outline ? (await cache.get(item.layout.font)).map((f) => f.fk) : undefined;
      const { svg, w, h } = plateSvg(item.layout, req.mode, req.options, faces);
      data = format === 'svg' ? new TextEncoder().encode(svg) : await svgToPng(svg, w, h, req.dpi);
    }
    entries[zipEntryName(item.name, i, items.length, ext)] = [data, { level: format === 'png' ? 0 : 6 }];
    onProgress?.(i + 1, items.length);
    if (Date.now() - lastTick > 50) {
      await tick();
      lastTick = Date.now();
    }
  }
  await tick();

  // a single SVG or PNG is more useful as the bare file
  if (items.length === 1 && format !== 'zip') {
    const [name, [data]] = Object.entries(entries)[0] as [string, [Uint8Array, unknown]];
    void name;
    return { blob: blobOf(data, MIME[format]), fileName: `${req.baseName}.${format}`, files: 1 };
  }
  const suffix = format === 'zip' ? '' : `-${format}`;
  return { blob: blobOf(zipSync(entries), MIME.zip), fileName: `${req.baseName}${suffix}.zip`, files: items.length };
}
