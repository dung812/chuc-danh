import { computeLayout, missingField, type PlateLayout } from './layout';
import { canvasMeasurer, loadFont } from './measure';
import { pagesPerCopy, type SheetOptions } from './sheet';
import type { Person, PlateContent, PlateStyle, PrintMode } from './types';

/**
 * Glue between the app state and the exporters (PDF file, browser print view). Small on purpose: the PDF code itself
 * (pdf-lib, fontkit) is loaded only when a file is really made.
 */

/** Bronze plates are always single. */
export const effectiveMode = (style: Pick<PlateStyle, 'type' | 'mode'>): PrintMode => (style.type === 'mica' ? style.mode : 'single');

export interface PlateItem {
  layout: PlateLayout;
  copies: number;
  /** what to tell the user about this plate if it is incomplete, e.g. "dòng 3" */
  label: string;
  /** fields the user left empty */
  missing: string | null;
}

const contentOf = (p: Person): PlateContent => ({ rank: p.rank, name: p.name, role: p.role, single: p.name });

/** Lays plates out with the real font (loaded first), the same measurement as the preview. */
export async function buildItems(style: PlateStyle, entries: { content: PlateContent; copies: number; label: string }[]): Promise<PlateItem[]> {
  await loadFont(style.fontId, entries.flatMap((e) => [e.content.rank, e.content.name, e.content.role, e.content.single]));
  return entries.map((e) => ({
    layout: computeLayout(style, e.content, canvasMeasurer),
    copies: e.copies,
    label: e.label,
    missing: missingField(style, e.content),
  }));
}

export const itemsOfPeople = (style: PlateStyle, people: Person[]) =>
  buildItems(style, people.map((p) => ({ content: contentOf(p), copies: p.copies, label: `dòng ${p.row}${p.name ? ' · ' + p.name : ''}` })));

export const itemOfEditor = (style: PlateStyle, content: PlateContent, copies: number) => buildItems(style, [{ content, copies, label: 'biển đang soạn' }]);

export const totalPages = (items: { copies: number }[], mode: PrintMode) => items.reduce((n, i) => n + i.copies * pagesPerCopy(mode), 0);

export interface Preflight {
  /** things worth a "continue anyway?" */
  warnings: string[];
  /** the file cannot be made (PDF only) */
  blocking: string | null;
}

/** Checks before a file or print job is made. */
export function preflight(items: PlateItem[], opts: { pdf: boolean }): Preflight {
  const warnings: string[] = [];
  let blocking: string | null = null;

  const font = items[0]?.layout.font;
  if (opts.pdf && font?.custom && !font.custom.embeddable) {
    blocking = `Font "${font.label}" không cho phép nhúng vào file PDF (bản quyền của nhà làm font). Hãy chọn font khác để tạo file, hoặc bấm "In ngay" để in thẳng.`;
  }

  const glyph = items.filter((i) => i.layout.missing.length);
  if (glyph.length) {
    const chars = [...new Set(glyph.flatMap((i) => i.layout.missing))].slice(0, 12).join(' ');
    warnings.push(`Font "${font?.label}" không có chữ: ${chars} (${glyph.length === 1 ? glyph[0].label : glyph.length + ' bảng'}). Chữ này sẽ in sai hoặc bị trống.`);
  }
  const empty = items.filter((i) => i.missing);
  if (empty.length === 1) warnings.push(`Còn trống ${empty[0].missing} (${empty[0].label}). Phần này sẽ để trắng trên biển.`);
  else if (empty.length > 1) warnings.push(`${empty.length} bảng còn trống thông tin (ví dụ ${empty[0].label}: ${empty[0].missing}).`);
  return { warnings, blocking };
}

/** Asks the user to confirm when there are warnings. Returns true to go on. */
export function confirmWarnings(p: Preflight): boolean {
  if (!p.warnings.length) return true;
  return window.confirm(`${p.warnings.join('\n\n')}\n\nVẫn tiếp tục?`);
}

/** File name without characters Windows refuses; falls back to a default. */
export function safeFileName(name: string, fallback = 'bang-chuc-danh'): string {
  const n = name
    .normalize('NFC')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+|[\s.]+$/g, '')
    .slice(0, 80);
  return n || fallback;
}

export interface PdfRequest {
  items: PlateItem[];
  mode: PrintMode;
  options: SheetOptions;
  title: string;
}

/** Makes the PDF. pdf-lib and fontkit are downloaded here, not at page load. */
export async function makePdf(req: PdfRequest, onProgress?: (done: number, total: number) => void): Promise<Blob> {
  const [{ renderPdf }, { browserFontBytes }] = await Promise.all([import('./pdf/render'), import('./pdf/fontFiles')]);
  const bytes = await renderPdf({ items: req.items.map(({ layout, copies }) => ({ layout, copies })), mode: req.mode, options: req.options, title: req.title }, browserFontBytes, onProgress);
  return new Blob([bytes as BlobPart], { type: 'application/pdf' });
}

/** Hands a file to the browser's download. */
export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
