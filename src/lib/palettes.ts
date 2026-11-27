import type { PaletteId } from './types';

/** Locked colour sets for "Mica để bàn". Hex values are screen estimates until the print test (Phase 5). */
export interface Palette {
  id: PaletteId;
  title: string;
  desc: string;
  bg: string;
  fg: string; // text and frame
}

export const PALETTES: Palette[] = [
  { id: 'std', title: 'Chuẩn · đỏ, vàng', desc: 'Nền đỏ tươi, chữ và khung vàng tươi', bg: '#E10F1A', fg: '#FFE500' },
  { id: 'blue', title: 'Hội nghị · xanh dương', desc: 'Nền xanh dương đậm, chữ và khung trắng', bg: '#14357A', fg: '#FFFFFF' },
  { id: 'green', title: 'Hội nghị · xanh lá', desc: 'Nền xanh quân phục, chữ và khung vàng', bg: '#1F5A32', fg: '#FFE500' },
];

export const getPalette = (id: PaletteId): Palette => PALETTES.find((p) => p.id === id) ?? PALETTES[0];

/** Free colour choices for "Đồng đế gỗ". */
export const BRONZE_TEXT_SWATCHES: [string, string][] = [
  ['#D6AE3A', 'Vàng kim'],
  ['#FFE500', 'Vàng tươi'],
  ['#FFFFFF', 'Trắng'],
  ['#1F1D1A', 'Đen'],
  ['#E10F1A', 'Đỏ tươi'],
];
export const BRONZE_BG_SWATCHES: [string, string][] = [
  ['#7A1417', 'Đỏ đô'],
  ['#E10F1A', 'Đỏ tươi'],
  ['#4A2A18', 'Nâu gụ'],
  ['#14357A', 'Xanh dương'],
  ['#1F1D1A', 'Đen'],
];
