import { describe, expect, it } from 'vitest';
import { defaultStyle } from './defaults';
import { effectiveMode, preflight, safeFileName, totalPages, type PlateItem } from './export';
import { FONTS } from './fonts';
import { computeLayout } from './layout';
import { glyphSetFromRanges } from './glyphs';
import { registerCustomFont } from './fonts';

const item = (over: Partial<PlateItem> = {}, style = defaultStyle, name = 'Trần Văn An'): PlateItem => ({
  name,
  layout: computeLayout(style, { rank: 'Đại tá', name, role: 'Chỉ huy', single: 'X' }),
  copies: 1,
  label: 'dòng 1',
  missing: null,
  ...over,
});

describe('file names', () => {
  it('replaces characters Windows refuses', () => {
    expect(safeFileName('Hội nghị: 2026/ban*')).toBe('Hội nghị- 2026-ban-');
    expect(safeFileName('a<b>c|d?e"f\\g')).toBe('a-b-c-d-e-f-g');
  });
  it('falls back for empty names and trims dots and spaces', () => {
    expect(safeFileName('   ')).toBe('bang-chuc-danh');
    expect(safeFileName('..')).toBe('bang-chuc-danh');
    expect(safeFileName('  bảng  1. ')).toBe('bảng 1');
  });
  it('caps the length', () => {
    expect(safeFileName('x'.repeat(300))).toHaveLength(80);
  });
});

describe('pages and modes', () => {
  it('counts pages: copies x pages per copy', () => {
    expect(totalPages([{ copies: 3 }], 'single')).toBe(3);
    expect(totalPages([{ copies: 3 }], 'double')).toBe(6);
    expect(totalPages([{ copies: 3 }, { copies: 1 }], 'duplex')).toBe(8);
    expect(totalPages([{ copies: 2 }, { copies: 1 }], 'fold')).toBe(3);
  });
  it('bronze is always single', () => {
    expect(effectiveMode({ type: 'bronze', mode: 'fold' })).toBe('single');
    expect(effectiveMode({ type: 'mica', mode: 'fold' })).toBe('fold');
    expect(effectiveMode({ type: 'bronze', mode: 'duplex' })).toBe('single');
  });
});

describe('preflight', () => {
  it('is quiet for a complete plate in a bundled font', () => {
    expect(preflight([item()], { embeds: true })).toEqual({ warnings: [], blocking: null });
  });
  it('warns about empty fields, naming them', () => {
    const p = preflight([item({ missing: 'họ tên', label: 'dòng 4' })], { embeds: true });
    expect(p.warnings).toHaveLength(1);
    expect(p.warnings[0]).toContain('họ tên');
    const many = preflight([item({ missing: 'họ tên' }), item({ missing: 'chức vụ' })], { embeds: true });
    expect(many.warnings[0]).toContain('2 bảng');
  });
  it('warns about characters the font cannot draw', () => {
    const font = { ...FONTS[0], id: 'cf-pre', label: 'Font thử', glyphs: glyphSetFromRanges('20-7e') };
    registerCustomFont(font);
    const p = preflight([item({}, { ...defaultStyle, fontId: 'cf-pre' }, 'Nguyễn')], { embeds: true });
    expect(p.warnings[0]).toMatch(/Font thử.*không có chữ.*Ễ/);
    expect(p.blocking).toBeNull();
  });
  it('refuses a PDF that embeds a font which forbids it; outlines, SVG, PNG and printing only warn', () => {
    const font = { ...FONTS[0], id: 'cf-lock', label: 'Font khoá', custom: { source: 'upload' as const, fileName: 'x.ttf', embeddable: false, missingVietnamese: [] } };
    registerCustomFont(font);
    const items = [item({}, { ...defaultStyle, fontId: 'cf-lock' })];
    expect(preflight(items, { embeds: true }).blocking).toContain('Font khoá');
    const soft = preflight(items, { embeds: false });
    expect(soft.blocking).toBeNull();
    expect(soft.warnings[0]).toContain('Font khoá');
  });
});
