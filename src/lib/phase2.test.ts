import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FontError, fontId, parseFontFile } from './customFonts';
import { defaultStyle } from './defaults';
import { FONTS } from './fonts';
import { glyphSetFromCodePoints, glyphSetFromRanges, missingGlyphs, missingVietnamese, VIETNAMESE_LETTERS } from './glyphs';
import { computeLayout } from './layout';
import { defaultPersisted, migrate, sanitize, STORAGE_VERSION } from './persist';
import { addSavedSize, checkCmInput, defaultSizeName, MAX_SAVED_SIZES, parseCm, plateSizeMm, removeSavedSize } from './size';
import { addTemplate, DEFAULT_TEMPLATES, MAX_TEMPLATES, normalizeTemplate, removeTemplate } from './templates';

const content = { rank: 'Đại tá', name: 'Trần Văn An', role: 'Chỉ huy trưởng', single: 'Ban tổ chức' };

describe('persistence', () => {
  it('uses the defaults when nothing is stored or the value is garbage', () => {
    for (const raw of [undefined, null, 42, 'oops', [], {}]) expect(sanitize(raw)).toEqual(defaultPersisted());
  });
  it('keeps valid saved values', () => {
    const saved = {
      style: { ...defaultStyle, type: 'bronze', fontId: 'times', presetId: 'S', mode: 'fold', upper: false },
      content: { rank: 'Thiếu tá', name: 'Lê Văn B', role: 'Trưởng ban', single: 'KHÁCH MỜI' },
      savedSizes: [{ id: 'a', name: 'Bàn họp', w: 200, h: 100 }],
      quickTemplates: ['BAN QUÂN LỰC'],
      paletteOverrides: { blue: { bg: '#102A66', fg: '#FFFFFF' } },
      backContent: { rank: '', name: '', role: 'Khách mời', single: '' },
      recentRoles: ['Chỉ huy trưởng cụm'],
    };
    expect(sanitize(saved)).toEqual(saved);
  });
  it('replaces invalid fields one by one instead of dropping everything', () => {
    const r = sanitize({
      style: { type: 'gold', lines: 2, fontId: 12, textColor: 'red', bgColor: '#123456', upper: 'yes', customW: 'x'.repeat(50) },
      content: { name: 'Ok', rank: 5 },
    });
    expect(r.style.type).toBe('mica');
    expect(r.style.lines).toBe(3);
    expect(r.style.fontId).toBe('sans');
    expect(r.style.textColor).toBe(defaultStyle.textColor);
    expect(r.style.bgColor).toBe('#123456');
    expect(r.style.upper).toBe(true);
    expect(r.style.customW).toHaveLength(12);
    expect(r.content.name).toBe('Ok');
    expect(r.content.rank).toBe(defaultPersisted().content.rank);
  });
  it('drops bad saved sizes and out-of-range ones', () => {
    const r = sanitize({
      savedSizes: [
        { id: 'a', name: 'ok', w: 240, h: 125 },
        { id: 'a', name: 'duplicate id', w: 100, h: 100 },
        { id: 'b', name: 'too small', w: 1, h: 100 },
        { id: 'c', name: 'too big', w: 5000, h: 100 },
        { id: 'd', name: 'string', w: '240', h: 100 },
        { name: 'no id', w: 100, h: 100 },
        'junk',
      ],
    });
    expect(r.savedSizes.map((x) => x.id)).toEqual(['a']);
  });
  it('keeps a template list the user emptied, but restores the defaults when it is missing', () => {
    expect(sanitize({ quickTemplates: [] }).quickTemplates).toEqual([]);
    expect(sanitize({}).quickTemplates).toEqual(DEFAULT_TEMPLATES);
    expect(sanitize({ quickTemplates: ['A', 'A', 7, '  b  ', ''] }).quickTemplates).toEqual(['A', 'b']);
  });
  it('migrate validates data from any older version', () => {
    expect(STORAGE_VERSION).toBe(5);
    expect(migrate({ style: { fontId: 'times' } }, 0).style.fontId).toBe('times');
    expect(migrate('broken', 0)).toEqual(defaultPersisted());
  });
  it('version 3 remembers a Mica plate with free colours; an unknown palette falls back to the default', () => {
    const saved = { style: { type: 'mica', paletteId: 'custom', bgColor: '#1F5A32', textColor: '#FFFFFF' } };
    const m = migrate(saved, 2).style;
    expect([m.type, m.paletteId, m.bgColor, m.textColor]).toEqual(['mica', 'custom', '#1F5A32', '#FFFFFF']);
    expect(sanitize({ style: { paletteId: 'purple' } }).style.paletteId).toBe('std');
    // version 4: "2 mặt" and the turned back page are remembered; older data gets the plain back page
    const v4 = migrate({ style: { mode: 'duplex', flipBack: true } }, 3).style;
    expect([v4.mode, v4.flipBack]).toEqual(['duplex', true]);
    expect(migrate({ style: { mode: 'double' } }, 3).style.flipBack).toBe(false);
    expect(sanitize({ style: { mode: 'triple', flipBack: 'yes' } }).style).toMatchObject({ mode: 'single', flipBack: false });
    // version 5: back page text and recent posts; older data has none and the back is the same as the front
    const v5 = migrate({ style: { mode: 'duplex' } }, 4);
    expect([v5.style.backSame, v5.backContent, v5.recentRoles]).toEqual([true, { rank: '', name: '', role: '', single: '' }, []]);
    const own = sanitize({ style: { backSame: false }, backContent: { role: 'Khách mời', name: 7 }, recentRoles: ['  Trưởng  đoàn ', 'trưởng đoàn', 5, 'Tư lệnh', ''] });
    expect(own.style.backSame).toBe(false);
    expect(own.backContent).toEqual({ rank: '', name: '', role: 'Khách mời', single: '' });
    // a built-in post is not stored again; blanks and duplicates (any case) are dropped
    expect(own.recentRoles).toEqual(['Trưởng đoàn']);
    // data saved before version 3 (locked palette) opens unchanged
    expect(migrate({ style: { paletteId: 'blue' } }, 2).style.paletteId).toBe('blue');
  });
});

describe('saved sizes', () => {
  const ids = () => 'id1';
  it('names a size "W × H cm" by default', () => {
    expect(defaultSizeName(205, 100)).toBe('20,5 × 10 cm');
  });
  it('adds a named size', () => {
    const r = addSavedSize([], '  Bàn họp ', 200, 100, ids);
    expect(r.added).toEqual({ id: 'id1', name: 'Bàn họp', w: 200, h: 100 });
    expect(r.list).toHaveLength(1);
  });
  it('falls back to the default name when the name is blank', () => {
    expect(addSavedSize([], '   ', 200, 100, ids).added!.name).toBe('20 × 10 cm');
  });
  it('rejects duplicates and the built-in presets', () => {
    const one = addSavedSize([], 'A', 200, 100, ids).list;
    expect(addSavedSize(one, 'B', 200, 100).reason).toBe('duplicate');
    expect(addSavedSize([], 'B', 240, 125).reason).toBe('duplicate');
    expect(addSavedSize([], 'B', 150, 90).reason).toBe('duplicate');
  });
  it('caps the list', () => {
    let list = [] as ReturnType<typeof addSavedSize>['list'];
    for (let i = 0; i < MAX_SAVED_SIZES; i++) list = addSavedSize(list, '', 100 + i, 100).list;
    expect(list).toHaveLength(MAX_SAVED_SIZES);
    expect(addSavedSize(list, '', 999, 100).reason).toBe('full');
  });
  it('removes by id', () => {
    const list = addSavedSize([], 'A', 200, 100, ids).list;
    expect(removeSavedSize(list, 'id1')).toEqual([]);
    expect(removeSavedSize(list, 'zzz')).toEqual(list);
  });
});

describe('size input validation', () => {
  it('accepts comma and dot decimals', () => {
    expect(parseCm('12,5')).toBe(12.5);
    expect(parseCm(' 12.5 ')).toBe(12.5);
    expect(checkCmInput('24')).toEqual({ ok: true, mm: 240 });
    expect(checkCmInput('12,3')).toEqual({ ok: true, mm: 123 });
  });
  it('rejects empty, text and out-of-range values with a message', () => {
    for (const bad of ['', '  ', 'abc', '24 cm', '-5', '1,2,3', '1e3', '1,9', '120,1', '0']) {
      const r = checkCmInput(bad);
      expect(r.ok, bad).toBe(false);
    }
    expect(checkCmInput('2')).toEqual({ ok: true, mm: 20 });
    expect(checkCmInput('120')).toEqual({ ok: true, mm: 1200 });
  });
  it('never returns floating point noise', () => {
    expect(plateSizeMm({ presetId: 'custom', customW: '12,3', customH: '20,1' })).toEqual({ w: 123, h: 201 });
  });
});

describe('quick templates', () => {
  it('ships the nine built-in boards', () => {
    expect(DEFAULT_TEMPLATES).toEqual(['BAN TỔ CHỨC', 'BAN CHÍNH TRỊ', 'BAN THAM MƯU', 'BAN HẬU CẦN', 'BAN KỸ THUẬT', 'ĐẠI BIỂU', 'KHÁCH MỜI', 'CHỦ TỌA', 'THƯ KÝ']);
  });
  it('adds a cleaned-up template at the end', () => {
    expect(addTemplate(['A'], '  ban   quân  lực ').list).toEqual(['A', 'ban quân lực']);
  });
  it('rejects empty and duplicate (case-insensitive, Vietnamese-aware) entries', () => {
    expect(addTemplate(['BAN TỔ CHỨC'], '   ').reason).toBe('empty');
    expect(addTemplate(['BAN TỔ CHỨC'], 'ban tổ chức').reason).toBe('duplicate');
  });
  it('caps the list and the length', () => {
    const full = Array.from({ length: MAX_TEMPLATES }, (_, i) => `T${i}`);
    expect(addTemplate(full, 'NEW').reason).toBe('full');
    expect(normalizeTemplate('x'.repeat(200))).toHaveLength(60);
  });
  it('removes a template', () => {
    expect(removeTemplate(['A', 'B'], 'A')).toEqual(['B']);
  });
});

describe('glyph check', () => {
  const latinOnly = glyphSetFromRanges('20-7e');
  it('lists the missing characters once, in order, ignoring spaces', () => {
    expect(missingGlyphs('NGUYỄN ƯỚC ƯỚC', latinOnly)).toEqual(['Ễ', 'Ư', 'Ớ']);
  });
  it('is empty when every character exists, or when there is no coverage data', () => {
    expect(missingGlyphs('HELLO 123', latinOnly)).toEqual([]);
    expect(missingGlyphs('ƯỚC', undefined)).toEqual([]);
  });
  it('composes decomposed Vietnamese (e + tone marks) before checking', () => {
    const decomposed = 'Ế'; // Ế typed as two keystrokes
    const withE = glyphSetFromCodePoints([...'Ế'].map((c) => c.codePointAt(0)!));
    expect(missingGlyphs(decomposed, withE)).toEqual([]);
  });
  it('knows the 148 Vietnamese letters', () => {
    expect(VIETNAMESE_LETTERS).toHaveLength(148);
    expect(missingVietnamese(latinOnly)).toHaveLength(148 - [...VIETNAMESE_LETTERS].filter((c) => c.codePointAt(0)! >= 0x20 && c.codePointAt(0)! <= 0x7e).length);
  });
  it('parses hex ranges', () => {
    const g = glyphSetFromRanges('20-22,28');
    expect([0x1f, 0x20, 0x22, 0x23, 0x28, 0x29].map((c) => g.has(c))).toEqual([false, true, true, false, true, false]);
  });
  it('every bundled font draws NGUYỄN THỊ HOÀNG DIỆP, ƯỚC and ĐẶNG', () => {
    for (const f of FONTS) {
      for (const t of ['NGUYỄN THỊ HOÀNG DIỆP', 'ƯỚC', 'ĐẶNG']) expect(missingGlyphs(t, f.glyphs), `${f.id} ${t}`).toEqual([]);
    }
  });
  it('bundled fonts report characters they do not have (Cyrillic is not imported)', () => {
    for (const f of FONTS) expect(missingGlyphs('Ж', f.glyphs), f.id).toEqual(['Ж']);
  });
});

describe('glyph warning in the layout', () => {
  const font = { ...FONTS[0], id: 'cf-test', glyphs: glyphSetFromRanges('20-7e') };
  // register through the same registry the app uses
  it('reports the missing letters as an error note (after upper-casing)', async () => {
    const { registerCustomFont } = await import('./fonts');
    registerCustomFont(font);
    const l = computeLayout({ ...defaultStyle, fontId: 'cf-test' }, { rank: 'Dai ta', name: 'Nguyễn Thị Diệp', role: 'Truong ban', single: '' });
    expect(l.missing).toEqual(['Ễ', 'Ị', 'Ệ']);
    const note = l.notes.find((n) => n.kind === 'glyph')!;
    expect(note.level).toBe('err');
    expect(note.field).toBe('name');
    expect(note.text).toBe('Font Sans-serif đậm thiếu chữ: Ễ Ị Ệ');
  });
  it('is silent for text the bundled default font can draw', () => {
    const l = computeLayout(defaultStyle, { ...content, name: 'NGUYỄN THỊ HOÀNG DIỆP' });
    expect(l.missing).toEqual([]);
    expect(l.notes.some((n) => n.kind === 'glyph')).toBe(false);
  });
});

describe('empty text', () => {
  it('shows a faded hint for each empty field and a warning note', () => {
    const l = computeLayout(defaultStyle, { rank: '', name: '  ', role: 'Trưởng ban', single: '' });
    const hint = (f: string) => l.lines.find((x) => x.field === f)!;
    expect(hint('rank')).toMatchObject({ text: 'CẤP BẬC', placeholder: true });
    expect(hint('name')).toMatchObject({ text: 'HỌ VÀ TÊN', placeholder: true });
    expect(hint('role').placeholder).toBeUndefined();
    expect(l.notes.filter((n) => n.kind === 'empty').map((n) => n.text)).toEqual(['Chưa nhập cấp bậc', 'Chưa nhập họ và tên']);
  });
  it('one-line mode with nothing typed still draws a plate', () => {
    const l = computeLayout({ ...defaultStyle, lines: 1 }, { ...content, single: '' });
    expect(l.lines).toHaveLength(1);
    expect(l.lines[0]).toMatchObject({ text: 'NỘI DUNG', placeholder: true });
  });
});

describe('text normalisation', () => {
  it('turns separate tone marks into composed letters', () => {
    const l = computeLayout(defaultStyle, { ...content, name: 'Trần Văn An' });
    expect(l.lines.find((x) => x.field === 'name')!.text).toBe('TRẦN VĂN AN');
  });
});

describe('font files', () => {
  const file = (name: string) => {
    const b = readFileSync(`node_modules/@fontsource/anton/files/${name}`);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  };
  it('reads the glyph coverage of a font without Vietnamese and names the missing letters', async () => {
    const p = await parseFontFile(file('anton-latin-400-normal.woff'));
    const g = glyphSetFromCodePoints(p.codePoints);
    const miss = missingVietnamese(g);
    expect(miss.length).toBeGreaterThan(100);
    expect(miss).toContain('Ư');
    expect(miss).toContain('Ạ');
    expect(missingGlyphs('HELLO', g)).toEqual([]);
    expect(missingGlyphs('ƯỚC', g)).toEqual(['Ư', 'Ớ']);
    expect(p.weight).toBe(400);
    expect(p.embeddable).toBe(true);
  });
  it('reads a font that does have the Vietnamese subset', async () => {
    const p = await parseFontFile(file('anton-vietnamese-400-normal.woff'));
    expect(missingGlyphs('ƯỚ Ặ', glyphSetFromCodePoints(p.codePoints))).toEqual([]);
  });
  it('rejects files that are not fonts', async () => {
    await expect(parseFontFile(new Uint8Array(5000).buffer)).rejects.toBeInstanceOf(FontError);
    await expect(parseFontFile(new Uint8Array(10).buffer)).rejects.toBeInstanceOf(FontError);
    await expect(parseFontFile(new TextEncoder().encode('hello'.repeat(500)).buffer as ArrayBuffer)).rejects.toBeInstanceOf(FontError);
  });
  it('gives the same file the same id and different files different ids', () => {
    expect(fontId(file('anton-latin-400-normal.woff'))).toBe(fontId(file('anton-latin-400-normal.woff')));
    expect(fontId(file('anton-latin-400-normal.woff'))).not.toBe(fontId(file('anton-vietnamese-400-normal.woff')));
    expect(fontId(file('anton-latin-400-normal.woff'))).toMatch(/^cf-/);
  });
});

describe('baseline', () => {
  it('centres the capitals of every line on the line centre (same on every platform)', () => {
    for (const f of FONTS) {
      const l = computeLayout({ ...defaultStyle, fontId: f.id }, content);
      for (const ln of l.lines) expect(ln.baseline - ln.cy, f.id).toBeCloseTo((f.capHeight / 2) * ln.fontSize, 9);
    }
  });
  it('has a plausible cap height for every bundled font', () => {
    for (const f of FONTS) expect(f.capHeight, f.id).toBeGreaterThan(0.5);
  });
});
