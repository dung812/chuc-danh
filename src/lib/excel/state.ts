import type { Person } from '../types';
import { buildPeople, detectHeaderRow, initialMapping, NO_MAPPING, type BuiltPeople, type ColumnMapping } from './parse';
import type { SheetData } from './read';

/** A loaded file and how the user (or the auto-detection) reads it. The people are always derived from this. */
export interface ImportState {
  fileName: string;
  sheets: SheetData[];
  sheetIndex: number;
  /** 0-based index of the header row inside the sheet, -1 = the file has no header row */
  headerRow: number;
  /** header row found by the auto-detection (-1 = none), used when the user turns "first row is a header" on */
  detectedHeaderRow: number;
  mapping: ColumnMapping;
}

export const currentSheet = (imp: ImportState): SheetData => imp.sheets[imp.sheetIndex];

function forSheet(imp: Pick<ImportState, 'fileName' | 'sheets'>, sheetIndex: number): ImportState {
  const rows = imp.sheets[sheetIndex].rows;
  const detected = detectHeaderRow(rows);
  return { fileName: imp.fileName, sheets: imp.sheets, sheetIndex, headerRow: detected, detectedHeaderRow: detected, mapping: initialMapping(rows, detected) };
}

/** Opens a file: the first sheet that gives people, with header and columns detected. */
export function initImport(fileName: string, sheets: SheetData[]): ImportState {
  const base = { fileName, sheets };
  const first = sheets.findIndex((_, i) => peopleOf(forSheet(base, i)).people.length > 0);
  return forSheet(base, first < 0 ? 0 : first);
}

export type ImportPatch = { sheetIndex?: number; headerOn?: boolean; mapping?: Partial<ColumnMapping> };

export function patchImport(imp: ImportState, p: ImportPatch): ImportState {
  if (p.sheetIndex !== undefined && p.sheetIndex !== imp.sheetIndex) return forSheet(imp, p.sheetIndex);
  let next = imp;
  if (p.headerOn !== undefined) {
    const headerRow = p.headerOn ? (imp.detectedHeaderRow >= 0 ? imp.detectedHeaderRow : 0) : -1;
    next = { ...next, headerRow, mapping: initialMapping(currentSheet(imp).rows, headerRow) };
  }
  if (p.mapping) next = { ...next, mapping: { ...next.mapping, ...p.mapping } };
  return next;
}

/** People of the current reading. Without a name column there is nobody (the screen asks for the column). */
export function peopleOf(imp: ImportState): BuiltPeople {
  if (imp.mapping.name < 0) return { people: [], skippedBlank: 0, truncated: false, total: 0 };
  return buildPeople(currentSheet(imp).rows, imp.headerRow, imp.mapping);
}

/** Rows that have everything the plate needs are selected at first; incomplete ones are left for the user to decide. */
export const defaultSelection = (people: Person[], complete: (p: Person) => boolean): string[] => people.filter(complete).map((p) => p.id);

export const emptyMapping = NO_MAPPING;
