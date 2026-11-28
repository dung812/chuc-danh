import { useStore, type ExportSource } from '../store';
import { confirmWarnings, effectiveMode, itemOfEditor, itemsOfPeople, makePdf, preflight, safeFileName, saveBlob, totalPages, type PlateItem } from './export';
import type { SheetOptions } from './sheet';

/** What the Editor and Export screens do when a button is pressed (they share it, so both behave the same). */

const sheetOptions = (): SheetOptions => {
  const { foldLine, crop, bleed } = useStore.getState().export;
  return { foldLine, crop, bleed };
};

/** The plates behind the current screen: the plate being edited, or the selected rows of the Excel list. */
export function collectItems(source: ExportSource): Promise<PlateItem[]> {
  const s = useStore.getState();
  if (source === 'editor') return itemOfEditor(s.style, s.content, s.copies);
  return itemsOfPeople(s.style, s.people.filter((p) => s.selectedIds.includes(p.id)));
}

/** Opens the browser print dialog on the sheet(s): paper size from the sheet, margin 0, 100% scale. */
export async function printNow(source: ExportSource): Promise<void> {
  const s = useStore.getState();
  const items = await collectItems(source);
  if (!items.length) return s.notify('Chưa có bảng nào để in.');
  const pf = preflight(items, { pdf: false });
  if (!confirmWarnings(pf)) return;
  s.setPrintJob({ items, mode: effectiveMode(s.style), options: sheetOptions() });
}

/** Makes the PDF and hands it to the browser's download. Returns true when a file was saved. */
export async function downloadPdf(source: ExportSource): Promise<boolean> {
  const s = useStore.getState();
  const ex = s.export;
  if (ex.format !== 'pdf') {
    s.notify('ZIP, SVG và PNG sẽ làm ở Phase 5. Hiện tải được PDF.');
    return false;
  }
  if (ex.color === 'cmyk' || ex.outline) {
    s.notify('Màu CMYK và chữ chuyển thành nét sẽ làm ở Phase 5. Hiện tải được PDF màu RGB, chữ nhúng font: chọn "In giấy hoặc decal".');
    return false;
  }
  const items = await collectItems(source);
  if (!items.length) {
    s.notify('Chưa có bảng nào để xuất.');
    return false;
  }
  const pf = preflight(items, { pdf: true });
  if (pf.blocking) {
    s.notify(pf.blocking);
    return false;
  }
  if (!confirmWarnings(pf)) return false;
  const name = safeFileName(ex.fileName);
  try {
    s.setExportProgress({ done: 0, total: totalPages(items, effectiveMode(s.style)) });
    const blob = await makePdf({ items, mode: effectiveMode(s.style), options: sheetOptions(), title: name }, (done, total) => useStore.getState().setExportProgress({ done, total }));
    saveBlob(blob, `${name}.pdf`);
    s.notify(`Đã tạo ${name}.pdf (${totalPages(items, effectiveMode(s.style))} trang).`);
    return true;
  } catch (e) {
    console.error(e);
    s.notify('Không tạo được file PDF. Hãy thử lại, hoặc chọn font khác.');
    return false;
  } finally {
    useStore.getState().setExportProgress(null);
  }
}
