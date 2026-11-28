import type { CellValue, Workbook } from 'exceljs';
import { cleanCell, decodeText, IMPORT_MESSAGES, MAX_COLUMNS, MAX_RAW_ROWS, parseCsv, sniffFile } from './parse';

/**
 * Reads .xlsx / .csv into plain text rows, and writes the .xlsx template. exceljs is large, so it is only imported here,
 * on demand (never in the first-load bundle). Merged cells: exceljs gives every cell of a merged range the value of its
 * top-left cell, so "Đại tá" merged over three rows is filled down.
 */

export class ImportError extends Error {}

export interface SheetData {
  name: string;
  /** one string[] per sheet row (index 0 = sheet row 1), cells as plain text */
  rows: string[][];
  /** the sheet has more rows than we read */
  rawTruncated: boolean;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Cell value (any type exceljs knows) as the text the user sees. */
export function cellText(v: CellValue | undefined): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(+v.toFixed(10));
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (v instanceof Date) return `${pad(v.getUTCDate())}/${pad(v.getUTCMonth() + 1)}/${v.getUTCFullYear()}`;
  const o = v as unknown as Record<string, unknown>;
  if (Array.isArray(o.richText)) return (o.richText as { text?: string }[]).map((t) => t.text ?? '').join('');
  if ('result' in o) return cellText(o.result as CellValue); // formula: the value it shows
  if ('text' in o) return cellText(o.text as CellValue); // hyperlink
  return ''; // error values like #N/A
}

const bytesOf = (data: ArrayBuffer | Uint8Array) => (data instanceof Uint8Array ? data : new Uint8Array(data));

export async function readWorkbook(data: ArrayBuffer | Uint8Array): Promise<SheetData[]> {
  const bytes = bytesOf(data);
  const kind = sniffFile(bytes);
  if (kind === 'empty') throw new ImportError(IMPORT_MESSAGES.empty);
  if (kind === 'legacy') throw new ImportError(IMPORT_MESSAGES.legacy);
  if (kind === 'unknown') throw new ImportError(IMPORT_MESSAGES.unknown);

  if (kind === 'csv') {
    const rows = parseCsv(decodeText(bytes));
    if (!rows.some((r) => r.some((c) => c.trim()))) throw new ImportError(IMPORT_MESSAGES.empty);
    return [{ name: 'CSV', rows, rawTruncated: rows.length >= MAX_RAW_ROWS }];
  }

  let wb: Workbook;
  try {
    const mod = await import('exceljs');
    const ExcelJS = (mod as unknown as { default?: typeof import('exceljs') }).default ?? mod;
    wb = new ExcelJS.Workbook();
    // exceljs wants an ArrayBuffer; copy so a view into a bigger buffer cannot confuse it
    await wb.xlsx.load(bytes.slice().buffer as ArrayBuffer);
  } catch {
    throw new ImportError(IMPORT_MESSAGES.broken);
  }

  const sheets: SheetData[] = [];
  for (const ws of wb.worksheets) {
    if (ws.state && ws.state !== 'visible') continue;
    const nRows = Math.min(ws.rowCount, MAX_RAW_ROWS);
    const nCols = Math.min(ws.columnCount, MAX_COLUMNS);
    const rows: string[][] = [];
    for (let r = 1; r <= nRows; r++) {
      const row: string[] = [];
      for (let c = 1; c <= nCols; c++) row.push(cleanCell(cellText(ws.getCell(r, c).value)));
      rows.push(row);
    }
    if (rows.some((r) => r.some(Boolean))) sheets.push({ name: ws.name, rows, rawTruncated: ws.rowCount > MAX_RAW_ROWS });
  }
  if (!sheets.length) throw new ImportError(IMPORT_MESSAGES.noSheet);
  return sheets;
}

/** The downloadable template: header row, two example rows, columns set as text so numbers never get changed. */
export async function makeTemplate(): Promise<Uint8Array> {
  const mod = await import('exceljs');
  const ExcelJS = (mod as unknown as { default?: typeof import('exceljs') }).default ?? mod;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'In bảng chức danh';
  const ws = wb.addWorksheet('Danh sách', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = [
    { header: 'Cấp bậc', key: 'rank', width: 16, style: { numFmt: '@' } },
    { header: 'Họ và tên', key: 'name', width: 30, style: { numFmt: '@' } },
    { header: 'Chức vụ', key: 'role', width: 40, style: { numFmt: '@' } },
    { header: 'Số bản (không bắt buộc)', key: 'copies', width: 24, style: { numFmt: '0' } },
  ];
  ws.getRow(1).font = { bold: true };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0EEE9' } };
  ws.addRow({ rank: 'Đại tá', name: 'Nguyễn Văn An', role: 'Chỉ huy trưởng', copies: 1 });
  ws.addRow({ rank: 'Thượng tá', name: 'Trần Thị Bình', role: 'Phó chỉ huy trưởng - Trưởng đoàn' });
  const out = await wb.xlsx.writeBuffer();
  return new Uint8Array(out as ArrayBuffer);
}
