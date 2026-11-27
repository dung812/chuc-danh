import { create } from 'zustand';
import { DEFAULT_FONT_ID } from './lib/fonts';
import { cmText, plateSizeMm } from './lib/size';
import type { PlateContent, PlateStyle, Person } from './lib/types';

export type Screen = 'editor' | 'import' | 'export';
export type Purpose = 'print' | 'shop';
export type ExportFormat = 'pdf' | 'zip' | 'svg' | 'png';

export interface ExportOptions {
  purpose: Purpose;
  format: ExportFormat;
  color: 'rgb' | 'cmyk';
  outline: boolean;
  foldLine: boolean;
  crop: boolean;
  bleed: boolean;
  fileName: string;
}

const defaultStyle: PlateStyle = {
  type: 'mica',
  lines: 3,
  mode: 'single',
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

const defaultContent: PlateContent = {
  rank: 'Đại tá',
  name: 'Trần Văn An',
  role: 'Phó chỉ huy trưởng - Trưởng đoàn',
  single: 'Ban tổ chức',
};

/** Sample list for the Phase 1 demo. Phase 4 replaces it with the real Excel import. */
const samplePeople: Person[] = [
  ['Thiếu úy', 'Nguyễn Văn Ân', 'Phó trung đội trưởng'],
  ['Trung úy', 'Trần Quốc Hưng', 'Trung đội trưởng'],
  ['Thượng úy', 'Lê Hoàng Diệu', 'Chính trị viên'],
  ['Đại úy', 'Phạm Văn Minh', ''],
  ['Trung úy', 'Đặng Thị Ngọc Huyền', 'Trung đội phó'],
  ['Thiếu úy', 'Nguyễn Thị Hoàng Diệp Quỳnh', 'Phó trung đội trưởng'],
  ['Thượng úy', 'Vũ Đình Khôi', 'Đại đội phó'],
  ['Trung úy', 'Bùi Thanh Tùng', 'Trung đội trưởng'],
  ['Đại úy', 'Hoàng Minh Quân', 'Đại đội trưởng'],
  ['Thiếu úy', 'Lưu Thị Mỹ Duyên', 'Tiểu đội trưởng'],
].map(([rank, name, role], i) => ({ id: `p${i + 1}`, rank, name, role }));

interface State {
  screen: Screen;
  style: PlateStyle;
  content: PlateContent;
  people: Person[];
  selectedIds: string[];
  previewId: string;
  tip: boolean;
  export: ExportOptions;
  toast: string | null;

  go: (s: Screen) => void;
  patchStyle: (p: Partial<PlateStyle>) => void;
  patchContent: (p: Partial<PlateContent>) => void;
  /** typing in a size box switches to "Tuỳ chỉnh" and keeps the other dimension */
  setCustomSize: (axis: 'w' | 'h', value: string) => void;
  toggleSelected: (id: string) => void;
  setPreview: (id: string) => void;
  toggleTip: () => void;
  patchExport: (p: Partial<ExportOptions>) => void;
  setPurpose: (p: Purpose) => void;
  notify: (msg: string) => void;
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;

export const useStore = create<State>((set, get) => ({
  screen: 'editor',
  style: defaultStyle,
  content: defaultContent,
  people: samplePeople,
  selectedIds: samplePeople.filter((p) => p.rank && p.name && p.role).map((p) => p.id),
  previewId: 'p3',
  tip: false,
  export: { purpose: 'print', format: 'pdf', color: 'rgb', outline: false, foldLine: false, crop: false, bleed: false, fileName: 'bang-chuc-danh' },
  toast: null,

  go: (screen) => set({ screen }),
  patchStyle: (p) => set((s) => ({ style: { ...s.style, ...p } })),
  patchContent: (p) => set((s) => ({ content: { ...s.content, ...p } })),
  setCustomSize: (axis, value) =>
    set((s) => {
      const cur = plateSizeMm(s.style);
      const custom = s.style.presetId === 'custom';
      return {
        style: {
          ...s.style,
          presetId: 'custom',
          customW: axis === 'w' ? value : custom ? s.style.customW : cmText(cur.w),
          customH: axis === 'h' ? value : custom ? s.style.customH : cmText(cur.h),
        },
      };
    }),
  toggleSelected: (id) =>
    set((s) => ({ selectedIds: s.selectedIds.includes(id) ? s.selectedIds.filter((x) => x !== id) : [...s.selectedIds, id] })),
  setPreview: (previewId) => set({ previewId }),
  toggleTip: () => set((s) => ({ tip: !s.tip })),
  patchExport: (p) => set((s) => ({ export: { ...s.export, ...p } })),
  setPurpose: (purpose) =>
    set((s) => ({
      export: { ...s.export, purpose, format: 'pdf', ...(purpose === 'shop' ? { color: 'cmyk' as const, outline: true } : { color: 'rgb' as const, outline: false }) },
    })),
  notify: (msg) => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toast: msg });
    toastTimer = setTimeout(() => get().toast === msg && set({ toast: null }), 3200);
  },
}));
