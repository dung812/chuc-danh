import { hasOwnBack, mergeBack } from './back';
import { computeLayout, missingField, type PlateLayout } from './layout';
import { canvasMeasurer, loadFont } from './measure';
import { nupGrid, nupSupports, pageCount, type NUpGrid, type SheetOptions } from './sheet';
import type { Person, PlateContent, PlateStyle, PrintMode } from './types';

/**
 * Glue between the app state and the exporters (PDF file, browser print view). Small on purpose: the PDF code itself
 * (pdf-lib, fontkit) is loaded only when a file is really made.
 */

/** Names of the print modes on screen (toolbar, summaries). */
export const MODE_NAMES: Record<PrintMode, string> = { single: '1 mặt', duplex: '2 mặt', fold: 'Gập đôi', double: '2 trang (dán)' };

/** Bronze plates are always single. */
export const effectiveMode = (style: Pick<PlateStyle, 'type' | 'mode'>): PrintMode => (style.type === 'mica' ? style.mode : 'single');

export interface PlateItem {
  layout: PlateLayout;
  /** "2 mặt" with a back of its own: the layout of the back page */
  back?: PlateLayout;
  copies: number;
  /** what to tell the user about this plate if it is incomplete, e.g. "dòng 3" */
  label: string;
  /** fields the user left empty */
  missing: string | null;
  /** for file names: the person's name (or the text of a one-line plate) */
  name: string;
}

const contentOf = (p: Person): PlateContent => ({ rank: p.rank, name: p.name, role: p.role, single: p.name });

/** Lays plates out with the real font (loaded first), the same measurement as the preview. */
export async function buildItems(
  style: PlateStyle,
  entries: { content: PlateContent; copies: number; label: string; name?: string }[],
  /** text of the back page ("2 mặt" with "Mặt sau khác mặt trước"); boxes left empty take the front text */
  backContent?: PlateContent,
): Promise<PlateItem[]> {
  const ownBack = !!backContent && hasOwnBack(style);
  const backOf = (c: PlateContent) => (ownBack ? mergeBack(c, backContent) : null);
  await loadFont(style.fontId, entries.flatMap((e) => [e.content, backOf(e.content)].flatMap((c) => (c ? [c.rank, c.name, c.role, c.single] : []))));
  return entries.map((e) => ({
    layout: computeLayout(style, e.content, canvasMeasurer),
    back: backOf(e.content) ? computeLayout(style, backOf(e.content)!, canvasMeasurer) : undefined,
    copies: e.copies,
    label: e.label,
    missing: missingField(style, e.content),
    name: e.name ?? (style.lines === 1 ? e.content.single : e.content.name),
  }));
}

export const itemsOfPeople = (style: PlateStyle, people: Person[], backContent?: PlateContent) =>
  buildItems(style, people.map((p) => ({ content: contentOf(p), copies: p.copies, label: `dòng ${p.row}${p.name ? ' · ' + p.name : ''}` })), backContent);

export const itemOfEditor = (style: PlateStyle, content: PlateContent, copies: number, backContent?: PlateContent) =>
  buildItems(style, [{ content, copies, label: 'biển đang soạn' }], backContent);

/** Pages of a job: copies x pages per copy, or fewer when several plates share a sheet. */
export const totalPages = (items: { copies: number }[], mode: PrintMode, nup: NUpGrid | null = null) =>
  pageCount(
    items.reduce((n, i) => n + i.copies, 0),
    mode,
    nup,
  );

/** The grid of "Xếp nhiều biển trên một tờ" when it is switched on and applies (1 mặt or gập đôi, and at least 2 plates fit); otherwise null. */
export function nupOf(mode: PrintMode, o: SheetOptions & { nup: boolean; nupPaper: 'A4' | 'A3' }, plateW: number, plateH: number): NUpGrid | null {
  if (!o.nup || !nupSupports(mode)) return null;
  const g = nupGrid(plateW, plateH, o.nupPaper, o, mode);
  return g.perPage >= 2 ? g : null;
}

export interface Preflight {
  /** things worth a "continue anyway?" */
  warnings: string[];
  /** the file cannot be made (PDF only) */
  blocking: string | null;
}

/** Checks before a file or print job is made. `embeds`: the file will carry the font itself (PDF with real text). */
export function preflight(items: PlateItem[], opts: { embeds: boolean }): Preflight {
  const warnings: string[] = [];
  let blocking: string | null = null;

  const font = items[0]?.layout.font;
  if (font?.custom && !font.custom.embeddable) {
    if (opts.embeds) {
      blocking = `Font "${font.label}" không cho phép nhúng vào file PDF (bản quyền của nhà làm font). Hãy chọn font khác, bật "Chuyển chữ thành đường nét", hoặc bấm "In ngay" để in thẳng.`;
    } else {
      warnings.push(`Nhà làm font "${font.label}" không cho phép nhúng font vào file. File này không chứa font, nhưng hãy chắc chắn bạn được phép dùng font này cho việc này.`);
    }
  }

  // the back page of "2 mặt" is checked too
  const glyph = items.flatMap((i) => (i.back ? [i, { ...i, layout: i.back }] : [i])).filter((i) => i.layout.missing.length);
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

export interface FileRequest {
  items: PlateItem[];
  format: 'pdf' | 'zip' | 'svg' | 'png';
  mode: PrintMode;
  options: SheetOptions;
  /** several plates per sheet; PDF only */
  nup?: NUpGrid | null;
  color: 'rgb' | 'cmyk';
  outline: boolean;
  dpi: number;
  /** file name without extension */
  baseName: string;
}

/** Makes the file(s). pdf-lib, fontkit, fflate and the file builders are downloaded here, not at page load. */
export async function makeFiles(req: FileRequest, onProgress?: (done: number, total: number) => void): Promise<{ blob: Blob; fileName: string; files: number }> {
  const [{ buildExport }, { browserFontBytes }] = await Promise.all([import('./files/build'), import('./pdf/fontFiles')]);
  return buildExport({ ...req, items: req.items.map(({ layout, back, copies, name }) => ({ layout, back, copies, name })) }, browserFontBytes, onProgress);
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
