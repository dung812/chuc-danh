import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { deleteStoredFont, fontId, FontError, installFont, loadStoredFonts, MAX_CUSTOM_FONTS, MAX_FONT_BYTES, saveStoredFont, uninstallFont, type FontMeta } from './lib/customFonts';
import { applyPaletteOverrides, defaultPalette, type PaletteOverrides } from './lib/palettes';
import { normalizeHex } from './lib/color';
import type { PaletteId } from './lib/types';
import { defaultBack, defaultContent, defaultStyle } from './lib/defaults';
import { MAX_COPIES } from './lib/limits';
import { DEFAULT_FONT_ID, FONTS, isCustomFontId, type FontDef } from './lib/fonts';
import { defaultPersisted, migrate, sanitize, STORAGE_KEY, STORAGE_VERSION, type PersistedState } from './lib/persist';
import { addSavedSize, cmText, defaultSizeName, plateSizeMm, removeSavedSize, type SavedSize } from './lib/size';
import { addTemplate, DEFAULT_TEMPLATES, removeTemplate } from './lib/templates';
import type { PlateLayout } from './lib/layout';
import type { NUpGrid, SheetOptions } from './lib/sheet';
import { IMPORT_MESSAGES, MAX_FILE_BYTES } from './lib/excel/parse';
import { ImportError, readWorkbook } from './lib/excel/read';
import { addRecent } from './lib/suggest';
import { defaultSelection, initImport, patchImport, peopleOf, type ImportPatch, type ImportState } from './lib/excel/state';
import { missingField } from './lib/layout';
import type { PlateContent, PlateStyle, Person, PrintMode } from './lib/types';

export type Screen = 'editor' | 'import' | 'export';
export type Purpose = 'print' | 'shop';
export type ExportFormat = 'pdf' | 'zip' | 'svg' | 'png';

/** What the browser print view shows: plates already laid out, how many copies of each, and the sheet options. */
export interface PrintJob {
  items: { layout: PlateLayout; back?: PlateLayout; copies: number }[];
  mode: PrintMode;
  options: SheetOptions;
  /** several plates per sheet (see planPages) */
  nup?: NUpGrid | null;
}

/** Where the Export screen takes its plates from: the one plate being edited, or the Excel list. */
export type ExportSource = 'editor' | 'list';

export { MAX_COPIES };

export interface ExportOptions {
  purpose: Purpose;
  format: ExportFormat;
  color: 'rgb' | 'cmyk';
  outline: boolean;
  foldLine: boolean;
  crop: boolean;
  bleed: boolean;
  /** "Xếp nhiều biển trên một tờ" (PDF and printing of 1 mặt plates) and the sheet size it uses */
  nup: boolean;
  nupPaper: 'A4' | 'A3';
  fileName: string;
  /** resolution of PNG files */
  dpi: 300 | 600;
}

interface State {
  screen: Screen;
  style: PlateStyle;
  content: PlateContent;
  /** text of the back page in "2 mặt" when it differs from the front */
  backContent: PlateContent;
  /** named sizes the user saved ("Lưu kích thước này") */
  savedSizes: SavedSize[];
  /** 1-line quick templates ("Mẫu nhanh") */
  quickTemplates: string[];
  /** posts typed before ("Chức vụ" suggestions), newest first */
  recentRoles: string[];
  /** remembers a post for the suggestions */
  rememberRole: (text: string) => void;
  /** colours of the three Mica palettes as adjusted by the manager (empty = built-in colours) */
  paletteOverrides: PaletteOverrides;
  /** fonts added by the user (not persisted here: the files live in IndexedDB) */
  customFonts: FontDef[];
  /** The loaded Excel / CSV file and how it is read (null until the user opens one). Never saved: names stay in memory only. */
  imp: ImportState | null;
  importBusy: boolean;
  /** why the last file could not be read (Vietnamese, shown on the Import screen) */
  importError: string | null;
  /** people read from the file under the current reading, in file order */
  people: Person[];
  /** blank rows skipped / people dropped over the cap, for the notes on the Import screen */
  importNotes: { skippedBlank: number; truncated: boolean; total: number };
  selectedIds: string[];
  previewId: string;
  /** set when a new version of the app has been downloaded; calling it reloads into that version (see src/pwa.ts) */
  applyUpdate: (() => Promise<void>) | null;
  setApplyUpdate: (f: (() => Promise<void>) | null) => void;
  /** progress of a PDF being made, null when idle */
  exportProgress: { done: number; total: number } | null;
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
  /** changes the print mode; "2 mặt" also switches on crop marks and bleed (see DUPLEX_MARKS) */
  setMode: (mode: PrintMode) => void;
  patchContent: (p: Partial<PlateContent>) => void;
  patchBack: (p: Partial<PlateContent>) => void;
  /** typing in a size box switches to "Tuỳ chỉnh" and keeps the other dimension */
  setCustomSize: (axis: 'w' | 'h', value: string) => void;
  /** returns true when saved */
  saveSize: (name: string, wMm: number, hMm: number) => boolean;
  applySavedSize: (id: string) => void;
  deleteSavedSize: (id: string) => void;
  addQuickTemplate: (text: string) => boolean;
  deleteQuickTemplate: (text: string) => void;
  resetQuickTemplates: () => void;
  /** returns false when a colour is not valid */
  setPaletteColors: (id: PaletteId, bg: string, fg: string) => boolean;
  resetPalette: (id: PaletteId) => void;
  resetAllPalettes: () => void;
  addFont: (data: ArrayBuffer, meta: FontMeta) => Promise<boolean>;
  removeFont: (id: string) => Promise<void>;
  initFonts: () => Promise<void>;
  loadFile: (file: File) => Promise<void>;
  setImportOptions: (p: ImportPatch) => void;
  clearImport: () => void;
  toggleSelected: (id: string) => void;
  selectIds: (ids: string[]) => void;
  setPersonCopies: (id: string, n: number) => void;
  /** moves a row of the list to the place of another row (drag and drop) */
  movePerson: (id: string, targetId: string) => void;
  /** moves a row up (-1) or down (+1) by one place (keyboard) */
  nudgePerson: (id: string, delta: -1 | 1) => void;
  /** back to the order of the file */
  resetOrder: () => void;
  setExportProgress: (p: { done: number; total: number } | null) => void;
  setPreview: (id: string) => void;
  toggleTip: () => void;
  patchExport: (p: Partial<ExportOptions>) => void;
  setPurpose: (p: Purpose) => void;
  notify: (msg: string) => void;
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * "2 mặt": the two sides of a duplex print are never perfectly on top of each other (printers shift by up to 1-2 mm),
 * so the background runs 3 mm past the cut line and crop marks show where to cut. Switched on with the mode.
 */
export const DUPLEX_MARKS = { crop: true, bleed: true } as const;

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

/** A copy of the list with the item at `from` taken out and put at index `to`. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const out = [...list];
  const [x] = out.splice(from, 1);
  out.splice(to, 0, x);
  return out;
}

const isComplete = (style: PlateStyle) => (p: Person) => !missingField(style, { rank: p.rank, name: p.name, role: p.role, single: p.name });

/** People, notes and the first selection for an import reading. */
function fromImport(imp: ImportState, style: PlateStyle) {
  const built = peopleOf(imp);
  return {
    people: built.people,
    importNotes: { skippedBlank: built.skippedBlank, truncated: built.truncated, total: built.total },
    selectedIds: defaultSelection(built.people, isComplete(style)),
    previewId: built.people[0]?.id ?? '',
  };
}

export const useStore = create<State>()(
  persist(
    (set, get) => ({
  screen: 'editor',
  style: defaultStyle,
  content: defaultContent,
  backContent: defaultBack,
  savedSizes: [],
  quickTemplates: [...DEFAULT_TEMPLATES],
  paletteOverrides: {},
  recentRoles: [],
  rememberRole: (text) => set((s) => ({ recentRoles: addRecent(s.recentRoles, text) })),
  customFonts: [],
  imp: null,
  importBusy: false,
  importError: null,
  people: [],
  importNotes: { skippedBlank: 0, truncated: false, total: 0 },
  selectedIds: [],
  previewId: '',
  exportProgress: null,
  applyUpdate: null,
  setApplyUpdate: (applyUpdate) => set({ applyUpdate }),
  tip: false,
  copies: 1,
  exportSource: 'editor',
  printJob: null,
  export: { purpose: 'print', format: 'pdf', color: 'rgb', outline: false, foldLine: false, crop: false, bleed: false, nup: false, nupPaper: 'A4', fileName: 'bang-chuc-danh', dpi: 300 },
  toast: null,

  go: (screen) => set({ screen }),
  openExport: (exportSource) => set({ screen: 'export', exportSource }),
  setCopies: (n) => set({ copies: Math.min(MAX_COPIES, Math.max(1, Math.floor(Number.isFinite(n) ? n : 1))) }),
  setPrintJob: (printJob) => set({ printJob }),
  patchStyle: (p) => set((s) => ({ style: { ...s.style, ...p } })),
  setMode: (mode) => set((s) => ({ style: { ...s.style, mode }, export: mode === 'duplex' ? { ...s.export, ...DUPLEX_MARKS } : s.export })),
  patchContent: (p) => set((s) => ({ content: { ...s.content, ...p } })),
  patchBack: (p) => set((s) => ({ backContent: { ...s.backContent, ...p } })),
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
  setPaletteColors: (id, bg, fg) => {
    const b = normalizeHex(bg);
    const f = normalizeHex(fg);
    if (!b || !f) return false;
    const d = defaultPalette(id);
    const next = { ...get().paletteOverrides };
    // back to the built-in colours: no override is kept
    if (b === d.bg.toUpperCase() && f === d.fg.toUpperCase()) delete next[id];
    else next[id] = { bg: b, fg: f };
    applyPaletteOverrides(next);
    set({ paletteOverrides: next });
    return true;
  },
  resetPalette: (id) => {
    const next = { ...get().paletteOverrides };
    delete next[id];
    applyPaletteOverrides(next);
    set({ paletteOverrides: next });
  },
  resetAllPalettes: () => {
    applyPaletteOverrides({});
    set({ paletteOverrides: {} });
  },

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
  loadFile: async (file) => {
    set({ importBusy: true, importError: null });
    try {
      if (file.size > MAX_FILE_BYTES) throw new ImportError(IMPORT_MESSAGES.tooBig);
      const sheets = await readWorkbook(new Uint8Array(await file.arrayBuffer()));
      const imp = initImport(file.name, sheets);
      set({ imp, importBusy: false, ...fromImport(imp, get().style) });
    } catch (e) {
      // a failed attempt keeps the file that was already open
      set({ importBusy: false, importError: e instanceof ImportError ? e.message : IMPORT_MESSAGES.broken });
    }
  },
  setImportOptions: (p) => {
    const cur = get().imp;
    if (!cur) return;
    const imp = patchImport(cur, p);
    set({ imp, ...fromImport(imp, get().style) });
  },
  clearImport: () => set({ imp: null, importError: null, people: [], selectedIds: [], previewId: '', importNotes: { skippedBlank: 0, truncated: false, total: 0 } }),
  selectIds: (ids) => set({ selectedIds: ids }),
  setPersonCopies: (id, n) =>
    set((s) => ({ people: s.people.map((p) => (p.id === id ? { ...p, copies: Math.min(MAX_COPIES, Math.max(1, Math.floor(Number.isFinite(n) ? n : 1))) } : p)) })),
  movePerson: (id, targetId) =>
    set((s) => {
      const from = s.people.findIndex((p) => p.id === id);
      const to = s.people.findIndex((p) => p.id === targetId);
      if (from < 0 || to < 0 || from === to) return {};
      return { people: moveItem(s.people, from, to) };
    }),
  nudgePerson: (id, delta) =>
    set((s) => {
      const from = s.people.findIndex((p) => p.id === id);
      const to = from + delta;
      if (from < 0 || to < 0 || to >= s.people.length) return {};
      return { people: moveItem(s.people, from, to) };
    }),
  resetOrder: () => set((s) => ({ people: [...s.people].sort((a, b) => a.row - b.row) })),
  setExportProgress: (exportProgress) => set({ exportProgress }),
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
      partialize: (s): PersistedState => ({ style: s.style, content: s.content, backContent: s.backContent, savedSizes: s.savedSizes, quickTemplates: s.quickTemplates, paletteOverrides: s.paletteOverrides, recentRoles: s.recentRoles }),
      migrate: (persisted, version) => migrate(persisted, version),
      // validates on every load, so a corrupt or hand-edited value can never crash the app
      merge: (persisted, current) => {
        const merged = { ...current, ...(persisted === undefined ? defaultPersisted() : sanitize(persisted)) };
        applyPaletteOverrides(merged.paletteOverrides);
        // export options start fresh, but a remembered "2 mặt" brings its marks back
        return merged.style.mode === 'duplex' ? { ...merged, export: { ...merged.export, ...DUPLEX_MARKS } } : merged;
      },
    },
  ),
);

export { defaultContent, defaultStyle };
