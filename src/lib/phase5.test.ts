import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { cmykPercent, hexToCmyk, normalizeHex, rgbToCmyk } from './color';
import { defaultStyle } from './defaults';
import { buildExport, type BuildItem } from './files/build';
import { asciiSlug, zipEntryName } from './files/names';
import { checkPngSize, crc32, injectDpi, pixelsFor, readPngInfo, PngError } from './files/png';
import { plateSvg } from './files/svg';
import coverage from './fontCoverage.generated.json';
import { FONTS, type FontDef } from './fonts';
import { glyphSetFromRanges } from './glyphs';
import { computeLayout } from './layout';
import { applyPaletteOverrides, getPalette, getPalettes, mergePalettes } from './palettes';
import { renderPdf } from './pdf/render';
import { renderColorTestPage } from './pdf/testPage';
import { FaceCache, type FontBytesProvider } from './pdf/text';
import { defaultPersisted, migrate, sanitize, sanitizeOverrides } from './persist';
import type { PlateContent, PlateStyle } from './types';
import { useStore } from '../store';

const cov = coverage as Record<string, { faces: { subset: string; ranges: string }[] }>;
const files: FontBytesProvider = async (font: FontDef) =>
  [...cov[font.id].faces].reverse().map((f) => ({
    bytes: new Uint8Array(readFileSync(`node_modules/@fontsource/${font.pkg}/files/${font.pkg}-${f.subset}-${font.weight}-normal.woff`)),
    owns: glyphSetFromRanges(f.ranges),
  }));

const none = { foldLine: false, crop: false, bleed: false };
const content: PlateContent = { rank: 'Đại tá', name: 'Nguyễn Thị Hoàng Diệp', role: 'Chỉ huy trưởng', single: 'Ban tổ chức' };
const layoutOf = (style: Partial<PlateStyle> = {}, c: Partial<PlateContent> = {}) => computeLayout({ ...defaultStyle, ...style }, { ...content, ...c });

/** All content-stream text of page 1. */
async function contentOf(bytes: Uint8Array): Promise<string> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const c = doc.getPage(0).node.Contents();
  const refs = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
  return refs.filter((s): s is PDFRawStream => s instanceof PDFRawStream).map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString('latin1')).join('\n');
}
async function textOf(bytes: Uint8Array, page = 1): Promise<string> {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, verbosity: 0 }).promise;
  return (await (await doc.getPage(page)).getTextContent()).items.map((i) => ('str' in i ? i.str : '')).join('');
}
const fontObjects = async (bytes: Uint8Array) =>
  (await PDFDocument.load(bytes, { updateMetadata: false })).context.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFDict && o.get(PDFName.of('Type')) === PDFName.of('Font')).length;

describe('RGB to CMYK', () => {
  it('white, black, and the plain formula for the plate colours', () => {
    expect(rgbToCmyk(255, 255, 255)).toEqual([0, 0, 0, 0]);
    expect(rgbToCmyk(0, 0, 0)).toEqual([0, 0, 0, 1]);
    expect(cmykPercent('#FFE500')).toEqual([0, 10, 100, 0]); // yellow: no black
    expect(cmykPercent('#E10F1A')).toEqual([0, 93, 88, 12]); // red
    expect(cmykPercent('#14357A')).toEqual([84, 57, 0, 52]); // blue
  });
  it('every channel stays inside 0..1', () => {
    for (const hex of ['#E10F1A', '#FFE500', '#14357A', '#1F5A32', '#FFFFFF', '#000000', '#7F7F7F', '#010203']) for (const v of hexToCmyk(hex)) expect(v >= 0 && v <= 1).toBe(true);
  });
  it('normalises hex input', () => {
    expect(normalizeHex('e10f1a')).toBe('#E10F1A');
    expect(normalizeHex(' #abc ')).toBe('#AABBCC');
    expect(normalizeHex('#12345')).toBeNull();
    expect(normalizeHex('red')).toBeNull();
  });
});

describe('calibrated palette colours', () => {
  it('sanitize keeps valid overrides, drops broken ones', () => {
    expect(sanitizeOverrides({ std: { bg: '#c8102e', fg: '#ffd100' }, blue: { bg: 'x', fg: '#FFFFFF' }, green: 5, other: { bg: '#000000', fg: '#FFFFFF' } })).toEqual({ std: { bg: '#C8102E', fg: '#FFD100' } });
    expect(sanitizeOverrides('junk')).toEqual({});
    expect(sanitize({}).paletteOverrides).toEqual({});
  });
  it('data saved by version 1 (no overrides) migrates to version 2 with none', () => {
    const v1 = { style: { fontId: 'times' }, content: {}, savedSizes: [], quickTemplates: ['A'] };
    const m = migrate(v1, 1);
    expect(m.paletteOverrides).toEqual({});
    expect(m.quickTemplates).toEqual(['A']);
    expect(defaultPersisted().paletteOverrides).toEqual({});
  });
  it('changes the colours of getPalette and of every layout, and reset brings the defaults back', () => {
    const s = useStore.getState();
    expect(getPalette('std').bg).toBe('#E10F1A');
    expect(s.setPaletteColors('std', 'c8102e', '#ffd100')).toBe(true);
    expect(getPalette('std')).toMatchObject({ bg: '#C8102E', fg: '#FFD100' });
    expect(getPalette('blue').bg).toBe('#14357A'); // the others are untouched
    const l = layoutOf({ paletteId: 'std' });
    expect([l.bg, l.textColor, l.frameColor]).toEqual(['#C8102E', '#FFD100', '#FFD100']);
    expect(useStore.getState().paletteOverrides.std).toEqual({ bg: '#C8102E', fg: '#FFD100' });
    useStore.getState().resetPalette('std');
    expect(getPalette('std').bg).toBe('#E10F1A');
    expect(layoutOf().bg).toBe('#E10F1A');
    expect(useStore.getState().paletteOverrides).toEqual({});
  });
  it('refuses a colour that is not a colour; setting the defaults again keeps no override', () => {
    const s = useStore.getState();
    expect(s.setPaletteColors('green', 'nope', '#FFFFFF')).toBe(false);
    expect(useStore.getState().paletteOverrides).toEqual({});
    s.setPaletteColors('green', '#000000', '#FFFFFF');
    s.setPaletteColors('green', '#1f5a32', '#ffe500');
    expect(useStore.getState().paletteOverrides).toEqual({});
  });
  it('resetAllPalettes clears all three', () => {
    const s = useStore.getState();
    s.setPaletteColors('std', '#111111', '#EEEEEE');
    s.setPaletteColors('blue', '#222222', '#EEEEEE');
    s.resetAllPalettes();
    expect(useStore.getState().paletteOverrides).toEqual({});
    expect(getPalettes().map((p) => p.bg)).toEqual(['#E10F1A', '#14357A', '#1F5A32']);
  });
  it('exports use the calibrated colour', async () => {
    applyPaletteOverrides({ std: { bg: '#C8102E', fg: '#FFD100' } });
    const svg = plateSvg(layoutOf(), 'single', none).svg;
    expect(svg).toContain('fill="#C8102E"');
    expect(svg).toContain('fill="#FFD100"');
    applyPaletteOverrides({});
    expect(mergePalettes({})[0].bg).toBe('#E10F1A');
  });
});

describe('file names inside a ZIP', () => {
  it('ASCII slug', () => {
    expect(asciiSlug('Nguyễn Thị Hoàng Diệp')).toBe('Nguyen-Thi-Hoang-Diep');
    expect(asciiSlug('Đặng Văn Quyết')).toBe('Dang-Van-Quyet');
    expect(asciiSlug('  ../..\\ <>:"|?* ')).toBe('bang');
    expect(asciiSlug('')).toBe('bang');
    expect(asciiSlug('x'.repeat(200))).toHaveLength(50);
  });
  it('numbered, zero padded, unique even for the same name', () => {
    expect(zipEntryName('Nguyễn Văn An', 0, 5, 'pdf')).toBe('01-Nguyen-Van-An.pdf');
    expect(zipEntryName('Nguyễn Văn An', 11, 150, 'svg')).toBe('012-Nguyen-Van-An.svg');
    const names = Array.from({ length: 300 }, (_, i) => zipEntryName('Lê An', i, 300, 'png'));
    expect(new Set(names).size).toBe(300);
    expect(names.every((n) => /^[\x20-\x7e]+$/.test(n) && !/[\\/:*?"<>|]/.test(n))).toBe(true);
  });
});

describe('PNG helpers', () => {
  it('pixel size = mm x dpi / 25.4', () => {
    expect([pixelsFor(240, 300), pixelsFor(125, 300), pixelsFor(240, 600), pixelsFor(125, 600)]).toEqual([2835, 1476, 5669, 2953]);
  });
  it('guards canvases a browser cannot make', () => {
    expect(checkPngSize(240, 125, 600)).toEqual({ w: 5669, h: 2953 });
    expect(() => checkPngSize(1200, 500, 600)).toThrow(PngError);
    expect(() => checkPngSize(300, 200, 600)).not.toThrow();
  });
  it('writes the dpi into the file and reads it back', () => {
    const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
    expect(readPngInfo(png)).toEqual({ w: 1, h: 1, dpi: null });
    const out = injectDpi(png, 300);
    expect(readPngInfo(out)).toEqual({ w: 1, h: 1, dpi: 300 });
    expect(readPngInfo(injectDpi(png, 600)).dpi).toBe(600);
    expect(out.length).toBe(png.length + 21);
  });
  it('crc32 is the standard one', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
});

describe('SVG', () => {
  const cache = new FaceCache(files);
  it('is sized in mm and keeps real text with the font family', () => {
    const r = plateSvg(layoutOf(), 'single', none);
    expect(r.svg).toContain('width="240mm" height="125mm"');
    expect(r.svg).toContain('<text');
    expect(r.svg).toContain('font-family="Anton, Impact, sans-serif"');
    expect(r.svg).toContain('NGUYỄN THỊ HOÀNG DIỆP');
    expect([r.w, r.h]).toEqual([240, 125]);
  });
  it('escapes text and never writes the hint of an empty field', () => {
    const svg = plateSvg(layoutOf({}, { rank: '', name: 'A & B <x> "q"' }), 'single', none).svg;
    expect(svg).toContain('A &amp; B &lt;X&gt; &quot;Q&quot;');
    expect(svg).not.toContain('CẤP BẬC');
  });
  it('outlined text: paths from the font, no <text>', async () => {
    const faces = (await cache.get(layoutOf().font)).map((f) => f.fk);
    const svg = plateSvg(layoutOf(), 'single', none, faces).svg;
    expect(svg).not.toContain('<text');
    expect((svg.match(/<path /g) || []).length).toBe(3);
    expect(svg).toMatch(/<path d="M[\d. -]+[LQC]/);
  });
  it('bleed and crop marks make the canvas bigger and are drawn; fold shows both halves', () => {
    const r = plateSvg(layoutOf(), 'fold', { foldLine: true, crop: true, bleed: true });
    expect(r.w).toBe(260);
    expect(r.h).toBe(270);
    expect((r.svg.match(/<line /g) || []).length).toBe(8 + 2 + 1);
    expect(r.svg).toContain('rotate(180');
    expect(r.svg).toContain('stroke-dasharray="3 2"');
  });
  it('an uploaded font is named by its label, not by its internal id', () => {
    const f: FontDef = { ...FONTS[0], id: 'cf-xyz', label: "Times New Roman 'Bold'", custom: { source: 'upload', fileName: 'a.ttf', embeddable: true, missingVietnamese: [] } };
    expect(plateSvg({ ...layoutOf(), font: f }, 'single', none).svg).toContain("font-family=\"'Times New Roman Bold', sans-serif\"");
  });
});

describe('workshop PDF: outlined text and CMYK', () => {
  const job = (over: object = {}) => ({ items: [{ layout: layoutOf(), copies: 1 }], mode: 'single' as const, options: none, ...over });
  it('outlined text: the PDF contains no font at all and no text operators, but does have the letters as paths', async () => {
    const bytes = await renderPdf(job({ outline: true }), files);
    expect(await fontObjects(bytes)).toBe(0);
    const c = await contentOf(bytes);
    expect(c).not.toMatch(/\bTf\b|\bTj\b|\bTJ\b/);
    expect((c.match(/ [lvcy]\n/g) || []).length).toBeGreaterThan(100); // outline segments of the glyphs
    expect(await textOf(bytes)).toBe('');
  });
  it('the normal PDF still has the font and real text', async () => {
    const bytes = await renderPdf(job(), files);
    expect(await fontObjects(bytes)).toBeGreaterThan(0);
    expect(await textOf(bytes)).toContain('NGUYỄN');
  });
  it('CMYK: only DeviceCMYK colour operators, with the documented values', async () => {
    const bytes = await renderPdf(job({ color: 'cmyk' }), files);
    const c = await contentOf(bytes);
    expect(c).toMatch(/ k\n/);
    expect(c).toMatch(/ K\n/); // stroke colour of the frame
    expect(c).not.toMatch(/ rg\n| RG\n| g\n| G\n/);
    const [cc, m, y, k] = hexToCmyk('#E10F1A');
    expect(c).toContain(`${cc} ${m} ${y} ${k} k`.replace(/ 0 k/, ' 0 k'));
    // text colour (yellow): C 0, Y 1
    expect(c).toMatch(/\n0 0\.1\d+ 1 0 k\n/);
  });
  it('RGB stays the default', async () => {
    const c = await contentOf(await renderPdf(job(), files));
    expect(c).toMatch(/ rg\n/);
    expect(c).not.toMatch(/ k\n/);
  });
  it('CMYK marks are K100 black, the fold line is white (no ink)', async () => {
    const c = await contentOf(await renderPdf(job({ color: 'cmyk', mode: 'fold', options: { foldLine: true, crop: true, bleed: true }, outline: true }), files));
    expect(c).toContain('0 0 0 1 K');
    expect(c).toContain('0 0 0 0 K');
  });
  it('outline works for a folded sheet and for several copies', async () => {
    const bytes = await renderPdf(job({ mode: 'fold', outline: true, items: [{ layout: layoutOf(), copies: 2 }] }), files);
    expect((await PDFDocument.load(bytes, { updateMetadata: false })).getPageCount()).toBe(2);
    expect(await fontObjects(bytes)).toBe(0);
  });
});

describe('colour test page', () => {
  it('A4, the three palettes with their hex values and CMYK, in the font with Vietnamese', async () => {
    const bytes = await renderColorTestPage(mergePalettes({}), 'rgb', files);
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    expect(doc.getPageCount()).toBe(1);
    const t = await textOf(bytes);
    for (const s of ['Trang test màu', 'Chuẩn · đỏ, vàng', 'Hội nghị · xanh dương', '#E10F1A', '#FFE500', '#14357A', '#1F5A32', 'ĐẠI TÁ', 'C0 M93 Y88 K12']) expect(t).toContain(s);
    const { width, height } = doc.getPage(0).getSize();
    expect([Math.round((width * 25.4) / 72), Math.round((height * 25.4) / 72)]).toEqual([210, 297]);
  });
  it('shows calibrated colours and can be made in CMYK', async () => {
    const bytes = await renderColorTestPage(mergePalettes({ std: { bg: '#C8102E', fg: '#FFD100' } }), 'cmyk', files);
    expect(await textOf(bytes)).toContain('#C8102E');
    expect(await contentOf(bytes)).toMatch(/ k\n/);
  });
});

describe('building files', () => {
  const people = ['Nguyễn Văn Ân', 'Trần Thị Bình', 'Nguyễn Văn Ân'];
  const items: BuildItem[] = people.map((name, i) => ({ layout: layoutOf({}, { name }), copies: i + 1, name }));
  const req = (format: 'pdf' | 'zip' | 'svg' | 'png', over: object = {}) => ({ items, format, mode: 'single' as const, options: none, color: 'rgb' as const, outline: false, dpi: 300, baseName: 'ds', ...over });
  it('ZIP of PDFs: one per person with that person\'s copies, numbered names, even for equal names', async () => {
    const calls: number[][] = [];
    const r = await buildExport(req('zip'), files, (d, t) => calls.push([d, t]));
    expect(r.fileName).toBe('ds.zip');
    expect(r.files).toBe(3);
    const z = unzipSync(new Uint8Array(await r.blob.arrayBuffer()));
    expect(Object.keys(z)).toEqual(['01-Nguyen-Van-An.pdf', '02-Tran-Thi-Binh.pdf', '03-Nguyen-Van-An.pdf']);
    const pages = await Promise.all(Object.values(z).map(async (b) => (await PDFDocument.load(b, { updateMetadata: false })).getPageCount()));
    expect(pages).toEqual([1, 2, 3]);
    expect(calls[calls.length - 1]).toEqual([3, 3]);
  });
  it('ZIP of PDFs with outlines and CMYK', async () => {
    const r = await buildExport(req('zip', { outline: true, color: 'cmyk' }), files);
    const z = unzipSync(new Uint8Array(await r.blob.arrayBuffer()));
    const first = Object.values(z)[0];
    expect(await fontObjects(first)).toBe(0);
    expect(await contentOf(first)).toMatch(/ k\n/);
  });
  it('SVG: a ZIP for several people, the bare file for one', async () => {
    const many = await buildExport(req('svg'), files);
    expect(many.fileName).toBe('ds-svg.zip');
    const z = unzipSync(new Uint8Array(await many.blob.arrayBuffer()));
    expect(Object.keys(z)).toEqual(['01-Nguyen-Van-An.svg', '02-Tran-Thi-Binh.svg', '03-Nguyen-Van-An.svg']);
    expect(strFromU8(z['02-Tran-Thi-Binh.svg'])).toContain('TRẦN THỊ BÌNH');
    const one = await buildExport(req('svg', { items: items.slice(0, 1) }), files);
    expect(one.fileName).toBe('ds.svg');
    expect(await one.blob.text()).toMatch(/^<svg xmlns=/);
    expect(one.blob.type).toBe('image/svg+xml');
  });
  it('SVG with outlines has no <text>', async () => {
    const r = await buildExport(req('svg', { items: items.slice(0, 1), outline: true }), files);
    const s = await r.blob.text();
    expect(s).not.toContain('<text');
    expect(s).toContain('<path');
  });
  it('one merged PDF still works with the new options', async () => {
    const r = await buildExport(req('pdf', { color: 'cmyk', outline: true }), files);
    expect(r.fileName).toBe('ds.pdf');
    const bytes = new Uint8Array(await r.blob.arrayBuffer());
    expect((await PDFDocument.load(bytes, { updateMetadata: false })).getPageCount()).toBe(6);
  });
});
