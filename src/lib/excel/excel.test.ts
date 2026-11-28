import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import {
  buildPeople, cleanCell, columnLabel, columnLetter, decodeText, detectDelimiter, detectHeaderRow, fieldOfHeader, fold,
  IMPORT_MESSAGES, initialMapping, MAX_PEOPLE, parseCopies, parseCsv, sniffFile, type ColumnMapping,
} from './parse';
import { cellText, ImportError, makeTemplate, readWorkbook, type SheetData } from './read';

/* ───────── fixture workbooks, built the way a user's Excel file looks ───────── */

type Cell = string | number | null;
async function workbook(sheets: Record<string, Cell[][]>, tweak?: (ws: ExcelJS.Worksheet, name: string) => void): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  for (const [name, rows] of Object.entries(sheets)) {
    const ws = wb.addWorksheet(name);
    rows.forEach((r) => ws.addRow(r));
    tweak?.(ws, name);
  }
  return new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}

/** Reads a fixture the way the app does and returns the people of its first sheet. */
async function load(bytes: Uint8Array, headerOverride?: number) {
  const [sheet] = await readWorkbook(bytes);
  const headerRow = headerOverride ?? detectHeaderRow(sheet.rows);
  const mapping = initialMapping(sheet.rows, headerRow);
  return { sheet, headerRow, mapping, built: buildPeople(sheet.rows, headerRow, mapping) };
}
const flat = (b: { people: { rank: string; name: string; role: string; copies: number }[] }) => b.people.map((p) => [p.rank, p.name, p.role, p.copies]);

describe('normal workbook', () => {
  it('finds the header, the three columns and every row in file order', async () => {
    const { headerRow, mapping, built } = await load(
      await workbook({ Sheet1: [['Cấp bậc', 'Họ và tên', 'Chức vụ'], ['Đại tá', 'Nguyễn Văn An', 'Chỉ huy trưởng'], ['Trung úy', 'Lê Thị Bình', 'Trung đội trưởng']] }),
    );
    expect(headerRow).toBe(0);
    expect(mapping).toEqual({ rank: 0, name: 1, role: 2, copies: -1 });
    expect(flat(built)).toEqual([['Đại tá', 'Nguyễn Văn An', 'Chỉ huy trưởng', 1], ['Trung úy', 'Lê Thị Bình', 'Trung đội trưởng', 1]]);
    expect(built.people.map((p) => p.row)).toEqual([2, 3]);
    expect(built.people.map((p) => p.id)).toEqual(['r2', 'r3']);
  });
});

describe('shifted columns and title rows', () => {
  it('skips a title and numbering column; the header is on row 3, data in columns C to E', async () => {
    const { headerRow, mapping, built } = await load(
      await workbook({
        S: [
          ['DANH SÁCH ĐẠI BIỂU DỰ HỘI NGHỊ'],
          [],
          ['STT', 'Mã', 'Quân hàm', 'Họ tên', 'Chức danh'],
          [1, 'A1', 'Thiếu tá', 'Phạm Văn Cường', 'Tham mưu phó'],
          [2, 'A2', 'Đại úy', 'Đỗ Thị Dung', 'Trợ lý'],
        ],
      }),
    );
    expect(headerRow).toBe(2);
    expect(mapping).toEqual({ rank: 2, name: 3, role: 4, copies: -1 });
    expect(flat(built)).toEqual([['Thiếu tá', 'Phạm Văn Cường', 'Tham mưu phó', 1], ['Đại úy', 'Đỗ Thị Dung', 'Trợ lý', 1]]);
  });
  it('a header that is not in the first column', async () => {
    const { mapping } = await load(await workbook({ S: [[null, null, 'Cấp bậc', 'Họ và tên', 'Chức vụ'], [null, null, 'A', 'B', 'C']] }));
    expect(mapping).toMatchObject({ rank: 2, name: 3, role: 4 });
  });
});

describe('different header names', () => {
  const cases: [string, string, string, ColumnMapping][] = [
    ['HỌ VÀ TÊN', 'CẤP BẬC', 'CHỨC VỤ', { rank: 1, name: 0, role: 2, copies: -1 }],
    ['Họ tên:', 'Cấp bậc / Quân hàm', 'Chức vụ (đơn vị)', { rank: 1, name: 0, role: 2, copies: -1 }],
    ['ho va ten', 'cap bac', 'chuc danh', { rank: 1, name: 0, role: 2, copies: -1 }],
    ['Tên', 'Quân hàm', 'Chức danh', { rank: 1, name: 0, role: 2, copies: -1 }],
    ['Họ  và  Tên ', ' Cấp  bậc', 'Chức   vụ', { rank: 1, name: 0, role: 2, copies: -1 }],
  ];
  it.each(cases)('%s / %s / %s', async (a, b, c, expected) => {
    const { mapping } = await load(await workbook({ S: [[a, b, c], ['X', 'Y', 'Z']] }));
    expect(mapping).toEqual(expected);
  });
  it('recognises the optional copies column', async () => {
    const { mapping, built } = await load(await workbook({ S: [['Cấp bậc', 'Họ và tên', 'Chức vụ', 'Số bản'], ['A', 'B', 'C', 3]] }));
    expect(mapping.copies).toBe(3);
    expect(built.people[0].copies).toBe(3);
  });
  it('folds accents, case and punctuation', () => {
    expect(fold('  Họ  VÀ Tên: ')).toBe('ho va ten');
    expect(fold('Đại Đội')).toBe('dai doi');
    expect(fieldOfHeader('STT')).toBeNull();
    expect(fieldOfHeader('Đơn vị')).toBeNull();
    expect(fieldOfHeader('Ghi chú')).toBeNull();
  });
});

describe('empty rows', () => {
  it('skips rows with nothing in the mapped columns and counts them', async () => {
    const { built } = await load(
      await workbook({ S: [['Cấp bậc', 'Họ và tên', 'Chức vụ'], ['A', 'An', 'x'], [], ['  ', ' ', ''], [null, null, null], ['B', 'Bình', 'y'], [null, null, null]] }),
    );
    expect(built.people.map((p) => p.name)).toEqual(['An', 'Bình']);
    expect(built.skippedBlank).toBe(4);
    expect(built.people.map((p) => p.row)).toEqual([2, 6]);
  });
  it('keeps a row that only has some fields (it is shown as missing information, not dropped)', async () => {
    const { built } = await load(await workbook({ S: [['Cấp bậc', 'Họ và tên', 'Chức vụ'], ['A', 'An', null], [null, 'Bình', 'y'], ['C', null, 'z']] }));
    expect(flat(built).map((r) => r.slice(0, 3))).toEqual([['A', 'An', ''], ['', 'Bình', 'y'], ['C', '', 'z']]);
  });
  it('ignores a row that only has a number in an unused column', async () => {
    const { built } = await load(await workbook({ S: [['STT', 'Cấp bậc', 'Họ và tên', 'Chức vụ'], [1, 'A', 'An', 'x'], [2, null, null, null]] }));
    expect(built.people).toHaveLength(1);
  });
});

describe('merged cells', () => {
  it('fills a rank merged over several rows down to every row', async () => {
    const { built } = await load(
      await workbook({ S: [['Cấp bậc', 'Họ và tên', 'Chức vụ'], ['Đại tá', 'An', 'x'], [null, 'Bình', 'y'], [null, 'Cường', 'z'], ['Thiếu tá', 'Dũng', 'w']] }, (ws) => ws.mergeCells('A2:A4')),
    );
    expect(built.people.map((p) => p.rank)).toEqual(['Đại tá', 'Đại tá', 'Đại tá', 'Thiếu tá']);
  });
  it('a title merged over the columns above the header does not become the header or a person', async () => {
    const { headerRow, built } = await load(
      await workbook({ S: [['DANH SÁCH ĐẠI BIỂU'], ['Cấp bậc', 'Họ và tên', 'Chức vụ'], ['A', 'An', 'x']] }, (ws) => ws.mergeCells('A1:C1')),
    );
    expect(headerRow).toBe(1);
    expect(built.people).toHaveLength(1);
  });
});

describe('cell text', () => {
  it('trims, folds spaces, line breaks and no-break spaces; composes tone marks', () => {
    expect(cleanCell('  Phó chỉ huy\n trưởng  ')).toBe('Phó chỉ huy trưởng');
    expect(cleanCell('Trần')).toBe('Trần');
  });
  it('numbers stay readable; numbers stored as text stay text', async () => {
    expect(cellText(12)).toBe('12');
    expect(cellText(1.5)).toBe('1.5');
    expect(cellText(0.1 + 0.2)).toBe('0.3');
    const { sheet } = await load(await workbook({ S: [['Họ và tên', 'Cấp bậc'], [1234, '007'], ['Lê An ', 5]] }));
    expect(sheet.rows[1].slice(0, 2)).toEqual(['1234', '007']);
    expect(sheet.rows[2].slice(0, 2)).toEqual(['Lê An', '5']);
  });
  it('formulas give their value, rich text its plain text, hyperlinks their label', () => {
    expect(cellText({ formula: 'A1&B1', result: 'Đại tá' } as never)).toBe('Đại tá');
    expect(cellText({ richText: [{ text: 'Đại ' }, { text: 'tá' }] } as never)).toBe('Đại tá');
    expect(cellText({ text: 'Link', hyperlink: 'http://x' } as never)).toBe('Link');
    expect(cellText({ error: '#N/A' } as never)).toBe('');
    expect(cellText(new Date(Date.UTC(2026, 10, 5)))).toBe('05/11/2026');
  });
  it('copies: whole numbers 1..200, anything else is 1', () => {
    expect(['3', ' 2 ', '2.0', '2,0', '0', '-1', 'abc', '', '999', undefined].map(parseCopies)).toEqual([3, 2, 2, 2, 1, 1, 1, 1, 200, 1]);
  });
});

describe('no header', () => {
  it('uses the first three columns in the order rank, name, role and keeps the first row as data', async () => {
    const { headerRow, mapping, built } = await load(await workbook({ S: [['Đại tá', 'Nguyễn Văn An', 'Chỉ huy'], ['Thiếu tá', 'Lê Bình', 'Phó']] }));
    expect(headerRow).toBe(-1);
    expect(mapping).toEqual({ rank: 0, name: 1, role: 2, copies: -1 });
    expect(built.people).toHaveLength(2);
    expect(built.people[0].row).toBe(1);
  });
  it('turning "first row is a header" on later uses row 0', async () => {
    const { sheet } = await load(await workbook({ S: [['Cấp', 'Tên', 'Vụ'], ['A', 'B', 'C']] }), -1);
    expect(buildPeople(sheet.rows, 0, { rank: 0, name: 1, role: 2, copies: -1 }).people).toHaveLength(1);
  });
});

describe('big lists', () => {
  const big = (n: number): Cell[][] => [['Cấp bậc', 'Họ và tên', 'Chức vụ'], ...Array.from({ length: n }, (_, i) => ['Thiếu úy', `Người số ${i + 1}`, 'Chiến sĩ'] as Cell[])];
  it('reads 300 rows in order', async () => {
    const { built } = await load(await workbook({ S: big(300) }));
    expect(built.people).toHaveLength(300);
    expect(built.people[0].name).toBe('Người số 1');
    expect(built.people[299].name).toBe('Người số 300');
    expect(built.truncated).toBe(false);
  });
  it(`caps at ${MAX_PEOPLE} people and says how many there were`, async () => {
    const { built } = await load(await workbook({ S: big(620) }));
    expect(built.people).toHaveLength(MAX_PEOPLE);
    expect(built.truncated).toBe(true);
    expect(built.total).toBe(620);
  });
});

describe('several sheets', () => {
  it('reads every visible sheet with data and skips empty or hidden ones', async () => {
    const bytes = await workbook(
      { A: [['Cấp bậc', 'Họ và tên', 'Chức vụ'], ['x', 'y', 'z']], B: [[]], C: [['Cấp bậc', 'Họ và tên', 'Chức vụ'], ['p', 'q', 'r']] },
      (ws, name) => {
        if (name === 'C') ws.state = 'hidden';
      },
    );
    const sheets = await readWorkbook(bytes);
    expect(sheets.map((s: SheetData) => s.name)).toEqual(['A']);
  });
});

describe('CSV', () => {
  const enc = (s: string) => new TextEncoder().encode(s);
  it('comma, semicolon and tab; quotes; BOM; CRLF', async () => {
    const comma = 'Cấp bậc,Họ và tên,Chức vụ\r\nĐại tá,"Nguyễn, Văn An","Chỉ huy ""trưởng"""\r\nThiếu tá,Bình,Phó\r\n';
    const [a] = await readWorkbook(enc('﻿' + comma));
    expect(a.rows[1]).toEqual(['Đại tá', 'Nguyễn, Văn An', 'Chỉ huy "trưởng"']);
    expect(a.rows).toHaveLength(3);
    const [b] = await readWorkbook(enc(comma.replace(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/g, ';')));
    expect(b.rows[0]).toEqual(['Cấp bậc', 'Họ và tên', 'Chức vụ']);
    expect(detectDelimiter('a\tb\tc\n1\t2\t3')).toBe('\t');
  });
  it('a quoted cell may hold a line break', () => {
    expect(parseCsv('a,"x\ny",b\nc,d,e')).toEqual([['a', 'x\ny', 'b'], ['c', 'd', 'e']]);
  });
  it('falls back to Windows-1258 when the bytes are not UTF-8', () => {
    expect(decodeText(new Uint8Array([0xd0, 0x61, 0x69]))).toBe('Đai');
  });
  it('goes through the same mapping as xlsx', async () => {
    const [s] = await readWorkbook(enc('Họ tên;Chức danh;Quân hàm;Số lượng\nAn;Trợ lý;Đại úy;2\n'));
    const m = initialMapping(s.rows, detectHeaderRow(s.rows));
    expect(m).toEqual({ rank: 2, name: 0, role: 1, copies: 3 });
  });
});

describe('bad files', () => {
  it('not Excel: random bytes, an image', async () => {
    await expect(readWorkbook(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 13, 0, 1, 2, 3]))).rejects.toThrow(IMPORT_MESSAGES.unknown);
    expect(sniffFile(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]))).toBe('unknown');
  });
  it('empty file', async () => {
    await expect(readWorkbook(new Uint8Array())).rejects.toThrow(IMPORT_MESSAGES.empty);
    await expect(readWorkbook(new TextEncoder().encode(' \n \n'))).rejects.toThrow(IMPORT_MESSAGES.empty);
  });
  it('password protected / old .xls (OLE2 container)', async () => {
    const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, ...new Array(600).fill(0)]);
    await expect(readWorkbook(ole)).rejects.toThrow(IMPORT_MESSAGES.legacy);
  });
  it('a zip that is not a workbook (e.g. a Word file) or a damaged xlsx', async () => {
    await expect(readWorkbook(new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...new Array(300).fill(7)]))).rejects.toThrow(IMPORT_MESSAGES.broken);
    const good = await workbook({ S: [['Cấp bậc', 'Họ và tên', 'Chức vụ'], ['a', 'b', 'c']] });
    await expect(readWorkbook(good.slice(0, Math.floor(good.length / 2)))).rejects.toBeInstanceOf(ImportError);
  });
  it('a workbook whose sheets are all empty', async () => {
    await expect(readWorkbook(await workbook({ S: [[]] }))).rejects.toThrow(IMPORT_MESSAGES.noSheet);
  });
  it('every message is Vietnamese and says what to do', () => {
    for (const m of Object.values(IMPORT_MESSAGES)) expect(m).toMatch(/[ăâđêôơưáàảãạ]/i);
  });
});

describe('column helpers', () => {
  it('letters', () => {
    expect([0, 1, 25, 26, 27, 51, 52, 701, 702].map(columnLetter)).toEqual(['A', 'B', 'Z', 'AA', 'AB', 'AZ', 'BA', 'ZZ', 'AAA']);
  });
  it('select labels show the header or an example', () => {
    const rows = [['Cấp bậc', '', 'Họ và tên'], ['Đại tá', '', 'Nguyễn']];
    expect(columnLabel(rows, 0, 0)).toBe('Cột A · Cấp bậc');
    expect(columnLabel(rows, -1, 2)).toBe('Cột C · Họ và tên');
    expect(columnLabel([['x'], ['a very long example that has to be cut off here']], 0, 0)).toBe('Cột A · x');
    expect(columnLabel(rows, 0, 1)).toBe('Cột B');
  });
});

describe('template', () => {
  it('is read back by the importer: header detected, 4 columns mapped, two example rows', async () => {
    const [s] = await readWorkbook(await makeTemplate());
    const h = detectHeaderRow(s.rows);
    expect(h).toBe(0);
    const m = initialMapping(s.rows, h);
    expect(m).toEqual({ rank: 0, name: 1, role: 2, copies: 3 });
    const b = buildPeople(s.rows, h, m);
    expect(b.people).toHaveLength(2);
    expect(b.people[0]).toMatchObject({ rank: 'Đại tá', name: 'Nguyễn Văn An', role: 'Chỉ huy trưởng', copies: 1 });
  });
});
