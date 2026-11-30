import fs from 'node:fs';
import zlib from 'node:zlib';
import ExcelJS from 'exceljs';
import { unzipSync } from 'fflate';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { expect, test as base, type Download, type Locator, type Page } from '@playwright/test';

/**
 * Shared pieces of the end-to-end tests: a `page` that is checked for console errors and for requests that leave the
 * app's own origin (the app promises both never happen), readers for the files the app downloads, and test files.
 */

export const test = base.extend({
  page: async ({ page, baseURL }, use, testInfo) => {
    const logs: string[] = [];
    const outside: string[] = [];
    // the worker is switched off in most tests (playwright.config.ts) and says so; that is not a problem of the app
    page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && !m.text().includes('Service Worker registration blocked') && logs.push(m.text()));
    page.on('pageerror', (e) => logs.push('PAGEERROR ' + e.message));
    page.on('request', (r) => {
      const u = r.url();
      if (!u.startsWith(baseURL!) && !u.startsWith('data:') && !u.startsWith('blob:')) outside.push(u);
    });
    await page.goto('/');
    await page.getByText('Loại biển').first().waitFor();
    await use(page);
    expect(outside, 'requests that left the app origin').toEqual([]);
    if (!testInfo.annotations.some((a) => a.type === 'allow-console-errors')) expect(logs, 'console errors / CSP violations').toEqual([]);
  },
});
export { expect };

/** Marks a test in which console errors are the expected result (the error screen). */
export const allowConsoleErrors = () => test.info().annotations.push({ type: 'allow-console-errors' });

/* ───────────────────────── navigation ───────────────────────── */

export const goExport = async (page: Page) => {
  await page.getByRole('button', { name: 'Xuất file', exact: true }).last().click();
  await page.getByText('Định dạng file').waitFor();
};
export const goImport = async (page: Page) => {
  await page.getByRole('button', { name: 'Nhập từ Excel' }).first().click();
  await page.getByRole('heading', { name: 'Nhập từ Excel' }).waitFor(); // the screen is loaded on demand
};
export const format = (page: Page, name: RegExp | string) => page.getByRole('button', { name }).first().click();
/** The big download button of the Export screen. */
export const dlButton = (page: Page): Locator => page.locator('aside button').filter({ hasText: /^(Tải|Đang tạo)/ }).first();

export async function openFile(page: Page, name: string, buffer: Buffer | Uint8Array) {
  await page.locator('input[type=file]').first().setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(buffer) });
}
/** Opens a workbook on the Import screen and waits for it to be read. */
export async function importRows(page: Page, rows: Cell[][], name = 'danh-sach.xlsx') {
  await goImport(page);
  await openFile(page, name, await xlsx({ Sheet1: rows }));
  await page.getByRole('heading', { name: /\d+ người/ }).waitFor();
}

export async function download(page: Page, trigger: () => Promise<unknown> = () => dlButton(page).click()) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), trigger()]);
  return { name: dl.suggestedFilename(), bytes: await bytesOf(dl) };
}
async function bytesOf(dl: Download): Promise<Uint8Array> {
  return new Uint8Array(fs.readFileSync((await dl.path())!));
}

/* ───────────────────────── readers for downloaded files ───────────────────────── */

export interface PdfInfo {
  pages: number;
  /** page sizes in mm */
  sizes: [number, number][];
  texts: string[];
  fonts: number;
  /** counts of colour operators in the first page */
  ops: { rg: number; RG: number; k: number; K: number; Tf: number };
  /** first colour operators (to see which colour is used) */
  colors: string[];
  title?: string;
  producer?: string;
}

export async function pdfInfo(bytes: Uint8Array): Promise<PdfInfo> {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0, isEvalSupported: false }).promise;
  const sizes: [number, number][] = [];
  const texts: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const p = await doc.getPage(i);
    const v = p.getViewport({ scale: 1 });
    sizes.push([+((v.width * 25.4) / 72).toFixed(2), +((v.height * 25.4) / 72).toFixed(2)]);
    texts.push((await p.getTextContent()).items.map((x) => ('str' in x ? x.str : '')).join(''));
  }
  const meta = (await doc.getMetadata()).info as { Title?: string; Producer?: string };
  const pl = await PDFDocument.load(bytes, { updateMetadata: false });
  const fonts = pl.context.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFDict && o.get(PDFName.of('Type')) === PDFName.of('Font')).length;
  const c = pl.getPage(0).node.Contents();
  const refs = c instanceof PDFArray ? c.asArray().map((r) => pl.context.lookup(r)) : [c];
  const text = refs.filter((s): s is PDFRawStream => s instanceof PDFRawStream).map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString('latin1')).join('\n');
  const count = (re: RegExp) => (text.match(re) || []).length;
  return {
    pages: doc.numPages,
    sizes,
    texts,
    fonts,
    ops: { rg: count(/ rg\n/g), RG: count(/ RG\n/g), k: count(/ k\n/g), K: count(/ K\n/g), Tf: count(/ Tf\n/g) },
    colors: [...text.matchAll(/^([\d. ]+) (rg|k)$/gm)].slice(0, 4).map((m) => m[0]),
    title: meta.Title,
    producer: meta.Producer,
  };
}

/**
 * Boxes (mm, from the top-left corner of the page) of the paths drawn on one page that are wider than `minW` mm: lets a
 * test measure where a plate really lands on paper.
 */
export async function pdfBoxes(bytes: Uint8Array, pageNo = 1, minW = 50): Promise<{ x: number; y: number; w: number; h: number }[]> {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0, isEvalSupported: false }).promise;
  const page = await doc.getPage(pageNo);
  const pageH = page.getViewport({ scale: 1 }).height;
  const ops = await page.getOperatorList();
  const mul = (m: number[], n: number[]) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const mm = (pt: number) => +((pt * 25.4) / 72).toFixed(2);
  let ctm = [1, 0, 0, 1, 0, 0];
  const stack: number[][] = [];
  const out: { x: number; y: number; w: number; h: number }[] = [];
  ops.fnArray.forEach((fn, i) => {
    const a = ops.argsArray[i];
    if (fn === pdfjs.OPS.save) stack.push(ctm);
    else if (fn === pdfjs.OPS.restore) ctm = stack.pop() ?? [1, 0, 0, 1, 0, 0];
    else if (fn === pdfjs.OPS.transform) ctm = mul(ctm, a);
    else if (fn === pdfjs.OPS.constructPath) {
      const b = a.at(-1) as ArrayLike<number> | null; // path bounding box [x0, y0, x1, y1]
      if (!b || b.length !== 4) return;
      const xs = [b[0], b[2]].map((x, k) => ctm[0] * x + ctm[2] * [b[1], b[3]][k] + ctm[4]);
      const ys = [b[1], b[3]].map((y, k) => ctm[1] * [b[0], b[2]][k] + ctm[3] * y + ctm[5]);
      const box = { x: mm(Math.min(...xs)), y: mm(pageH - Math.max(...ys)), w: mm(Math.abs(xs[1] - xs[0])), h: mm(Math.abs(ys[1] - ys[0])) };
      if (box.w > minW) out.push(box);
    }
  });
  return out;
}

export const unzip = (bytes: Uint8Array) => unzipSync(bytes);
export const utf8 = (b: Uint8Array) => Buffer.from(b).toString('utf8');
export const pageCount = async (bytes: Uint8Array) => (await PDFDocument.load(bytes, { updateMetadata: false })).getPageCount();

export function pngInfo(b: Uint8Array): { w: number; h: number; dpi: number | null } {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let dpi: number | null = null;
  for (let i = 8; i + 8 <= b.length; ) {
    const len = v.getUint32(i);
    if (String.fromCharCode(...b.subarray(i + 4, i + 8)) === 'pHYs') dpi = Math.round(v.getUint32(i + 8) * 0.0254);
    i += 12 + len;
  }
  return { w: v.getUint32(16), h: v.getUint32(20), dpi };
}

/** Text of a PDF page with the spaces removed (the extraction puts none between our glyph-by-glyph text). */
export const flat = (s: string) => s.replace(/\s/g, '');

/* ───────────────────────── test files ───────────────────────── */

export type Cell = string | number | null;

export async function xlsx(sheets: Record<string, Cell[][]>, tweak?: (ws: ExcelJS.Worksheet, name: string) => void): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  for (const [name, rows] of Object.entries(sheets)) {
    const ws = wb.addWorksheet(name);
    rows.forEach((r) => ws.addRow(r));
    tweak?.(ws, name);
  }
  return new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}

export const HEADER = ['Cấp bậc', 'Họ và tên', 'Chức vụ'];

/** `n` people "Người số 1" ..., optionally with a "Số bản" column cycling 2, 3, 1. */
export function listRows(n: number, copies = false): Cell[][] {
  const rows: Cell[][] = [copies ? [...HEADER, 'Số bản'] : HEADER];
  for (let i = 1; i <= n; i++) rows.push(copies ? ['Thiếu úy', `Người số ${i}`, 'Chiến sĩ', (i % 3) + 1] : ['Thiếu úy', `Người số ${i}`, 'Chiến sĩ']);
  return rows;
}

/** An ordinary TTF: Liberation Sans as shipped inside pdfjs-dist (Latin only, it lacks most Vietnamese tone letters). */
export const liberationTtf = () => fs.readFileSync('node_modules/pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf');

/** The same font with the embedding flag "restricted license" (OS/2 fsType = 2). */
export function restrictedTtf(): Buffer {
  const b = Buffer.from(liberationTtf());
  const n = b.readUInt16BE(4);
  for (let i = 0; i < n; i++) {
    const o = 12 + i * 16;
    if (b.subarray(o, o + 4).toString('latin1') === 'OS/2') b.writeUInt16BE(2, b.readUInt32BE(o + 8) + 8);
  }
  return b;
}

/** A TTF with only basic Latin letters: Anton's "latin" subset (woff in node_modules) turned back into a sfnt. */
export function noVietnameseTtf(): Buffer {
  const woff = fs.readFileSync('node_modules/@fontsource/anton/files/anton-latin-400-normal.woff');
  const flavor = woff.readUInt32BE(4);
  const n = woff.readUInt16BE(12);
  const tables = Array.from({ length: n }, (_, i) => {
    const o = 44 + i * 20;
    const off = woff.readUInt32BE(o + 4), clen = woff.readUInt32BE(o + 8), olen = woff.readUInt32BE(o + 12);
    const raw = woff.subarray(off, off + clen);
    return { tag: woff.subarray(o, o + 4).toString('latin1'), sum: woff.readUInt32BE(o + 16), data: clen < olen ? zlib.inflateSync(raw) : raw };
  }).sort((a, b) => (a.tag < b.tag ? -1 : 1));
  const head = Buffer.alloc(12 + n * 16);
  head.writeUInt32BE(flavor, 0);
  head.writeUInt16BE(n, 4);
  let p2 = 1, es = 0;
  while (p2 * 2 <= n) { p2 *= 2; es++; }
  head.writeUInt16BE(p2 * 16, 6); head.writeUInt16BE(es, 8); head.writeUInt16BE(n * 16 - p2 * 16, 10);
  let pos = head.length;
  const parts: Buffer[] = [];
  tables.forEach((t, i) => {
    const o = 12 + i * 16;
    head.write(t.tag, o, 'latin1'); head.writeUInt32BE(t.sum, o + 4); head.writeUInt32BE(pos, o + 8); head.writeUInt32BE(t.data.length, o + 12);
    const padded = Buffer.concat([t.data, Buffer.alloc(((t.data.length + 3) & ~3) - t.data.length)]);
    parts.push(padded); pos += padded.length;
  });
  return Buffer.concat([head, ...parts]);
}
