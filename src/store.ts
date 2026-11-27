import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { deleteStoredFont, fontId, FontError, installFont, loadStoredFonts, MAX_CUSTOM_FONTS, MAX_FONT_BYTES, saveStoredFont, uninstallFont, type FontMeta } from './lib/customFonts';
import { defaultContent, defaultStyle } from './lib/defaults';
import { DEFAULT_FONT_ID, FONTS, isCustomFontId, type FontDef } from './lib/fonts';
import { defaultPersisted, migrate, sanitize, STORAGE_KEY, STORAGE_VERSION, type PersistedState } from './lib/persist';
import { addSavedSize, cmText, defaultSizeName, plateSizeMm, removeSavedSize, type SavedSize } from './lib/size';
import { addTemplate, DEFAULT_TEMPLATES, removeTemplate } from './lib/templates';
import type { PlateLayout } from './lib/layout';
import type { SheetOptions } from './lib/sheet';
import type { PlateContent, PlateStyle, Person, PrintMode } from './lib/types';

export type Screen = 'editor' | 'import' | 'export';
export type Purpose = 'print' | 'shop';
export type ExportFormat = 'pdf' | 'zip' | 'svg' | 'png';

/** What the browser print view shows: plates already laid out, how many copies of each, and the sheet options. */
export interface PrintJob {
  items: { layout: PlateLayout; copies: number }[];
  mode: PrintMode;
  options: SheetOptions;
}

/** Where the Export screen takes its plates from: the one plate being edited, or the Excel list. */
export type ExportSource = 'editor' | 'list';

export const MAX_COPIES = 200;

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
  /** named sizes the user saved ("Lưu kích thước này") */
  savedSizes: SavedSize[];
  /** 1-line quick templates ("Mẫu nhanh") */
  quickTemplates: string[];
  /** fonts added by the user (not persisted here: the files live in IndexedDB) */
  customFonts: FontDef[];
  people: Person[];
  selectedIds: string[];
  previewId: string;
  tip: boolean;
  /** "Số bản" of the plate in the editor */
  copies: number;
  exportSource: ExportSource;
  printJob: PrintJob | null;
  export: ExportOptions;
  toast: string | null;

  go: (s: Screen) => void;
  openExport: (source: ExportSource) => void;
  setCopies: (n: number) => void;
  setPrintJob: (j: PrintJob | null) => void;
  patchStyle: (p: Partial<PlateStyle>) => void;
  patchContent: (p: Partial<PlateContent>) => void;
  /** typing in a size box switches to "Tuỳ chỉnh" and keeps the other dimension */
  setCustomSize: (axis: 'w' | 'h', value: string) => void;
  /** returns true when saved */
  saveSize: (name: string, wMm: number, hMm: number) => boolean;
  applySavedSize: (id: string) => void;
  deleteSavedSize: (id: string) => void;
  addQuickTemplate: (text: string) => boolean;
  deleteQuickTemplate: (text: string) => void;
  resetQuickTemplates: () => void;
  addFont: (data: ArrayBuffer, meta: FontMeta) => Promise<boolean>;
  removeFont: (id: string) => Promise<void>;
  initFonts: () => Promise<void>;
  toggleSelected: (id: string) => void;
  setPreview: (id: string) => void;
  toggleTip: () => void;
  patchExport: (p: Partial<ExportOptions>) => void;
  setPurpose: (p: Purpose) => void;
  notify: (msg: string) => void;
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;

/** localStorage that never throws (private mode, storage disabled, quota full): the app just forgets instead of crashing. */
const safeStorage: StateStorage = {
  getItem: (name) => {
    try {
      return localStorage.getItem(name);
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    try {
      localStorage.setItem(name, value);
    } catch {
      /* ignore */
    }
  },
  removeItem: (name) => {
    try {
      localStorage.removeItem(name);
    } catch {
      /* ignore */
    }
  },
};

export const useStore = create<State>()(
  persist(
    (set, get) => ({
  screen: 'editor',
  style: defaultStyle,
  content: defaultContent,
  savedSizes: [],
  quickTemplates: [...DEFAULT_TEMPLATES],
  customFonts: [],
  people: samplePeople,
  selectedIds: samplePeople.filter((p) => p.rank && p.name && p.role).map((p) => p.id),
  previewId: 'p3',
  tip: false,
  copies: 1,
  exportSource: 'editor',
  printJob: null,
  export: { purpose: 'print', format: 'pdf', color: 'rgb', outline: false, foldLine: false, crop: false, bleed: false, fileName: 'bang-chuc-danh' },
  toast: null,

  go: (screen) => set({ screen }),
  openExport: (exportSource) => set({ screen: 'export', exportSource }),
  setCopies: (n) => set({ copies: Math.min(MAX_COPIES, Math.max(1, Math.floor(Number.isFinite(n) ? n : 1))) }),
  setPrintJob: (printJob) => set({ printJob }),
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
  saveSize: (name, w, h) => {
    const r = addSavedSize(get().savedSizes, name || defaultSizeName(w, h), w, h);
    if (!r.added) {
      get().notify(r.reason === 'full' ? 'Đã lưu đủ 30 kích thước. Xoá bớt một kích thước rồi lưu lại.' : 'Kích thước này đã có trong danh sách.');
      return false;
    }
    set({ savedSizes: r.list });
    get().notify(`Đã lưu kích thước ${r.added.name}.`);
    return true;
  },
  applySavedSize: (id) => {
    const z = get().savedSizes.find((x) => x.id === id);
    if (z) set((s) => ({ style: { ...s.style, presetId: 'custom', customW: cmText(z.w), customH: cmText(z.h) } }));
  },
  deleteSavedSize: (id) => set((s) => ({ savedSizes: removeSavedSize(s.savedSizes, id) })),
  addQuickTemplate: (text) => {
    const r = addTemplate(get().quickTemplates, text);
    if (r.reason === 'duplicate') get().notify('Mẫu này đã có.');
    else if (r.reason === 'full') get().notify('Đã đủ 40 mẫu. Xoá bớt một mẫu rồi thêm lại.');
    else if (!r.reason) {
      set({ quickTemplates: r.list });
      return true;
    }
    return false;
  },
  deleteQuickTemplate: (text) => set((s) => ({ quickTemplates: removeTemplate(s.quickTemplates, text) })),
  resetQuickTemplates: () => set({ quickTemplates: [...DEFAULT_TEMPLATES] }),

  addFont: async (data, meta) => {
    const { notify } = get();
    if (data.byteLength > MAX_FONT_BYTES) {
      notify('File font quá lớn (tối đa 30 MB).');
      return false;
    }
    const id = fontId(data);
    if (get().customFonts.some((f) => f.id === id)) {
      set((s) => ({ style: { ...s.style, fontId: id } }));
      notify('Font này đã có trong danh sách. Đã chọn lại.');
      return true;
    }
    if (get().customFonts.length >= MAX_CUSTOM_FONTS) {
      notify('Đã có 20 font của bạn. Xoá bớt một font rồi thêm lại.');
      return false;
    }
    let def: FontDef;
    try {
      def = await installFont({ id, data, ...meta });
    } catch (e) {
      notify(e instanceof FontError ? e.message : 'Không thêm được font này.');
      return false;
    }
    set((s) => ({ customFonts: [...s.customFonts, def], style: { ...s.style, fontId: id } }));
    try {
      await saveStoredFont({ id, data, ...meta, label: def.label });
    } catch {
      notify('Font dùng được trong lần mở này nhưng chưa lưu được vào máy (trình duyệt đang chặn lưu).');
      return true;
    }
    const miss = def.custom!.missingVietnamese;
    notify(miss.length ? `Đã thêm font. Cảnh báo: font thiếu ${miss.length} chữ tiếng Việt.` : 'Đã thêm font. Font đủ dấu tiếng Việt.');
    return true;
  },
  removeFont: async (id) => {
    uninstallFont(id);
    set((s) => ({ customFonts: s.customFonts.filter((f) => f.id !== id), style: s.style.fontId === id ? { ...s.style, fontId: DEFAULT_FONT_ID } : s.style }));
    try {
      await deleteStoredFont(id);
    } catch {
      /* the font is already gone from this session */
    }
  },
  initFonts: async () => {
    let stored: Awaited<ReturnType<typeof loadStoredFonts>> = [];
    try {
      stored = await loadStoredFonts();
    } catch {
      /* no IndexedDB: custom fonts simply are not remembered */
    }
    const defs: FontDef[] = [];
    for (const f of stored) {
      try {
        defs.push(await installFont(f));
      } catch {
        deleteStoredFont(f.id).catch(() => undefined);
      }
    }
    const id = get().style.fontId;
    const known = defs.some((f) => f.id === id) || FONTS.some((f) => f.id === id);
    set((s) => ({ customFonts: defs, style: known ? s.style : { ...s.style, fontId: DEFAULT_FONT_ID } }));
    if (!known && isCustomFontId(id)) get().notify('Font bạn dùng lần trước không còn trên máy này. Đã chuyển về font mặc định.');
  },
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
    toastTimer = setTimeout(() => get().toast === msg && set({ toast: null }), 4500);
  },
    }),
    {
      name: STORAGE_KEY,
      version: STORAGE_VERSION,
      storage: createJSONStorage(() => safeStorage),
      // only what the user would want back next time; screens, the sample list and export tweaks start fresh
      partialize: (s): PersistedState => ({ style: s.style, content: s.content, savedSizes: s.savedSizes, quickTemplates: s.quickTemplates }),
      migrate: (persisted, version) => migrate(persisted, version),
      // validates on every load, so a corrupt or hand-edited value can never crash the app
      merge: (persisted, current) => ({ ...current, ...(persisted === undefined ? defaultPersisted() : sanitize(persisted)) }),
    },
  ),
);

export { defaultContent, defaultStyle };
