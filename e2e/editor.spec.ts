import type { Page } from '@playwright/test';
import { expect, liberationTtf, noVietnameseTtf, restrictedTtf, test } from './helpers';

const fontRow = (page: Page, label: string) => page.locator('section button[aria-pressed]').filter({ hasText: label }).first();
const plateText = (page: Page) => page.locator('svg[role=img] text').allTextContents();
const pills = (page: Page) => page.locator('[aria-live=polite] span').allTextContents();
const uploadFont = (page: Page, name: string, buffer: Buffer) => page.getByLabel('Chọn file font').setInputFiles({ name, mimeType: 'font/ttf', buffer });

test.describe('remembering settings', () => {
  test('the last settings come back after a reload', async ({ page }) => {
    await page.getByRole('button', { name: 'Gập đôi' }).click();
    await page.getByRole('button', { name: /Hội nghị · xanh dương/ }).click();
    await fontRow(page, 'Garamond').click();
    await page.getByRole('button', { name: /Nhỏ · 15/ }).click();
    await page.fill('#name', 'Lê Văn Bình');
    await page.getByLabel('Tự động IN HOA').uncheck();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Gập đôi' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: /Hội nghị · xanh dương/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(fontRow(page, 'Garamond')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: /Nhỏ · 15/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#name')).toHaveValue('Lê Văn Bình');
    await expect(page.getByLabel('Tự động IN HOA')).not.toBeChecked();
  });

  for (const bad of ['{not json', '[]', '"x"', JSON.stringify({ state: { style: { fontId: 5, type: 'zzz' }, content: 7, savedSizes: 'x', quickTemplates: [1, 2], paletteOverrides: { std: 5 } }, version: 2 }), JSON.stringify({ state: { style: { type: 'bronze' } }, version: 0 })]) {
    test(`damaged saved data does not crash the app: ${bad.slice(0, 28)}`, async ({ page }) => {
      await page.evaluate((v) => localStorage.setItem('chuc-danh:v1', v), bad);
      await page.reload();
      await expect(page.getByText('Loại biển').first()).toBeVisible();
      await expect(page.locator('svg[role=img]')).toBeVisible();
    });
  }

  test('an empty storage gives the defaults', async ({ page }) => {
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect(page.getByRole('button', { name: /Lớn · 24/ })).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('free colours on a Mica plate', () => {
  const bgFill = (page: Page) => page.locator('svg[role=img] rect').first().getAttribute('fill');
  const textFill = (page: Page) => page.locator('svg[role=img] text').first().getAttribute('fill');

  test('"Tuỳ chỉnh" lets the user pick colours, keeps the print modes, and is remembered', async ({ page }) => {
    expect(await bgFill(page)).toBe('#E10F1A'); // standard palette first
    await page.getByRole('button', { name: /Tự chọn màu nền/ }).click();
    await expect(page.getByRole('button', { name: /Tự chọn màu nền/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Màu nền', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Xanh lá đậm', exact: true }).click();
    await page.getByRole('button', { name: 'Trắng', exact: true }).first().click(); // text colour row comes first
    expect(await bgFill(page)).toBe('#1F5A32');
    expect(await textFill(page)).toBe('#FFFFFF');
    await expect(page.getByRole('status').filter({ hasText: 'khó đọc' })).toHaveCount(0);

    // still a Mica plate: the three print modes are there and work
    await page.getByRole('button', { name: 'Gập đôi' }).click();
    await expect(page.getByRole('button', { name: 'Gập đôi' })).toHaveAttribute('aria-pressed', 'true');

    // text and background nearly the same: the app says so
    await page.getByLabel('Chọn màu khác').nth(0).fill('#1f5b33'); // text colour almost equal to the background
    await expect(page.getByRole('status').filter({ hasText: 'khó đọc' })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('button', { name: /Tự chọn màu nền/ })).toHaveAttribute('aria-pressed', 'true');
    expect(await bgFill(page)).toBe('#1F5A32');
    expect((await textFill(page))?.toUpperCase()).toBe('#1F5B33');

    // going back to a locked palette restores its colours
    await page.getByRole('button', { name: /Chuẩn · đỏ, vàng/ }).click();
    expect(await bgFill(page)).toBe('#E10F1A');
  });
});

test.describe('quick templates', () => {
  test('chips fill the text, can be edited, and are remembered', async ({ page }) => {
    await expect(page.getByText('Mẫu nhanh')).toHaveCount(0); // only in 1-line mode
    await page.getByRole('button', { name: '1 dòng' }).click();
    const chips = page.locator('[aria-labelledby=qt-title] button');
    expect(await chips.allTextContents()).toEqual(['BAN TỔ CHỨC', 'BAN CHÍNH TRỊ', 'BAN THAM MƯU', 'BAN HẬU CẦN', 'BAN KỸ THUẬT', 'ĐẠI BIỂU', 'KHÁCH MỜI', 'CHỦ TỌA', 'THƯ KÝ']);
    await page.getByRole('button', { name: 'KHÁCH MỜI' }).click();
    await expect(page.locator('#single')).toHaveValue('KHÁCH MỜI');
    expect((await plateText(page)).join('')).toBe('KHÁCH MỜI');
    await page.fill('#single', 'Gõ tự do');
    expect((await plateText(page)).join('')).toBe('GÕ TỰ DO');

    await page.getByRole('button', { name: 'Sửa danh sách' }).click();
    const add = page.getByLabel('Tên mẫu mới');
    await add.fill('Ban quân lực');
    await add.press('Enter');
    await add.fill('ban quân lực');
    await page.getByRole('button', { name: 'Thêm', exact: true }).click();
    await expect(page.getByText('Mẫu này đã có.')).toBeVisible();
    await page.getByRole('button', { name: 'Xoá mẫu THƯ KÝ' }).click();
    await page.getByRole('button', { name: 'Xong' }).click();

    await page.reload();
    const after = await chips.allTextContents();
    expect(after).toContain('Ban quân lực');
    expect(after).not.toContain('THƯ KÝ');

    await page.getByRole('button', { name: 'Sửa danh sách' }).click();
    await page.getByRole('button', { name: 'Khôi phục mẫu gốc' }).click();
    await expect(page.getByText('THƯ KÝ×')).toBeVisible();
    await expect(page.getByText('Ban quân lực×')).toHaveCount(0);
  });
});

test.describe('sizes', () => {
  test('input is checked, a size can be saved with a name, applied, deleted and remembered', async ({ page }) => {
    await page.fill('#wcm', 'abc');
    await expect(page.getByText('Chỉ nhập số, ví dụ 24 hoặc 12,5.')).toBeVisible();
    await expect(page.getByRole('button', { name: /Lưu kích thước này/ })).toBeDisabled();
    await page.fill('#wcm', '300');
    await expect(page.getByText('Nhập từ 2 đến 120 cm.')).toBeVisible();
    await page.fill('#wcm', '');
    await expect(page.getByText('Nhập số đo (cm).')).toBeVisible();
    await page.fill('#wcm', '20,5');
    await page.fill('#hcm', '10.5');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.locator('svg[role=img]')).toHaveAttribute('viewBox', '0 0 205 105');

    await page.getByRole('button', { name: /Lưu kích thước này/ }).click();
    await expect(page.locator('#size-name')).toHaveValue('20,5 × 10,5 cm');
    await page.fill('#size-name', 'Bàn họp nhỏ');
    await page.getByRole('button', { name: 'Lưu', exact: true }).click();
    const chip = page.getByRole('button', { name: 'Bàn họp nhỏ', exact: true });
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: /Lớn · 24/ }).click();
    await chip.click();
    await expect(page.locator('#wcm')).toHaveValue('20,5');

    await page.getByRole('button', { name: /Lưu kích thước này/ }).click();
    await page.getByRole('button', { name: 'Lưu', exact: true }).click();
    await expect(page.getByText('Kích thước này đã có trong danh sách.')).toBeVisible();

    await page.reload();
    await expect(chip).toBeVisible();
    await page.getByRole('button', { name: 'Xoá kích thước Bàn họp nhỏ' }).click();
    await expect(chip).toHaveCount(0);
  });
});

test.describe('text on the plate', () => {
  test('an empty field shows a faded hint and a warning, not a hole', async ({ page }) => {
    await page.fill('#rank', '');
    await page.fill('#name', '');
    const t = await plateText(page);
    expect(t).toContain('CẤP BẬC');
    expect(t).toContain('HỌ VÀ TÊN');
    expect(await pills(page)).toContain('Chưa nhập họ và tên');
  });

  test('NGUYỄN THỊ HOÀNG DIỆP, ƯỚC and ĐẶNG have no missing-glyph warning in any of the 14 fonts', async ({ page }) => {
    await page.fill('#rank', 'ƯỚC');
    await page.fill('#name', 'NGUYỄN THỊ HOÀNG DIỆP');
    await page.fill('#role', 'ĐẶNG');
    const labels = ['Sans-serif · đậm, hẹp', 'Arial', 'Helvetica', 'Calibri', 'Myriad', 'Franklin Gothic', 'Futura', 'Optima', 'Times New Roman', 'Garamond', 'Bodoni', 'Clarendon', 'Trajan', 'Monotype Corsiva'];
    for (const l of labels) {
      await fontRow(page, l).click();
      await expect(fontRow(page, l)).toHaveAttribute('aria-pressed', 'true');
      expect((await pills(page)).filter((p) => p.includes('thiếu chữ')), l).toEqual([]);
    }
  });
});

test.describe('fonts of your own', () => {
  test('an uploaded font is used on the plate, kept after a reload, and can be removed', async ({ page }) => {
    await uploadFont(page, 'liberation.ttf', liberationTtf());
    await expect(page.getByText('Font của bạn', { exact: true })).toBeVisible();
    expect(await page.locator('svg[role=img] text').first().getAttribute('font-family')).toMatch(/^"cf-/);
    await expect(page.getByText('Thiếu dấu', { exact: true }).first()).toBeVisible(); // this one has no Vietnamese tone letters

    await page.reload();
    await expect(page.getByText('Font của bạn', { exact: true })).toBeVisible();
    expect(await page.locator('svg[role=img] text').first().getAttribute('font-family')).toMatch(/^"cf-/);
    expect(await page.evaluate(() => document.fonts.check('700 20px "' + document.querySelector('svg[role=img] text')!.getAttribute('font-family')!.match(/"(cf-[^"]+)"/)![1] + '"'))).toBe(true);

    await page.getByRole('button', { name: /^Xoá font/ }).click();
    await expect(page.getByText('Font của bạn', { exact: true })).toHaveCount(0);
    await expect(page.locator('section button[aria-pressed=true]').filter({ hasText: 'Mặc định' })).toHaveCount(1);
  });

  test('a font without Vietnamese: the missing letters are named, in the list and on the plate', async ({ page }) => {
    await uploadFont(page, 'novn.ttf', noVietnameseTtf());
    const warn = page.getByRole('alert').filter({ hasText: 'thiếu' }).first();
    await expect(warn).toContainText(/thiếu \d+ chữ tiếng Việt/);
    expect(await warn.textContent()).toMatch(/[ĂÂƯẠ]/);
    await expect(page.getByText('Thiếu dấu', { exact: true }).first()).toBeVisible();
    await page.fill('#rank', 'ƯỚC');
    await page.fill('#name', 'NGUYỄN THỊ HOÀNG DIỆP');
    await page.fill('#role', 'ĐẶNG');
    const chip = (await pills(page)).filter((p) => p.includes('thiếu chữ'));
    expect(chip).toHaveLength(1);
    for (const ch of ['Ư', 'Ễ', 'Đ']) expect(chip[0]).toContain(ch);
    await page.fill('#rank', 'AB');
    await page.fill('#name', 'NGUYEN VAN A');
    await page.fill('#role', 'TRUONG BAN');
    expect((await pills(page)).filter((p) => p.includes('thiếu chữ'))).toEqual([]);
  });

  test('a font whose licence forbids embedding is flagged, a damaged file is refused politely', async ({ page }) => {
    await uploadFont(page, 'restricted.ttf', restrictedTtf());
    await expect(page.getByText('Nhà làm font không cho nhúng')).toBeVisible();
    await expect(page.getByText('Font này không cho nhúng vào file PDF', { exact: true })).toBeVisible();
    await uploadFont(page, 'not-a-font.ttf', Buffer.from('hello world '.repeat(300)));
    await expect(page.getByText(/Không đọc được file này/)).toBeVisible();
  });

  test('the same font twice is not added twice', async ({ page }) => {
    await uploadFont(page, 'a.ttf', liberationTtf());
    await expect(page.getByRole('button', { name: /^Xoá font/ })).toHaveCount(1);
    await uploadFont(page, 'b.ttf', liberationTtf());
    await expect(page.getByText('Font này đã có trong danh sách. Đã chọn lại.')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Xoá font/ })).toHaveCount(1);
  });
});

test.describe('fonts installed on this computer', () => {
  test.use({ permissions: ['local-fonts'] });
  test('the picker lists the fonts, filters them and adds the chosen one', async ({ page }) => {
    const count = await page.evaluate(async () => ('queryLocalFonts' in window ? (await (window as unknown as { queryLocalFonts(): Promise<unknown[]> }).queryLocalFonts()).length : 0));
    test.skip(count === 0, 'this browser or machine has no local font access');
    await page.getByRole('button', { name: /Dùng font cài trên máy/ }).click();
    const dlg = page.getByRole('dialog');
    await expect(dlg.getByLabel('Lọc font theo tên')).toBeVisible();
    const first = dlg.locator('li button').first();
    const name = (await first.innerText()).trim();
    await dlg.getByLabel('Lọc font theo tên').fill(name.slice(0, 6));
    expect(await dlg.locator('li button').count()).toBeGreaterThan(0);
    await dlg.locator('li button', { hasText: name }).first().click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText('Font của bạn', { exact: true })).toBeVisible();
    // the app reads the real letters of the font and says which case it is
    await expect(page.getByText(/Font này đủ dấu tiếng Việt\.|Font này thiếu \d+ chữ tiếng Việt/)).toBeVisible();
  });
});
