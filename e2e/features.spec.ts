import type { Page } from '@playwright/test';
import { download, expect, flat, goExport, importRows, listRows, pdfInfo, test } from './helpers';

const rowsOf = (page: Page) => page.locator('button[aria-label^="Xem trước dòng"]');
const names = async (page: Page) => (await rowsOf(page).allTextContents()).map((t) => t.trim());
// the buttons are named after the row of the Excel file: row 1 is the header, so "Người số k" is on row k + 1
const grip = (page: Page, person: number) => page.getByRole('button', { name: new RegExp(`^Đổi vị trí dòng ${person + 1}:`) });

test.describe('reordering the Excel list', () => {
  test('drag and drop, keyboard, back to the order of the file, and the PDF follows the order on screen', async ({ page }) => {
    await importRows(page, listRows(5));
    expect(await names(page)).toEqual(['Người số 1', 'Người số 2', 'Người số 3', 'Người số 4', 'Người số 5']);
    await expect(page.getByText('Danh sách đã đổi thứ tự')).toHaveCount(0);

    // drag person 4 onto person 1
    await grip(page, 4).dragTo(rowsOf(page).first());
    expect(await names(page)).toEqual(['Người số 4', 'Người số 1', 'Người số 2', 'Người số 3', 'Người số 5']);
    await expect(page.getByText('Danh sách đã đổi thứ tự')).toBeVisible();

    // keyboard: Alt + arrow on the grip of person 4 (now first) moves it down by one
    await grip(page, 4).focus();
    await page.keyboard.press('Alt+ArrowDown');
    expect(await names(page)).toEqual(['Người số 1', 'Người số 4', 'Người số 2', 'Người số 3', 'Người số 5']);
    await expect(grip(page, 4)).toBeFocused(); // the focus follows the row
    await page.keyboard.press('Alt+ArrowUp');
    await page.keyboard.press('Alt+ArrowUp'); // already first: nothing more happens
    expect((await names(page))[0]).toBe('Người số 4');

    // the file comes out in the order shown
    await page.getByRole('button', { name: /Xuất 5 bảng đã chọn/ }).click();
    const info = await pdfInfo((await download(page)).bytes);
    expect(info.pages).toBe(5);
    expect(info.texts.map((t) => /NGƯỜISỐ(\d)/.exec(flat(t))?.[1])).toEqual(['4', '1', '2', '3', '5']);

    // back to the file order
    await page.getByRole('button', { name: /Quay lại danh sách/ }).click();
    await page.getByRole('button', { name: 'Trả về thứ tự trong file' }).click();
    expect(await names(page)).toEqual(['Người số 1', 'Người số 2', 'Người số 3', 'Người số 4', 'Người số 5']);
    await expect(page.getByText('Danh sách đã đổi thứ tự')).toHaveCount(0);
  });
});

test.describe('suggestions for rank and post', () => {
  const options = (page: Page, id: string) => page.locator(`datalist#${id}-list option`).evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));

  test('ranks are offered; a post that was typed is offered again after a reload, before the built-in ones', async ({ page }) => {
    const ranks = await options(page, 'rank');
    expect(ranks).toContain('Đại tá');
    expect(ranks).toContain('Binh nhì');
    expect(ranks.indexOf('Đại tướng')).toBeLessThan(ranks.indexOf('Thiếu úy'));
    expect(await options(page, 'role')).toContain('Chỉ huy trưởng');

    await page.fill('#role', 'Trưởng đoàn kiểm tra');
    await page.locator('#name').focus(); // leaving the box remembers the post
    await page.reload();
    const roles = await options(page, 'role');
    expect(roles[0]).toBe('Trưởng đoàn kiểm tra');
    expect(roles).toContain('Chỉ huy trưởng');
    // suggestions never block free typing
    await page.fill('#rank', 'Đại tá QĐ');
    expect(await page.locator('svg[role=img] text').allTextContents()).toContain('ĐẠI TÁ QĐ');
  });
});

test.describe('"2 mặt" with a different text on the back', () => {
  test('the toolbar shows either side, and the PDF has the front text on page 1 and the back text on page 2', async ({ page }) => {
    await page.getByRole('button', { name: '2 mặt', exact: true }).click();
    await expect(page.getByLabel('Mặt sau có chữ khác mặt trước')).not.toBeChecked();
    await expect(page.getByRole('button', { name: 'Mặt sau', exact: true })).toHaveCount(0); // no side switch while both sides are the same
    await page.getByLabel('Mặt sau có chữ khác mặt trước').check();
    await page.fill('#back-role', 'Khách mời');
    await page.fill('#back-name', ''); // empty: the name of the front is used

    await page.getByRole('button', { name: 'Mặt sau', exact: true }).click();
    const back = (await page.locator('svg[role=img] text').allTextContents()).join('|');
    expect(back).toContain('KHÁCH MỜI');
    expect(back).toContain('TRẦN VĂN AN'); // name taken from the front
    await page.getByRole('button', { name: 'Mặt trước', exact: true }).click();
    expect((await page.locator('svg[role=img] text').allTextContents()).join('|')).toContain('PHÓ CHỈ HUY');

    await goExport(page);
    await expect(page.getByText('Chữ riêng')).toBeVisible();
    const info = await pdfInfo((await download(page)).bytes);
    expect(info.pages).toBe(2);
    expect(flat(info.texts[0])).toContain('PHÓCHỈHUYTRƯỞNG');
    expect(flat(info.texts[0])).not.toContain('KHÁCHMỜI');
    expect(flat(info.texts[1])).toContain('KHÁCHMỜI');
    expect(flat(info.texts[1])).toContain('TRẦNVĂNAN');

    // remembered
    await page.reload();
    await expect(page.getByLabel('Mặt sau có chữ khác mặt trước')).toBeChecked();
    await expect(page.locator('#back-role')).toHaveValue('Khách mời');
  });

  test('for a list, the typed back text is shared and empty boxes take each person\'s own text', async ({ page }) => {
    await page.getByRole('button', { name: '2 mặt', exact: true }).click();
    await page.getByLabel('Mặt sau có chữ khác mặt trước').check();
    await page.fill('#back-role', 'Đại biểu');
    await importRows(page, listRows(3));
    await page.getByRole('button', { name: /Xuất 3 bảng đã chọn/ }).click();
    const info = await pdfInfo((await download(page)).bytes);
    expect(info.pages).toBe(6);
    expect(flat(info.texts[1])).toContain('NGƯỜISỐ1');
    expect(flat(info.texts[1])).toContain('ĐẠIBIỂU');
    expect(flat(info.texts[2])).toContain('NGƯỜISỐ2');
    expect(flat(info.texts[2])).toContain('CHIẾNSĨ');
    expect(flat(info.texts[3])).toContain('ĐẠIBIỂU');
  });
});

test.describe('several plates on one sheet', () => {
  const smallCard = async (page: Page) => {
    await page.fill('#wcm', '9');
    await page.fill('#hcm', '5,4');
  };
  const plateCount = (texts: string[]) => texts.map((t) => (flat(t).match(/NGƯỜISỐ\d+/g) ?? []).length);

  test('a list of 25 small plates makes 4 sheets of 8, 8, 8 and 1, with crop marks', async ({ page }) => {
    await smallCard(page);
    await importRows(page, listRows(25));
    await page.getByRole('button', { name: /Xuất 25 bảng đã chọn/ }).click();
    await expect(page.getByText('1 file PDF, 25 trang')).toBeVisible();
    await page.getByLabel(/Xếp nhiều biển trên một tờ/).check();
    await expect(page.getByLabel(/Dấu cắt/)).toBeChecked(); // switched on with it
    await expect(page.getByText(/mỗi tờ A4 dọc xếp 2 × 4 = 8 biển/)).toBeVisible();
    await expect(page.getByText('1 file PDF, 4 trang')).toBeVisible();
    await expect(page.getByText(/1 mặt · 8 biển\/tờ · giấy A4 dọc/)).toBeVisible();
    const info = await pdfInfo((await download(page)).bytes);
    expect(info.pages).toBe(4);
    expect(info.sizes).toEqual([[210, 297], [210, 297], [210, 297], [210, 297]]);
    expect(plateCount(info.texts)).toEqual([8, 8, 8, 1]);
    expect(flat(info.texts[0])).toContain('NGƯỜISỐ1');
    expect(flat(info.texts[3])).toContain('NGƯỜISỐ25');

    // A3 holds more per sheet
    await page.getByRole('button', { name: 'A3', exact: true }).click();
    await expect(page.getByText(/mỗi tờ A3 ngang xếp 4 × 4 = 16 biển/)).toBeVisible();
    const a3 = await pdfInfo((await download(page)).bytes);
    expect(a3.pages).toBe(2); // 16 + 9
    expect(a3.sizes[0]).toEqual([420, 297]); // landscape holds more than portrait

    // switching it off gives one plate per sheet again
    await page.getByLabel(/Xếp nhiều biển trên một tờ/).uncheck();
    await expect(page.getByText('1 file PDF, 25 trang')).toBeVisible();
  });

  test('copies of one plate fill sheets, a plate too big says so, and it is off for the other print modes and for ZIP', async ({ page }) => {
    // the standard 24 x 12,5 cm plate: one per A4 sheet
    await goExport(page);
    await page.getByLabel(/Xếp nhiều biển trên một tờ/).check();
    await expect(page.getByText(/biển này quá lớn: tờ A4 chỉ xếp được 1 biển/)).toBeVisible();
    await page.getByRole('button', { name: 'A3', exact: true }).click();
    await expect(page.getByText(/mỗi tờ A3 dọc xếp 1 × 3 = 3 biển/)).toBeVisible();
    await page.getByLabel(/Xếp nhiều biển trên một tờ/).uncheck();

    await page.getByRole('button', { name: 'Quay lại soạn biển' }).click();
    await smallCard(page);
    await page.getByLabel('Số bản').fill('7');
    await goExport(page);
    await page.getByLabel(/Xếp nhiều biển trên một tờ/).check();
    const one = await pdfInfo((await download(page)).bytes);
    expect(one.pages).toBe(1);
    expect(plateCount([one.texts[0]])).toEqual([0]); // the editor plate has "Trần Văn An", not "Người số"
    expect((flat(one.texts[0]).match(/TRẦNVĂNAN/g) ?? []).length).toBe(7);

    // other print modes: the option is off
    await page.getByRole('button', { name: 'Quay lại soạn biển' }).click();
    await page.getByRole('button', { name: '2 mặt', exact: true }).click();
    await goExport(page);
    await expect(page.getByLabel(/Xếp nhiều biển trên một tờ/)).toBeDisabled();
    await expect(page.getByText(/chỉ dùng cho PDF kiểu 1 mặt/)).toBeVisible();
    expect((await pdfInfo((await download(page)).bytes)).pages).toBe(14); // 7 copies x front and back
  });

  test('"Gập đôi": folded cards share a sheet, each plate printed on both halves; a card too big on A4 points to A3', async ({ page }) => {
    await page.getByRole('button', { name: 'Gập đôi' }).click();
    await smallCard(page);
    await importRows(page, listRows(5));
    await page.getByRole('button', { name: /Xuất 5 bảng đã chọn/ }).click();
    await expect(page.getByText('1 file PDF, 5 trang')).toBeVisible();
    await page.getByLabel(/Xếp nhiều biển trên một tờ/).check();
    await expect(page.getByText(/mỗi tờ A4 dọc xếp 2 × 2 = 4 biển gập đôi/)).toBeVisible();
    await expect(page.getByText('1 file PDF, 2 trang')).toBeVisible();
    await expect(page.getByText(/4 biển\/tờ · giấy A4 dọc/)).toBeVisible();
    await page.getByLabel(/Vạch gập ở giữa/).check();
    const info = await pdfInfo((await download(page)).bytes);
    expect(info.pages).toBe(2);
    expect(info.sizes).toEqual([[210, 297], [210, 297]]);
    expect(plateCount(info.texts)).toEqual([8, 2]); // both halves of every card
    expect(flat(info.texts[1])).toContain('NGƯỜISỐ5');
  });

  test('"Gập đôi" 15 x 9 cm: one folded card per A4 (it opens to 15 x 18 cm), two per A3', async ({ page }) => {
    await page.getByRole('button', { name: 'Gập đôi' }).click();
    await page.fill('#wcm', '15');
    await page.fill('#hcm', '9');
    await page.getByLabel('Số bản').fill('3');
    await goExport(page);
    await page.getByLabel(/Xếp nhiều biển trên một tờ/).check();
    await expect(page.getByText(/biển gập đôi \(khi mở ra 15 × 18 cm\) quá lớn: tờ A4 chỉ xếp được 1 biển; chọn A3 để xếp 2 biển/)).toBeVisible();
    await expect(page.getByText('1 file PDF, 3 trang')).toBeVisible();
    await page.getByRole('button', { name: 'A3', exact: true }).click();
    await expect(page.getByText(/mỗi tờ A3 ngang xếp 2 × 1 = 2 biển gập đôi/)).toBeVisible();
    await expect(page.getByText('1 file PDF, 2 trang')).toBeVisible();
    const a3 = await pdfInfo((await download(page)).bytes);
    expect(a3.pages).toBe(2);
    expect(a3.sizes).toEqual([[420, 297], [420, 297]]);
    expect((flat(a3.texts[0]).match(/TRẦNVĂNAN/g) ?? []).length).toBe(4); // 2 cards x 2 halves
    expect((flat(a3.texts[1]).match(/TRẦNVĂNAN/g) ?? []).length).toBe(2);
  });

  test('"In ngay" prints the same sheets', async ({ page }) => {
    await page.evaluate(() => {
      (window as unknown as { __prints: number }).__prints = 0;
      window.print = () => void ((window as unknown as { __prints: number }).__prints += 1);
    });
    await smallCard(page);
    await page.getByLabel('Số bản').fill('10');
    await goExport(page);
    await page.getByLabel(/Xếp nhiều biển trên một tờ/).check();
    await page.getByRole('button', { name: /Mở hộp thoại in ngay/ }).click();
    await page.waitForFunction(() => (window as unknown as { __prints: number }).__prints > 0);
    await page.emulateMedia({ media: 'print' });
    const info = await pdfInfo(new Uint8Array(await page.pdf({ preferCSSPageSize: true })));
    expect(info.pages).toBe(2); // 10 plates: 8 + 2
    expect(Math.abs(info.sizes[0][0] - 210)).toBeLessThan(0.3);
    expect(Math.abs(info.sizes[0][1] - 297)).toBeLessThan(0.3);
    expect(flat(info.texts[0]).match(/TRẦNVĂNAN/g)).toHaveLength(8);
    expect(flat(info.texts[1]).match(/TRẦNVĂNAN/g)).toHaveLength(2);
  });
});
