import { readFileSync } from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { Duplex, PDFArray, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { defaultStyle } from '../defaults';
import coverage from '../fontCoverage.generated.json';
import { glyphSetFromRanges } from '../glyphs';
import { FONTS, type FontDef } from '../fonts';
import { computeLayout } from '../layout';
import { computeSheet, copySheets, duplexEdge, nupGrid, sheetMargin, type SheetOptions } from '../sheet';
import type { PlateContent, PlateStyle } from '../types';
import { PT_PER_MM, renderPdf, type FontBytesProvider, type PdfJob } from './render';

const cov = coverage as Record<string, { faces: { subset: string; ranges: string }[] }>;
/** Same files and ownership as the browser provider, read from node_modules. */
const files: FontBytesProvider = async (font: FontDef) =>
  [...cov[font.id].faces].reverse().map((f) => ({
    bytes: new Uint8Array(readFileSync(`node_modules/@fontsource/${font.pkg}/files/${font.pkg}-${f.subset}-${font.weight}-normal.woff`)),
    owns: glyphSetFromRanges(f.ranges),
  }));

const none: SheetOptions = { foldLine: false, crop: false, bleed: false };
const content: PlateContent = { rank: 'Đại tá', name: 'Nguyễn Thị Hoàng Diệp', role: 'Chỉ huy trưởng', single: 'Ban tổ chức' };
const layoutOf = (style: Partial<PlateStyle> = {}, c: Partial<PlateContent> = {}) => computeLayout({ ...defaultStyle, ...style }, { ...content, ...c });
const job = (over: Partial<PdfJob> & { style?: Partial<PlateStyle>; copies?: number; c?: Partial<PlateContent> } = {}): PdfJob => ({
  items: [{ layout: layoutOf(over.style, over.c), copies: over.copies ?? 1 }],
  mode: over.mode ?? 'single',
  options: over.options ?? none,
});

/** Content stream text without the per-page font resource names (pdf-lib makes them unique per page). */
const norm = (t: string) => t.replace(/\/[\w-]+-\d+ (?=[\d.]+ Tf)/g, '/F ');

/** Rectangles (x y w h re) of the first page's content stream, in points. */
async function rects(bytes: Uint8Array, pageIndex = 0) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const page = doc.getPage(pageIndex);
  const contents = page.node.Contents();
  const refs = contents instanceof PDFArray ? contents.asArray().map((r) => doc.context.lookup(r)) : [contents];
  const streams = refs.filter((s): s is PDFRawStream => s instanceof PDFRawStream);
  const text = streams.map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString('latin1')).join('\n');
  // pdf-lib draws a rectangle as: q ... 1 0 0 1 x y cm  0 0 m  0 h l  w h l  w 0 l  h  f/S  Q
  const out: number[][] = [];
  for (const block of text.split(/\nQ\n?/)) {
    if (!/\nh\n/.test(block)) continue;
    let x = 0;
    let y = 0;
    for (const m of block.matchAll(/1 0 0 1 (\S+) (\S+) cm/g)) {
      x += +m[1];
      y += +m[2];
    }
    const l = [...block.matchAll(/^(\S+) (\S+) l$/gm)];
    if (l.length >= 2) out.push([x, y, +l[1][1], +l[0][2]]);
  }
  return { size: page.getSize(), rects: out, doc, text };
}

async function textOf(bytes: Uint8Array, page = 1): Promise<string> {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: false, isEvalSupported: false, verbosity: 0 }).promise;
  const p = await doc.getPage(page);
  const tc = await p.getTextContent();
  return tc.items.map((i) => ('str' in i ? i.str : '')).join('|');
}

const mm = (pt: number) => pt / PT_PER_MM;

describe('sheet geometry', () => {
  it('centres a single plate on A4 landscape', () => {
    const s = computeSheet(240, 125, 'single', none);
    expect([s.pageW, s.pageH]).toEqual([297, 210]);
    expect(s.trim).toEqual({ x: 28.5, y: 42.5, w: 240, h: 125 });
    expect(s.cells).toHaveLength(1);
    expect(s.bleed).toBeNull();
  });
  it('fold: two cells, top one rotated, on A3 portrait for 24 x 12.5', () => {
    const s = computeSheet(240, 125, 'fold', none);
    expect([s.pageW, s.pageH]).toEqual([297, 420]);
    expect(s.cells.map((c) => c.rotate)).toEqual([true, false]);
    expect(s.cells[1].y - s.cells[0].y).toBe(125);
    expect(s.trim.h).toBe(250);
  });
  it('bleed grows 3 mm each side; crop marks are 8 segments; fold line only when folding', () => {
    const o = { foldLine: true, crop: true, bleed: true };
    const s = computeSheet(240, 125, 'single', o);
    expect(s.bleed).toEqual({ x: s.trim.x - 3, y: s.trim.y - 3, w: 246, h: 131 });
    expect(s.cropMarks).toHaveLength(8);
    expect(s.foldLines).toEqual([]);
    const f = computeSheet(240, 125, 'fold', o);
    expect(f.foldLines).toHaveLength(1);
    expect(f.foldLines[0].y1).toBe(f.trim.y + 125);
    expect(f.foldTicks).toHaveLength(2);
  });
  it('picks a bigger paper when the marks would not fit', () => {
    // 28 cm wide fits A4 landscape (297) bare, but not with 10 mm of room for crop marks on both sides
    expect(computeSheet(280, 100, 'single', none).paper.short).toBe('A4 ngang');
    expect(computeSheet(280, 100, 'single', { ...none, crop: true }).paper.short).toBe('A3 ngang');
    expect(sheetMargin('single', none)).toBe(0);
  });
  it('"2 mặt": front and back of one sheet, the plate exactly in the middle of the page on both', () => {
    for (const o of [none, { ...none, crop: true, bleed: true }]) {
      const [front, back] = copySheets(240, 125, 'duplex', o);
      expect(copySheets(240, 125, 'duplex', o)).toHaveLength(2);
      // centred: whichever edge the printer flips on, the back plate lands on the front plate
      expect(front.trim.x + front.trim.w / 2).toBeCloseTo(front.pageW / 2, 9);
      expect(front.trim.y + front.trim.h / 2).toBeCloseTo(front.pageH / 2, 9);
      expect(back.trim).toEqual(front.trim);
      expect(back.bleed).toEqual(front.bleed);
      expect(back.cropMarks).toEqual(front.cropMarks);
      expect(back.cells[0].rotate).toBe(false);
    }
    // a back turned by 180° is the same cell drawn rotated around its middle
    const [, turned] = copySheets(240, 125, 'duplex', { ...none, flipBack: true });
    expect(turned.cells).toEqual([{ ...computeSheet(240, 125, 'duplex', none).cells[0], rotate: true }]);
    expect(copySheets(240, 125, 'double', { ...none, flipBack: true }).map((s) => s.cells[0].rotate)).toEqual([false, false]);
    expect(copySheets(240, 125, 'single', none)).toHaveLength(1);
    // same paper as 1 mặt
    expect(computeSheet(240, 125, 'duplex', none).paper.short).toBe('A4 ngang');
  });
  it('"2 mặt": landscape paper flips on the short edge, portrait on the long edge, a turned back on the other', () => {
    expect(duplexEdge({ w: 297, h: 210 }, false)).toBe('short');
    expect(duplexEdge({ w: 210, h: 297 }, false)).toBe('long');
    expect(duplexEdge({ w: 297, h: 210 }, true)).toBe('long');
    expect(duplexEdge({ w: 210, h: 297 }, true)).toBe('short');
  });
});

describe('PDF output', () => {
  it('page size and plate rectangle are exact (mm × 72 / 25.4, within 0.01 mm)', async () => {
    const { size, rects: r } = await rects(await renderPdf(job(), files));
    expect(mm(size.width)).toBeCloseTo(297, 2);
    expect(mm(size.height)).toBeCloseTo(210, 2);
    const [x, yBottom, w, h] = r[0];
    expect(Math.abs(mm(w) - 240)).toBeLessThan(0.01);
    expect(Math.abs(mm(h) - 125)).toBeLessThan(0.01);
    expect(Math.abs(mm(x) - 28.5)).toBeLessThan(0.01);
    expect(Math.abs(mm(size.height - yBottom - h) - 42.5)).toBeLessThan(0.01); // top margin
  });
  it('works for custom sizes and the small preset', async () => {
    const { rects: r } = await rects(await renderPdf(job({ style: { presetId: 'custom', customW: '20,5', customH: '10' } }), files));
    expect(Math.abs(mm(r[0][2]) - 205)).toBeLessThan(0.01);
    expect(Math.abs(mm(r[0][3]) - 100)).toBeLessThan(0.01);
  });
  it('fold mode makes one W x 2H sheet on A3 with both plates', async () => {
    const bytes = await renderPdf(job({ mode: 'fold' }), files);
    const { size, rects: r } = await rects(bytes);
    expect([Math.round(mm(size.width)), Math.round(mm(size.height))]).toEqual([297, 420]);
    expect(r.filter(([, , w]) => Math.round(mm(w)) === 240).map(([, , w, h]) => [Math.round(mm(w)), Math.round(mm(h))])).toEqual([[240, 125], [240, 125]]);
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });
  it('page count = copies x pages per copy', async () => {
    const count = async (j: PdfJob) => (await PDFDocument.load(await renderPdf(j, files))).getPageCount();
    expect(await count(job({ copies: 3 }))).toBe(3);
    expect(await count(job({ copies: 3, mode: 'double' }))).toBe(6);
    expect(await count(job({ copies: 2, mode: 'fold' }))).toBe(2);
    expect(await count({ ...job(), items: [job({ copies: 2 }).items[0], job({ copies: 1, c: { name: 'Lê An' } }).items[0]] })).toBe(3);
  });
  it('bleed adds a rectangle 3 mm larger on each side, drawn first', async () => {
    const { rects: r } = await rects(await renderPdf(job({ options: { ...none, bleed: true } }), files));
    expect(Math.abs(mm(r[0][2]) - 246)).toBeLessThan(0.01);
    expect(Math.abs(mm(r[0][3]) - 131)).toBeLessThan(0.01);
    expect(Math.abs(mm(r[1][2]) - 240)).toBeLessThan(0.01);
  });
  it('draws the colours of the layout', async () => {
    const { text } = await rects(await renderPdf(job({ style: { paletteId: 'blue' } }), files));
    expect(text).toContain(`${(0x14 / 255).toFixed(3).replace(/0+$/, '')}`); // 0.078: blue palette #14357A
    expect(text).toMatch(/rg/);
  });
  it('draws the free colours of a Mica plate with "custom" colours (RGB and CMYK)', async () => {
    const style = { paletteId: 'custom' as const, bgColor: '#1F5A32', textColor: '#FFFFFF', frameLinked: true };
    const rgb = (await rects(await renderPdf(job({ style }), files))).text;
    expect(rgb).toMatch(/0\.1215\d* 0\.3529\d* 0\.1960\d* rg/); // #1F5A32 as RGB fractions
    expect(rgb).not.toMatch(/0\.8823\d* 0\.0588\d* 0\.1019\d* rg/); // not the standard red #E10F1A
    const cmyk = (await rects(await renderPdf({ ...job({ style }), color: 'cmyk' }, files))).text;
    expect(cmyk).toMatch(/ k\n/);
    expect(cmyk).not.toMatch(/ rg\n/);
  });
  it('"2 mặt": 2 pages per copy (front, back), in list order, and asks the viewer for duplex printing', async () => {
    const two = { ...job({ copies: 2 }), mode: 'duplex' as const };
    const bytes = await renderPdf(two, files);
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    expect(doc.getPageCount()).toBe(4);
    expect(doc.catalog.getViewerPreferences()?.getDuplex()).toBe(Duplex.DuplexFlipShortEdge); // A4 landscape
    // back = front, drawing for drawing (pdf-lib names the font resource of each page differently)
    const [p0, p1] = [norm((await rects(bytes, 0)).text), norm((await rects(bytes, 1)).text)];
    expect(p1).toBe(p0);
    // a list: person 1 front, person 1 back, person 2 front, person 2 back
    const list = { ...job(), mode: 'duplex' as const, items: [job({ c: { name: 'Lê An' } }).items[0], job({ c: { name: 'Hà Bình' } }).items[0]] };
    const listBytes = await renderPdf(list, files);
    const words = async (page: number) => (await textOf(listBytes, page)).replace(/\|/g, '');
    expect(await words(1)).toContain('LÊ AN');
    expect(await words(2)).toContain('LÊ AN');
    expect(await words(3)).toContain('HÀ BÌNH');
    expect(await words(4)).toContain('HÀ BÌNH');
    // other modes carry no duplex request
    const single = await PDFDocument.load(await renderPdf(job(), files), { updateMetadata: false });
    expect(single.catalog.getViewerPreferences()?.getDuplex()).toBeUndefined();
  });
  it('"2 mặt" with the back turned: page 2 draws the text rotated, same rectangles, other flip edge', async () => {
    const turned = { ...job(), mode: 'duplex' as const, options: { ...none, flipBack: true } };
    const bytes = await renderPdf(turned, files);
    const [front, back] = [await rects(bytes, 0), await rects(bytes, 1)];
    expect(back.rects).toEqual(front.rects);
    // every letter is turned by 180° around the middle of the page: (x, y) -> (pageW - x, pageH - y)
    const tm = (t: string) => [...t.matchAll(/^(\S+) \S+ \S+ (\S+) (\S+) (\S+) Tm$/gm)].map((m) => m.slice(1).map(Number));
    const [f, b] = [tm(front.text), tm(back.text)];
    expect(f.length).toBeGreaterThan(5);
    expect(b).toHaveLength(f.length);
    f.forEach(([a, d], i) => expect([a, d, b[i][0], b[i][1]]).toEqual([1, 1, -1, -1]));
    f.forEach(([, , x, y], i) => {
      expect(b[i][2]).toBeCloseTo(front.size.width - x, 6);
      expect(b[i][3]).toBeCloseTo(front.size.height - y, 6);
    });
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    expect(doc.catalog.getViewerPreferences()?.getDuplex()).toBe(Duplex.DuplexFlipLongEdge);
  });
  it('"2 mặt" with a back of its own: page 2 of each copy shows the back text', async () => {
    const front = layoutOf({}, { name: 'Lê An' });
    const back = layoutOf({}, { name: 'Hà Bình', role: 'Khách mời' });
    const bytes = await renderPdf({ items: [{ layout: front, back, copies: 2 }], mode: 'duplex', options: none }, files);
    const words = async (p: number) => (await textOf(bytes, p)).replace(/\|/g, '');
    expect(await words(1)).toContain('LÊ AN');
    expect(await words(2)).toContain('HÀ BÌNH');
    expect(await words(2)).toContain('KHÁCH MỜI');
    expect(await words(3)).toContain('LÊ AN');
    expect(await words(4)).toContain('HÀ BÌNH');
    expect((await PDFDocument.load(bytes, { updateMetadata: false })).getPageCount()).toBe(4);
  });
  it('several plates per sheet: A4 portrait with a grid, the last sheet partly filled, one bleed and one set of marks per plate', async () => {
    const small = layoutOf({ presetId: 'custom', customW: '9', customH: '5,4' }, { name: 'Lê An' });
    const opts: SheetOptions = { foldLine: false, crop: true, bleed: true };
    const grid = nupGrid(90, 54, 'A4', opts);
    expect(grid.perPage).toBeGreaterThan(4);
    const per = grid.perPage;
    const progress: number[] = [];
    const bytes = await renderPdf({ items: [{ layout: small, copies: per + 3 }], mode: 'single', options: opts, nup: grid }, files, (d) => progress.push(d));
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    expect(doc.getPageCount()).toBe(2);
    expect(progress[progress.length - 1]).toBe(2);
    const [w, h] = [grid.paper.w, grid.paper.h];
    for (const page of [0, 1]) {
      const sz = doc.getPage(page).getSize();
      expect(Math.abs(sz.width - w * PT_PER_MM)).toBeLessThan(0.05);
      expect(Math.abs(sz.height - h * PT_PER_MM)).toBeLessThan(0.05);
    }
    // per plate: bleed rectangle, plate rectangle, frame rectangle
    expect((await rects(bytes, 0)).rects).toHaveLength(per * 3);
    expect((await rects(bytes, 1)).rects).toHaveLength(3 * 3);
    // every plate carries its text
    const t = (await textOf(bytes, 2)).replace(/\|/g, '');
    expect(t.match(/LÊ AN/g)).toHaveLength(3);
    // plate rectangles are 90 x 54 mm and inside the page margins
    const plates = (await rects(bytes, 0)).rects.filter((r) => Math.abs(mm(r[2]) - 90) < 0.01 && Math.abs(mm(r[3]) - 54) < 0.01);
    expect(plates).toHaveLength(per);
    for (const [x, y, rw, rh] of plates) {
      expect(mm(x)).toBeGreaterThanOrEqual(8 - 0.01);
      expect(mm(x + rw)).toBeLessThanOrEqual(w - 8 + 0.01);
      expect(mm(y)).toBeGreaterThanOrEqual(8 - 0.01);
      expect(mm(y + rh)).toBeLessThanOrEqual(h - 8 + 0.01);
    }
  });
  it('sets title and producer without personal data', async () => {
    const doc = await PDFDocument.load(await renderPdf({ ...job(), title: 'Hội nghị' }, files), { updateMetadata: false });
    expect(doc.getTitle()).toBe('Hội nghị');
    expect(doc.getProducer()).toBe('In bảng chức danh');
    expect(doc.getAuthor()).toBeUndefined();
  });
  it('does not draw the hint text of empty fields', async () => {
    const t = await textOf(await renderPdf(job({ c: { rank: '', name: 'Lê An' } }), files));
    expect(t.replace(/[|\s]/g, '')).toBe('LÊANCHỈHUYTRƯỞNG');
  });
  it('embeds real, searchable Vietnamese text in every bundled font', async () => {
    for (const f of FONTS) {
      const bytes = await renderPdf(job({ style: { fontId: f.id }, c: { rank: 'ƯỚC', name: 'Nguyễn Thị Hoàng Diệp', role: 'Đặng' } }), files);
      const t = (await textOf(bytes)).replace(/[|\s]/g, '');
      expect(t, f.id).toBe('ƯỚCNGUYỄNTHỊHOÀNGDIỆPĐẶNG');
    }
  });
  it('embeds only the font subsets the text uses', async () => {
    // plain capitals only need the latin file
    const plain = await renderPdf(job({ style: { fontId: 'times' }, c: { rank: 'AB', name: 'CD', role: 'EF' } }), files);
    const accent = await renderPdf(job({ style: { fontId: 'times' } }), files);
    const fontCount = async (b: Uint8Array) => (await PDFDocument.load(b)).context.enumerateIndirectObjects().filter(([, o]) => 'dict' in o && (o as { dict: Map<unknown, unknown> }).dict.get(PDFName.of('Type')) === PDFName.of('Font') && (o as { dict: Map<unknown, unknown> }).dict.get(PDFName.of('Subtype')) === PDFName.of('Type0')).length;
    expect(await fontCount(plain)).toBe(1);
    expect(await fontCount(accent)).toBeGreaterThan(1); // accents live in other subset files (same split as the page)
  });
});

describe('font subsets', () => {
  it('uses the file that owns each letter (À and Á of Dancing Script live in the latin file, not the vietnamese one)', async () => {
    const t = await textOf(await renderPdf(job({ style: { fontId: 'corsiva' }, c: { rank: 'HOÀNG TÁC', name: 'ĐOÀN ẢẠ', role: 'x' } }), files));
    expect(t.replace(/[|\s]/g, '')).toBe('HOÀNGTÁCĐOÀNẢẠX');
    const f = await files(FONTS.find((x) => x.id === 'corsiva')!);
    expect(f).toHaveLength(3);
    // priority order: latin first, vietnamese last
    expect(f[0].owns!.has(0xc0)).toBe(true);
    expect(f[2].owns!.has(0xc0)).toBe(false);
    expect(f[2].owns!.has(0x1ea2)).toBe(true);
  });
});

describe('a list (merged PDF)', () => {
  const people = Array.from({ length: 100 }, (_, i) => ({ layout: layoutOf({}, { rank: 'Đại tá', name: `Người số ${i + 1}`, role: 'Chiến sĩ' }), copies: (i % 3) + 1 }));
  it('100 plates: pages = sum of copies, in file order, in a few seconds, with progress', async () => {
    const t0 = Date.now();
    const calls: number[][] = [];
    const bytes = await renderPdf({ items: people, mode: 'single', options: none }, files, (d, t) => calls.push([d, t]));
    const secs = (Date.now() - t0) / 1000;
    const expected = people.reduce((n, p) => n + p.copies, 0);
    expect(expected).toBe(199);
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    expect(doc.getPageCount()).toBe(expected);
    expect(await textOf(bytes, 1)).toContain('1');
    // order: plate i first appears at page 1 + sum of the copies before it
    const upto = (n: number) => people.slice(0, n).reduce((s, p) => s + p.copies, 0);
    for (const i of [0, 1, 2, 3, 50, 99]) expect((await textOf(bytes, upto(i) + 1)).replace(/[|\s]/g, '')).toContain(`NGƯỜISỐ${i + 1}`.replace(/\s/g, ''));
    expect(calls[0]).toEqual([0, 199]);
    expect(calls[calls.length - 1]).toEqual([199, 199]);
    expect(secs).toBeLessThan(8);
  }, 30000);
  it('fold mode keeps one sheet per copy', async () => {
    const bytes = await renderPdf({ items: people.slice(0, 5), mode: 'fold', options: none }, files);
    expect((await PDFDocument.load(bytes, { updateMetadata: false })).getPageCount()).toBe(1 + 2 + 3 + 1 + 2);
  });
});
