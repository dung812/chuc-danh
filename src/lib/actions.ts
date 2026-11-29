import { useStore, type ExportSource } from '../store';
import { confirmWarnings, effectiveMode, itemOfEditor, itemsOfPeople, makeFiles, nupOf, preflight, safeFileName, saveBlob, totalPages, type PlateItem } from './export';
import { getPalettes } from './palettes';
import type { SheetOptions } from './sheet';

/** What the Editor and Export screens do when a button is pressed (they share it, so both behave the same). */

const sheetOptions = (): SheetOptions => {
  const s = useStore.getState();
  const { foldLine, crop, bleed } = s.export;
  return { foldLine, crop, bleed, flipBack: s.style.flipBack };
};

/** The plates behind the current screen: the plate being edited, or the selected rows of the Excel list. */
export function collectItems(source: ExportSource): Promise<PlateItem[]> {
  const s = useStore.getState();
  if (source === 'editor') return itemOfEditor(s.style, s.content, s.copies, s.backContent);
  return itemsOfPeople(s.style, s.people.filter((p) => s.selectedIds.includes(p.id)), s.backContent);
}

/** Opens the browser print dialog on the sheet(s): paper size from the sheet, margin 0, 100% scale. */
export async function printNow(source: ExportSource): Promise<void> {
  const s = useStore.getState();
  const items = await collectItems(source);
  if (!items.length) return s.notify('Chưa có bảng nào để in.');
  const pf = preflight(items, { embeds: false });
  if (!confirmWarnings(pf)) return;
  const mode = effectiveMode(s.style);
  const { w, h } = items[0].layout;
  s.setPrintJob({ items, mode, options: sheetOptions(), nup: nupOf(mode, { ...sheetOptions(), nup: s.export.nup, nupPaper: s.export.nupPaper }, w, h) });
}

/** The colour test page (PDF, A4) with the colours now in force, in the colour system chosen on the Export screen. */
export async function downloadTestPage(): Promise<void> {
  const s = useStore.getState();
  try {
    const [{ renderColorTestPage }, { browserFontBytes }] = await Promise.all([import('./pdf/testPage'), import('./pdf/fontFiles')]);
    const bytes = await renderColorTestPage(getPalettes(), s.export.color, browserFontBytes);
    saveBlob(new Blob([bytes as BlobPart], { type: 'application/pdf' }), 'trang-test-mau.pdf');
  } catch (e) {
    console.error(e);
    s.notify('Không tạo được trang test màu. Hãy thử lại.');
  }
}

const FORMAT_NAME = { pdf: 'PDF', zip: 'ZIP', svg: 'SVG', png: 'PNG' } as const;

/**
 * Makes what the Export screen is set to (PDF, ZIP of PDFs, SVG, PNG; RGB or CMYK; text or outlines) and hands it to the
 * browser's download. Returns true when a file was saved.
 */
export async function downloadExport(source: ExportSource): Promise<boolean> {
  const s = useStore.getState();
  const ex = s.export;
  const items = await collectItems(source);
  if (!items.length) {
    s.notify('Chưa có bảng nào để xuất.');
    return false;
  }
  const mode = effectiveMode(s.style);
  const pdfLike = ex.format === 'pdf' || ex.format === 'zip';
  // only a PDF with real text carries the font itself: that is what a restrictive font licence forbids
  const pf = preflight(items, { embeds: pdfLike && !ex.outline });
  if (pf.blocking) {
    s.notify(pf.blocking);
    return false;
  }
  if (!confirmWarnings(pf)) return false;

  const nup = ex.format === 'pdf' ? nupOf(mode, { ...sheetOptions(), nup: ex.nup, nupPaper: ex.nupPaper }, items[0].layout.w, items[0].layout.h) : null;
  const total = ex.format === 'pdf' ? totalPages(items, mode, nup) : items.length;
  try {
    s.setExportProgress({ done: 0, total });
    const res = await makeFiles(
      {
        items,
        format: ex.format,
        mode,
        options: sheetOptions(),
        nup,
        // SVG and PNG are always RGB: neither format carries CMYK
        color: pdfLike ? ex.color : 'rgb',
        outline: ex.outline,
        dpi: ex.dpi,
        baseName: safeFileName(ex.fileName),
      },
      (done, t) => useStore.getState().setExportProgress({ done, total: t }),
    );
    saveBlob(res.blob, res.fileName);
    s.notify(
      ex.format === 'pdf' ? `Đã tạo ${res.fileName} (${total} trang).` : res.files > 1 ? `Đã tạo ${res.fileName} (${res.files} file ${FORMAT_NAME[ex.format === 'zip' ? 'pdf' : ex.format]}).` : `Đã tạo ${res.fileName}.`,
    );
    return true;
  } catch (e) {
    console.error(e);
    s.notify((e as Error).name === 'PngError' ? (e as Error).message : 'Không tạo được file. Hãy thử lại, hoặc chọn font khác.');
    return false;
  } finally {
    useStore.getState().setExportProgress(null);
  }
}
