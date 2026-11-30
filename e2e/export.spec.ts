import { Duplex, PDFDocument } from 'pdf-lib';
import { dlButton, download, expect, flat, format, goExport, importRows, listRows, pageCount, pdfBoxes, pdfInfo, pngInfo, test, unzip, utf8 } from './helpers';

const NAME_TEXT = 'ĐẠITÁNGUYỄNTHỊHOÀNGDIỆPPHÓCHỈHUYTRƯỞNG';
const fill = async (page: import('@playwright/test').Page) => {
  await page.fill('#rank', 'Đại tá');
  await page.fill('#name', 'Nguyễn Thị Hoàng Diệp');
  await page.fill('#role', 'Phó chỉ huy trưởng');
};

test.describe('PDF of the plate being edited', () => {
  test('one A4 landscape page with real Vietnamese text, a title and no personal data', async ({ page }) => {
    await fill(page);
    await goExport(page);
    await expect(page.getByText('Xuất biển đang soạn (1 bản)')).toBeVisible();
    const f = await download(page);
    expect(f.name).toBe('bang-chuc-danh.pdf');
    const i = await pdfInfo(f.bytes);
    expect(i.pages).toBe(1);
    expect(i.sizes[0]).toEqual([297, 210]);
    expect(flat(i.texts[0])).toBe(NAME_TEXT);
    expect(i.title).toBe('bang-chuc-danh');
    expect(i.producer).toBe('In bảng chức danh');
    expect(i.fonts).toBeGreaterThan(0);
    expect(i.ops.rg).toBeGreaterThan(0);
  });

  test('copies and print modes: 1 mặt, 2 trang (dán) and Gập đôi', async ({ page }) => {
    await page.getByLabel('Số bản').fill('3');
    await goExport(page);
    await expect(page.getByText('1 biển × 3 bản')).toBeVisible();
    expect((await pdfInfo((await download(page)).bytes)).pages).toBe(3);

    await page.getByRole('button', { name: 'Quay lại soạn biển' }).click();
    await page.getByRole('button', { name: '2 trang (dán)' }).click();
    await goExport(page);
    const dbl = await pdfInfo((await download(page)).bytes);
    expect(dbl.pages).toBe(6);
    expect(dbl.texts[0]).toBe(dbl.texts[1]);

    await page.getByRole('button', { name: 'Quay lại soạn biển' }).click();
    await page.getByRole('button', { name: 'Gập đôi' }).click();
    await goExport(page);
    await page.getByLabel(/Vạch gập ở giữa/).check();
    await page.getByLabel(/Dấu cắt/).check();
    await page.getByLabel(/Tràn lề 3 mm/).check();
    await expect(page.getByText(/Gập đôi · giấy A3 dọc/)).toBeVisible();
    const fold = await pdfInfo((await download(page)).bytes);
    expect(fold.pages).toBe(3);
    expect(fold.sizes[0]).toEqual([297, 420]);
    expect(flat(fold.texts[0]).length).toBe(2 * 'ĐẠITÁTRẦNVĂNANPHÓCHỈHUYTRƯỞNG-TRƯỞNGĐOÀN'.length); // both halves carry the text
  });

  test('2 mặt: one sheet printed on both sides, marks on, flip edge told, back can be turned, all remembered', async ({ page }) => {
    const twoSided = page.getByRole('button', { name: '2 mặt', exact: true });
    await twoSided.click();
    await expect(twoSided).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText(/1 tờ in 2 mặt.*Lật theo cạnh ngắn/)).toBeVisible();

    await goExport(page);
    await expect(page.getByLabel(/Dấu cắt/)).toBeChecked();
    await expect(page.getByLabel(/Tràn lề 3 mm/)).toBeChecked();
    await expect(page.getByText(/2 mặt · giấy A4 ngang/)).toBeVisible();
    const f = await download(page);
    const info = await pdfInfo(f.bytes);
    expect(info.pages).toBe(2);
    expect(info.sizes).toEqual([[297, 210], [297, 210]]);
    expect(info.texts[1]).toBe(info.texts[0]);
    const duplexOf = async (bytes: Uint8Array) => (await PDFDocument.load(bytes, { updateMetadata: false })).catalog.getViewerPreferences()?.getDuplex();
    expect(await duplexOf(f.bytes)).toBe(Duplex.DuplexFlipShortEdge);

    // the printer flips the other way: turn the back page
    await page.getByLabel(/Xoay mặt sau 180°/).check();
    expect(await duplexOf((await download(page)).bytes)).toBe(Duplex.DuplexFlipLongEdge);
    await page.getByRole('button', { name: 'Quay lại soạn biển' }).click();
    await expect(page.getByLabel(/Mặt sau bị ngược/)).toBeChecked();
    await expect(page.getByText(/Lật theo cạnh dài/)).toBeVisible();

    // remembered on this computer, and the marks come back with the mode
    await page.reload();
    await expect(twoSided).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByLabel(/Mặt sau bị ngược/)).toBeChecked();
    await goExport(page);
    await expect(page.getByLabel(/Dấu cắt/)).toBeChecked();
    await expect(page.getByLabel(/Tràn lề 3 mm/)).toBeChecked();
  });

  test('the file name is made safe', async ({ page }) => {
    await goExport(page);
    await page.fill('#fname', 'Hội nghị: 2026/ban*');
    await expect(page.getByText('Hội nghị- 2026-ban-.pdf')).toBeVisible();
  });

  test('a font without some of the letters asks before exporting; saying no makes no file', async ({ page }) => {
    const { noVietnameseTtf } = await import('./helpers');
    await page.getByLabel('Chọn file font').setInputFiles({ name: 'novn.ttf', mimeType: 'font/ttf', buffer: noVietnameseTtf() });
    await expect(page.getByText('Thiếu dấu', { exact: true }).first()).toBeVisible();
    await goExport(page);
    let message = '';
    page.once('dialog', async (d) => {
      message = d.message();
      await d.dismiss();
    });
    let downloaded = false;
    page.once('download', () => (downloaded = true));
    await dlButton(page).click();
    await expect.poll(() => message).toMatch(/không có chữ/);
    await page.waitForTimeout(800);
    expect(downloaded).toBe(false);
  });

  test('a font that forbids embedding: no embedded PDF, but outlines are allowed (with a warning)', async ({ page }) => {
    const { restrictedTtf } = await import('./helpers');
    await page.getByLabel('Chọn file font').setInputFiles({ name: 'restricted.ttf', mimeType: 'font/ttf', buffer: restrictedTtf() });
    await expect(page.getByText('Nhà làm font không cho nhúng')).toBeVisible();
    await goExport(page);
    await dlButton(page).click();
    await expect(page.getByText(/không cho phép nhúng vào file PDF/).first()).toBeVisible();
    await page.getByLabel(/Chuyển chữ thành đường nét/).check();
    page.once('dialog', (d) => void d.accept());
    const f = await download(page);
    expect((await pdfInfo(f.bytes)).fonts).toBe(0);
  });
});

test.describe('print view ("In ngay")', () => {
  test.beforeEach(async ({ page }) => {
    await page.evaluate(() => {
      (window as unknown as { __prints: number }).__prints = 0;
      window.print = () => void ((window as unknown as { __prints: number }).__prints += 1);
    });
  });
  /** What the browser would print: `scale` is the "Tỷ lệ" box of the print dialog. */
  const printPdf = async (page: import('@playwright/test').Page, scale = 1) => {
    await page.waitForFunction(() => (window as unknown as { __prints: number }).__prints > 0);
    await page.emulateMedia({ media: 'print' });
    return new Uint8Array(await page.pdf({ preferCSSPageSize: true, printBackground: true, scale }));
  };
  /** Clicks "In ngay" and prints at `scale`: one print job per call (printing ends the job, like the real dialog). */
  const printAt = async (page: import('@playwright/test').Page, scale: number) => {
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => void ((window as unknown as { __prints: number }).__prints = 0));
    await page.getByRole('button', { name: /In ngay/ }).click();
    return printPdf(page, scale);
  };
  const printed = async (page: import('@playwright/test').Page) => pdfInfo(await printPdf(page));

  test('prints only the plate, on the paper size of the sheet, one page', async ({ page }) => {
    await page.getByRole('button', { name: /In ngay/ }).click();
    await expect(page.getByText(/không cần chỉnh tỉ lệ/)).toBeVisible();
    const i = await printed(page);
    expect(i.pages).toBe(1);
    expect(Math.abs(i.sizes[0][0] - 297)).toBeLessThan(0.3);
    expect(Math.abs(i.sizes[0][1] - 210)).toBeLessThan(0.3);
    expect(i.texts[0]).not.toMatch(/Loại biển|Xuất file|Mica/);
    expect(i.texts[0]).toContain('TRẦN');
  });

  test('2 mặt prints front and back of each copy', async ({ page }) => {
    await page.getByLabel('Số bản').fill('2');
    await page.getByRole('button', { name: '2 mặt', exact: true }).click();
    await page.getByRole('button', { name: /In ngay/ }).click();
    const i = await printed(page);
    expect(i.pages).toBe(4);
    expect(i.texts[1]).toBe(i.texts[0]);
  });

  test('copies, 2 trang (dán) and gập đôi', async ({ page }) => {
    await page.getByLabel('Số bản').fill('2');
    await page.getByRole('button', { name: '2 trang (dán)' }).click();
    await page.getByRole('button', { name: /In ngay/ }).click();
    expect((await printed(page)).pages).toBe(4);
  });

  test('the plate is printed exactly 240 x 125 mm at the right place on the page, whatever the print scale', async ({ page }) => {
    for (const scale of [1, 1.07, 0.9]) {
      const pdf = await printAt(page, scale);
      expect((await pdfInfo(pdf)).pages, `scale ${scale}`).toBe(1);
      const plate = (await pdfBoxes(pdf)).find((b) => b.w < 290)!;
      expect(plate.w, `scale ${scale}`).toBeCloseTo(240, 0);
      expect(plate.h, `scale ${scale}`).toBeCloseTo(125, 0);
      expect(plate.x, `scale ${scale}`).toBeCloseTo(28.5, 0);
      expect(plate.y, `scale ${scale}`).toBeCloseTo(42.5, 0);
    }
  });

  test('2 mặt stays one front and one back page when the print dialog has another scale (107% used to add blank backs)', async ({ page }) => {
    await page.getByRole('button', { name: '2 mặt', exact: true }).click();
    for (const scale of [1.07, 0.9]) {
      const i = await pdfInfo(await printAt(page, scale));
      expect(i.pages, `scale ${scale}`).toBe(2);
      expect(i.texts[0], `scale ${scale}`).toContain('TRẦN');
      expect(i.texts[1], `scale ${scale}`).toBe(i.texts[0]);
    }
  });

  test('the print job is cleaned up after printing', async ({ page }) => {
    await page.getByRole('button', { name: /In ngay/ }).click();
    await page.waitForFunction(() => (window as unknown as { __prints: number }).__prints > 0);
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    await expect(page.locator('.print-root')).toHaveCount(0);
    expect(await page.evaluate(() => document.body.classList.contains('printing'))).toBe(false);
  });
});

test.describe('other formats', () => {
  test('a single plate: bare SVG and PNG, PNG size = mm x dpi / 25.4 with the dpi inside', async ({ page }) => {
    await goExport(page);
    await format(page, /SVG · vector/);
    await expect(dlButton(page)).toHaveText('Tải SVG');
    const svg = await download(page);
    expect(svg.name).toBe('bang-chuc-danh.svg');
    expect(utf8(svg.bytes)).toMatch(/^<svg xmlns=.*width="240mm" height="125mm"/);

    await format(page, /PNG · 300 hoặc 600 DPI/);
    const p300 = await download(page);
    expect(p300.name).toBe('bang-chuc-danh.png');
    expect(pngInfo(p300.bytes)).toEqual({ w: 2835, h: 1476, dpi: 300 });
    await page.getByRole('button', { name: '600 DPI', exact: true }).click();
    expect(pngInfo((await download(page)).bytes)).toEqual({ w: 5669, h: 2953, dpi: 600 });

    await page.getByLabel(/Dấu cắt/).check();
    await page.getByLabel(/Tràn lề 3 mm/).check();
    await page.getByRole('button', { name: '300 DPI', exact: true }).click();
    await expect(page.getByText('3071 × 1713 điểm ảnh')).toBeVisible(); // 260 x 145 mm
    expect(pngInfo((await download(page)).bytes)).toMatchObject({ w: 3071, h: 1713 });
  });

  test('a list: ZIP of PDFs, SVG and PNG with numbered ASCII names', async ({ page }) => {
    await importRows(page, listRows(30, true));
    await page.getByRole('button', { name: /Xuất 30 bảng đã chọn/ }).click();

    await format(page, /ZIP · mỗi người 1 file PDF/);
    await expect(dlButton(page)).toHaveText('Tải ZIP · 30 file PDF');
    const z = unzip((await download(page)).bytes);
    const names = Object.keys(z);
    expect(names).toHaveLength(30);
    expect(names[0]).toBe('01-Nguoi-so-1.pdf');
    expect(names.every((n) => /^[\x20-\x7e]+$/.test(n))).toBe(true);
    expect(await pageCount(z['01-Nguoi-so-1.pdf'])).toBe(2); // copies of "Người số 1"
    expect(await pageCount(z['03-Nguoi-so-3.pdf'])).toBe(1);

    await format(page, /SVG · vector/);
    await page.getByLabel(/Chuyển chữ thành đường nét/).check();
    const svgs = unzip((await download(page)).bytes);
    expect(Object.keys(svgs)).toHaveLength(30);
    const first = utf8(svgs['01-Nguoi-so-1.svg']);
    expect(first).toContain('<path');
    expect(first).not.toContain('<text');

    await format(page, /PNG · 300 hoặc 600 DPI/);
    const pngs = unzip((await download(page)).bytes);
    expect(Object.keys(pngs)).toHaveLength(30);
    expect(pngInfo(pngs['01-Nguoi-so-1.png'])).toEqual({ w: 2835, h: 1476, dpi: 300 });
  });

  test('SVG and PNG say they are RGB only', async ({ page }) => {
    await goExport(page);
    await format(page, /SVG · vector/);
    await expect(page.getByText('SVG và PNG luôn là màu RGB')).toBeVisible();
    await expect(page.getByRole('button', { name: 'CMYK · nhà in, xưởng' })).toBeDisabled();
    await format(page, /PNG · 300 hoặc 600 DPI/);
    await expect(page.getByLabel(/Chuyển chữ thành đường nét/)).toBeDisabled();
  });
});

test.describe('workshop: CMYK and outlined text', () => {
  test('the preset gives a PDF without fonts and with CMYK colours only; marks are K100', async ({ page }) => {
    await goExport(page);
    await page.getByRole('button', { name: /Gửi xưởng hoặc nhà in/ }).click();
    await expect(page.getByLabel(/Chuyển chữ thành đường nét/)).toBeChecked();
    await expect(page.getByRole('button', { name: 'CMYK · nhà in, xưởng' })).toHaveAttribute('aria-pressed', 'true');
    const a = await pdfInfo((await download(page)).bytes);
    expect(a.fonts).toBe(0);
    expect(a.ops.Tf).toBe(0);
    expect(a.ops.k).toBeGreaterThan(0);
    expect(a.ops.rg + a.ops.RG).toBe(0);
    expect(a.sizes[0]).toEqual([297, 210]);

    await page.getByLabel(/Dấu cắt/).check();
    await page.getByLabel(/Tràn lề 3 mm/).check();
    expect((await pdfInfo((await download(page)).bytes)).ops.K).toBeGreaterThan(0);

    await format(page, /ZIP · mỗi người 1 file PDF/);
    const z = unzip((await download(page)).bytes);
    const only = await pdfInfo(Object.values(z)[0]);
    expect(only.fonts).toBe(0);
    expect(only.ops.k).toBeGreaterThan(0);
  });

  test('the print preset is RGB with an embedded font again', async ({ page }) => {
    await goExport(page);
    await page.getByRole('button', { name: /Gửi xưởng hoặc nhà in/ }).click();
    await page.getByRole('button', { name: /In giấy hoặc decal/ }).click();
    const a = await pdfInfo((await download(page)).bytes);
    expect(a.fonts).toBeGreaterThan(0);
    expect(a.ops.rg).toBeGreaterThan(0);
    expect(a.ops.k).toBe(0);
  });
});

test.describe('colour test page and calibration', () => {
  test('the test page is an A4 PDF that names the three palettes', async ({ page }) => {
    await goExport(page);
    const f = await download(page, () => page.getByRole('button', { name: /Tải trang test màu/ }).click());
    expect(f.name).toBe('trang-test-mau.pdf');
    const i = await pdfInfo(f.bytes);
    expect(i.pages).toBe(1);
    expect(i.sizes[0]).toEqual([210, 297]);
    for (const s of ['#E10F1A', '#FFE500', '#14357A', '#1F5A32', 'Chuẩn · đỏ, vàng']) expect(i.texts[0]).toContain(s);
  });

  test('a manager adjusts a colour: it is used everywhere, survives a reload, and can be reset', async ({ page }) => {
    await goExport(page);
    await page.getByRole('button', { name: /Chỉnh màu chuẩn/ }).click();
    const dlg = page.getByRole('dialog');
    await expect(dlg.getByText('Dành cho người quản lý.')).toBeVisible();
    await dlg.locator('#std-bg').fill('c8102e');
    await dlg.locator('#std-fg').fill('#ffd100');
    await expect(dlg.getByText('Đã chỉnh trên máy này')).toBeVisible();
    await dlg.locator('#blue-bg').fill('12');
    await expect(dlg.getByText('Nhập mã màu 6 ký tự')).toBeVisible();
    await dlg.locator('#blue-bg').blur();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // the preview, the palette card and the notice follow
    await page.getByRole('button', { name: 'Quay lại soạn biển' }).click();
    await expect(page.locator('svg[role=img] rect').first()).toHaveAttribute('fill', /c8102e/i);
    await expect(page.getByText('đã chỉnh theo máy in của đơn vị')).toBeVisible();
    await page.reload();
    await expect(page.locator('svg[role=img] rect').first()).toHaveAttribute('fill', /c8102e/i);

    // every export uses it
    await goExport(page);
    const pdf = await pdfInfo((await download(page)).bytes);
    expect(pdf.colors.some((c) => c.startsWith('0.78') && c.endsWith('rg'))).toBe(true);
    await format(page, /SVG · vector/);
    expect(utf8((await download(page)).bytes)).toContain('#C8102E');
    const testPage = await pdfInfo((await download(page, () => page.getByRole('button', { name: /Tải trang test màu/ }).click())).bytes);
    expect(testPage.texts[0]).toContain('#C8102E');
    await page.getByRole('button', { name: /Gửi xưởng hoặc nhà in/ }).click();
    await format(page, /PDF · 1 file gộp/);
    expect((await pdfInfo((await download(page)).bytes)).colors[0]).toMatch(/^0 0\.9\d+ 0\.7\d+ 0\.2\d* k$/); // CMYK of the adjusted red

    // reset one palette, then all
    await page.getByRole('button', { name: /Chỉnh màu chuẩn/ }).click();
    await page.getByRole('region', { name: 'Chuẩn · đỏ, vàng' }).getByRole('button', { name: 'Khôi phục' }).click();
    await expect(page.getByRole('region', { name: 'Chuẩn · đỏ, vàng' }).getByText('Màu mặc định')).toBeVisible();
    await page.locator('#blue-bg').fill('#102A66');
    await page.getByRole('button', { name: /Khôi phục màu mặc định/ }).click();
    await expect(page.locator('#blue-bg')).toHaveValue(/14357a/i);
    await page.getByRole('button', { name: 'Xong' }).click();
    await page.getByRole('button', { name: 'Quay lại soạn biển' }).click();
    await expect(page.locator('svg[role=img] rect').first()).toHaveAttribute('fill', /e10f1a/i);
    await page.reload();
    await expect(page.locator('svg[role=img] rect').first()).toHaveAttribute('fill', /e10f1a/i);
  });
});
