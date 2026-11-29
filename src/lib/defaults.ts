import { DEFAULT_FONT_ID } from './fonts';
import type { PlateContent, PlateStyle } from './types';

export const defaultStyle: PlateStyle = {
  type: 'mica',
  lines: 3,
  mode: 'single',
  flipBack: false,
  backSame: true,
  fontId: DEFAULT_FONT_ID,
  paletteId: 'std',
  presetId: 'L',
  customW: '24',
  customH: '12,5',
  upper: true,
  autofit: true,
  textColor: '#D6AE3A',
  frameColor: '#D6AE3A',
  bgColor: '#7A1417',
  frameLinked: true,
};

/** Text of the back page when it differs from the front (empty boxes take the front text, see lib/back.ts). */
export const defaultBack: PlateContent = { rank: '', name: '', role: '', single: '' };

export const defaultContent: PlateContent = {
  rank: 'Đại tá',
  name: 'Trần Văn An',
  role: 'Phó chỉ huy trưởng - Trưởng đoàn',
  single: 'Ban tổ chức',
};
