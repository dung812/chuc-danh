export type PlateType = 'mica' | 'bronze';
/** 1 mặt, Gập đôi, 2 trang (dán): two sheets glued back to back, 2 mặt (duplex): one sheet printed on both sides. */
export type PrintMode = 'single' | 'fold' | 'double' | 'duplex';
export type PaletteId = 'std' | 'blue' | 'green';
/** A Mica plate uses one of the locked palettes or the free colours ('custom', same fields as the bronze plate). */
export type PaletteChoice = PaletteId | 'custom';
export type PresetId = 'L' | 'S' | 'custom';

/** Everything that decides how a plate looks (shared by editor, import and export). */
export interface PlateStyle {
  type: PlateType;
  lines: 1 | 3;
  mode: PrintMode;
  /** "2 mặt": draw the back page turned by 180°, for printers that flip the sheet the other way */
  flipBack: boolean;
  /** "2 mặt": the back shows the same text as the front (default) or the text of the "Mặt sau" boxes */
  backSame: boolean;
  fontId: string;
  paletteId: PaletteChoice; // mica only
  presetId: PresetId;
  customW: string; // cm as typed, may contain a comma
  customH: string;
  upper: boolean;
  autofit: boolean;
  // free colours: always used by bronze, and by mica when paletteId is 'custom'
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
