/** Quick 1-line templates ("Mẫu nhanh") for conference plates. The list is editable and stored locally. */

export const DEFAULT_TEMPLATES: string[] = [
  'BAN TỔ CHỨC',
  'BAN CHÍNH TRỊ',
  'BAN THAM MƯU',
  'BAN HẬU CẦN',
  'BAN KỸ THUẬT',
  'ĐẠI BIỂU',
  'KHÁCH MỜI',
  'CHỦ TỌA',
  'THƯ KÝ',
];

export const MAX_TEMPLATES = 40;
export const MAX_TEMPLATE_LENGTH = 60;

/** Trim, collapse inner spaces, cap the length. Empty string means "not valid". */
export const normalizeTemplate = (text: string): string => text.normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, MAX_TEMPLATE_LENGTH);

const key = (s: string) => s.toLocaleUpperCase('vi');

export function addTemplate(list: string[], text: string): { list: string[]; reason?: 'empty' | 'duplicate' | 'full' } {
  const t = normalizeTemplate(text);
  if (!t) return { list, reason: 'empty' };
  if (list.some((x) => key(x) === key(t))) return { list, reason: 'duplicate' };
  if (list.length >= MAX_TEMPLATES) return { list, reason: 'full' };
  return { list: [...list, t] };
}

export const removeTemplate = (list: string[], text: string): string[] => list.filter((x) => x !== text);
