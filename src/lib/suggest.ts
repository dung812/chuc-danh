/** Suggestions for the "Cấp bậc" and "Chức vụ" boxes (a plain <datalist>: the user can always type anything else). */

/** Ranks, highest first. Names are the ones written on plates (Quân đội and Công an). */
export const RANKS: string[] = [
  'Đại tướng',
  'Thượng tướng',
  'Trung tướng',
  'Thiếu tướng',
  'Đại tá',
  'Thượng tá',
  'Trung tá',
  'Thiếu tá',
  'Đại úy',
  'Thượng úy',
  'Trung úy',
  'Thiếu úy',
  'Chuẩn úy',
  'Thượng sĩ',
  'Trung sĩ',
  'Hạ sĩ',
  'Binh nhất',
  'Binh nhì',
];

/** Common posts. The ones the user types are added after these (see addRecent). */
export const DEFAULT_ROLES: string[] = [
  'Tư lệnh',
  'Phó tư lệnh',
  'Chính ủy',
  'Phó chính ủy',
  'Chỉ huy trưởng',
  'Phó chỉ huy trưởng',
  'Tham mưu trưởng',
  'Phó tham mưu trưởng',
  'Chủ nhiệm chính trị',
  'Phó chủ nhiệm chính trị',
  'Chủ nhiệm hậu cần',
  'Chủ nhiệm kỹ thuật',
  'Sư đoàn trưởng',
  'Trung đoàn trưởng',
  'Tiểu đoàn trưởng',
  'Đại đội trưởng',
  'Chính trị viên',
  'Trưởng ban',
  'Phó trưởng ban',
  'Trưởng phòng',
  'Phó trưởng phòng',
  'Trợ lý',
];

export const MAX_RECENT = 40;
export const MAX_RECENT_LENGTH = 80;

const key = (s: string) => s.normalize('NFC').toLocaleLowerCase('vi');
const clean = (s: string) => s.normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, MAX_RECENT_LENGTH);

/** Puts `text` first in the list of recently used values (no duplicates, capped). Built-in suggestions are not stored. */
export function addRecent(list: string[], text: string, builtIn: readonly string[] = DEFAULT_ROLES): string[] {
  const t = clean(text);
  if (!t || builtIn.some((b) => key(b) === key(t))) return list;
  return [t, ...list.filter((x) => key(x) !== key(t))].slice(0, MAX_RECENT);
}

/** What the box offers: the user's own values first, then the built-in ones. */
export const roleSuggestions = (recent: string[]): string[] => [...recent, ...DEFAULT_ROLES];
