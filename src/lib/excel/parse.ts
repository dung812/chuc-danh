import { MAX_COPIES } from '../limits';
import type { Person } from '../types';

/**
 * Pure helpers for the Excel / CSV import (no exceljs here, so they are easy to unit-test): cleaning cell text,
 * finding the header row and the columns, turning rows into people.
 */

export const MAX_PEOPLE = 500;
/** Rows read from a sheet before giving up (blank rows included). */
export const MAX_RAW_ROWS = 3000;
export const MAX_COLUMNS = 40;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

export type Field = 'rank' | 'name' | 'role' | 'copies';
/** Column index (0-based) per field, -1 = not used. */
export type ColumnMapping = Record<Field, number>;
export const NO_MAPPING: ColumnMapping = { rank: -1, name: -1, role: -1, copies: -1 };

/** Cell text as the user sees it: NFC, no-break spaces and line breaks become one space, trimmed. */
export const cleanCell = (v: string): string =>
  v
    .normalize('NFC')
    .replace(/[   ​﻿]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** "Họ và Tên:" -> "ho va ten": lower case, no accents (đ -> d), no punctuation. For matching headers only. */
export const fold = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Which field does a header text mean? Exact phrases first, then phrases inside a longer label ("Chức vụ (đơn vị)"). */
export function fieldOfHeader(label: string): Field | null {
  const f = fold(label);
  if (!f) return null;
  const exact: Record<string, Field> = {
    'cap bac': 'rank', 'quan ham': 'rank', cap: 'rank', ham: 'rank', 'cap bac quan ham': 'rank', 'cap bac ham': 'rank',
    'ho va ten': 'name', 'ho ten': 'name', ten: 'name', 'ho va ten dem': 'name', 'ho ten dem': 'name', name: 'name', 'full name': 'name', 'ten day du': 'name',
    'chuc vu': 'role', 'chuc danh': 'role', 'chuc vu chuc danh': 'role', 'chuc vu dang': 'role', role: 'role', position: 'role',
    'so ban': 'copies', 'so luong': 'copies', sl: 'copies', 'so luong ban': 'copies', copies: 'copies', 'so luong in': 'copies', 'so ban in': 'copies',
  };
  if (exact[f]) return exact[f];
  if (/\bcap bac\b|\bquan ham\b/.test(f)) return 'rank';
  if (/\bchuc vu\b|\bchuc danh\b/.test(f)) return 'role';
  if (/\bho (va )?ten\b/.test(f)) return 'name';
  if (/\bso ban\b|\bso luong\b/.test(f)) return 'copies';
  return null;
}

/** Column per field read from one header row (first column wins when two columns mean the same thing). */
export function mappingFromHeader(header: string[]): ColumnMapping {
  const m = { ...NO_MAPPING };
  header.forEach((h, i) => {
    const f = fieldOfHeader(h);
    if (f && m[f] < 0) m[f] = i;
  });
  return m;
}

const count = (m: ColumnMapping) => (['rank', 'name', 'role'] as const).filter((f) => m[f] >= 0).length;

/** Looks at the first rows for the header: the first row that names at least 2 of rank / name / role (or "Họ tên" alone). -1 = none. */
export function detectHeaderRow(rows: string[][], scan = 12): number {
  for (let i = 0; i < Math.min(rows.length, scan); i++) {
    const m = mappingFromHeader(rows[i]);
    if (count(m) >= 2 || (m.name >= 0 && rows[i].filter((c) => c.trim()).length <= 3)) return i;
  }
  return -1;
}

/**
 * Starting point for the mapping UI. With a header: by header names, any field still unknown stays "not used"
 * (the user picks it). Without a header: the first columns in the order Cấp bậc, Họ và tên, Chức vụ.
 */
export function initialMapping(rows: string[][], headerRow: number): ColumnMapping {
  if (headerRow >= 0) {
    const m = mappingFromHeader(rows[headerRow] ?? []);
    // a header that only names the name column: the two columns next to it are most likely rank and role? no: do not guess
    return m;
  }
  const used = columnsWithData(rows);
  const [a, b, c] = used;
  return { rank: a ?? -1, name: b ?? -1, role: c ?? -1, copies: -1 };
}

/** Indexes of the columns that hold anything. */
export function columnsWithData(rows: string[][]): number[] {
  const out = new Set<number>();
  for (const r of rows) r.forEach((c, i) => c.trim() && out.add(i));
  return [...out].sort((a, b) => a - b);
}

export const columnLetter = (i: number): string => {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};

/** "Cột B · Cấp bậc" for the mapping selects: the header text, or an example from the first data row. */
export function columnLabel(rows: string[][], headerRow: number, col: number): string {
  const head = headerRow >= 0 ? cleanCell(rows[headerRow]?.[col] ?? '') : '';
  const example = head || cleanCell(rows.slice(headerRow + 1).find((r) => (r[col] ?? '').trim())?.[col] ?? '');
  const cut = example.length > 22 ? example.slice(0, 21) + '…' : example;
  return cut ? `Cột ${columnLetter(col)} · ${cut}` : `Cột ${columnLetter(col)}`;
}

/** "3", "03", " 2 ", "2.0" -> number in 1..MAX_COPIES; anything else -> 1. */
export function parseCopies(v: string | undefined): number {
  const n = Number(String(v ?? '').replace(',', '.').trim());
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(MAX_COPIES, Math.round(n));
}

export interface BuiltPeople {
  people: Person[];
  /** rows between the header and the end that were completely empty in the mapped columns */
  skippedBlank: number;
  /** more rows than MAX_PEOPLE: the rest were dropped */
  truncated: boolean;
  /** how many people the sheet has before the cap */
  total: number;
}

/** Rows -> people. Blank rows are skipped; a row with only some fields stays (it is shown as "thiếu ..."). */
export function buildPeople(rows: string[][], headerRow: number, m: ColumnMapping): BuiltPeople {
  const cell = (r: string[], i: number) => (i >= 0 ? cleanCell(r[i] ?? '') : '');
  const people: Person[] = [];
  let skippedBlank = 0;
  let total = 0;
  for (let i = headerRow + 1; i < rows.length; i++) {
    const r = rows[i];
    const rank = cell(r, m.rank);
    const name = cell(r, m.name);
    const role = cell(r, m.role);
    if (!rank && !name && !role) {
      skippedBlank++;
      continue;
    }
    total++;
    if (people.length >= MAX_PEOPLE) continue;
    people.push({ id: `r${i + 1}`, row: i + 1, rank, name, role, copies: m.copies >= 0 ? parseCopies(r[m.copies]) : 1 });
  }
  return { people, skippedBlank, truncated: total > MAX_PEOPLE, total };
}

/* ───────────────────────── CSV ───────────────────────── */

/** UTF-8 (with or without BOM), else Windows-1258 (Vietnamese ANSI, what Excel often writes). */
export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, '');
  } catch {
    try {
      return new TextDecoder('windows-1258').decode(bytes);
    } catch {
      return new TextDecoder('latin1').decode(bytes);
    }
  }
}

/** Comma, semicolon or tab: the one that appears most in the first lines (outside quotes is good enough here). */
export function detectDelimiter(text: string): string {
  const head = text.split(/\r?\n/).slice(0, 10).join('\n');
  const score = (d: string) => head.split(d).length - 1;
  return [',', ';', '\t'].map((d) => [d, score(d)] as const).sort((a, b) => b[1] - a[1])[0][0];
}

/** RFC 4180 style: quotes, doubled quotes, line breaks inside quotes. Stops after `maxRows`. */
export function parseCsv(text: string, delimiter = detectDelimiter(text), maxRows = MAX_RAW_ROWS): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let quoted = false;
  const endCell = () => {
    row.push(cur);
    cur = '';
  };
  const endRow = () => {
    endCell();
    rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length && rows.length < maxRows; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cur += '"';
          i++;
        } else quoted = false;
      } else cur += c;
    } else if (c === '"' && cur === '') quoted = true;
    else if (c === delimiter) endCell();
    else if (c === '\n') endRow();
    else if (c === '\r') {
      if (text[i + 1] === '\n') i++;
      endRow();
    } else cur += c;
  }
  if (cur !== '' || row.length) endRow();
  return rows.map((r) => r.slice(0, MAX_COLUMNS));
}

/* ───────────────────────── file type ───────────────────────── */

export type FileKind = 'xlsx' | 'csv' | 'legacy' | 'unknown' | 'empty';

/**
 * Looks at the first bytes, not the extension:
 * zip ("PK") = xlsx; OLE2 (D0 CF 11 E0) = old .xls OR an xlsx protected with a password; mostly text = csv.
 */
export function sniffFile(bytes: Uint8Array): FileKind {
  if (!bytes.length) return 'empty';
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return 'xlsx';
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) return 'legacy';
  const sample = bytes.subarray(0, 4096);
  let odd = 0;
  for (const b of sample) if (b === 0 || (b < 9) || (b > 13 && b < 32)) odd++;
  return odd === 0 ? 'csv' : 'unknown';
}

/** Messages shown to the user (Vietnamese, no jargon). */
export const IMPORT_MESSAGES = {
  tooBig: `File quá lớn (tối đa ${MAX_FILE_BYTES / 1024 / 1024} MB). Hãy chia nhỏ danh sách.`,
  empty: 'File này trống, không có dữ liệu.',
  unknown: 'File này không phải file Excel (.xlsx) hoặc CSV. Hãy mở bằng Excel, chọn Lưu thành .xlsx rồi chọn lại.',
  legacy: 'File Excel này đặt mật khẩu hoặc là định dạng cũ (.xls). Hãy mở bằng Excel, bỏ mật khẩu, chọn Lưu thành .xlsx rồi chọn lại.',
  broken: 'Không đọc được file này, có thể file bị lỗi. Hãy mở bằng Excel, lưu lại thành .xlsx rồi thử lại.',
  noData: 'Không thấy dòng dữ liệu nào trong file.',
  noSheet: 'File không có trang tính nào có dữ liệu.',
} as const;
