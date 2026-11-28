export type PlateType = 'mica' | 'bronze';
export type PrintMode = 'single' | 'fold' | 'double';
export type PaletteId = 'std' | 'blue' | 'green';
export type PresetId = 'L' | 'S' | 'custom';

/** Everything that decides how a plate looks (shared by editor, import and export). */
export interface PlateStyle {
  type: PlateType;
  lines: 1 | 3;
  mode: PrintMode;
  fontId: string;
  paletteId: PaletteId; // mica only
  presetId: PresetId;
  customW: string; // cm as typed, may contain a comma
  customH: string;
  upper: boolean;
  autofit: boolean;
  // bronze only (free colours)
  textColor: string;
  frameColor: string;
  bgColor: string;
  frameLinked: boolean;
}

export interface PlateContent {
  rank: string;
  name: string;
  role: string;
  single: string;
}

export interface Person {
  id: string;
  /** row number in the sheet (1-based), for messages like "dòng 12" */
  row: number;
  rank: string;
  name: string;
  role: string;
  /** "Số bản" of this person, 1 by default */
  copies: number;
}

export type NoteLevel = 'ok' | 'warn' | 'err';
export interface FitNote {
  text: string;
  level: NoteLevel;
  field: 'rank' | 'name' | 'role' | 'single';
  kind?: 'shrink' | 'wrap' | 'overflow' | 'glyph' | 'empty';
  /** font-size ratio after shrinking (1 = base size), set when kind is 'shrink' */
  ratio?: number;
}
