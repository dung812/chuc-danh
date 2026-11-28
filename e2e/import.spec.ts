import { dlButton, download, expect, flat, goImport, HEADER, importRows, listRows, openFile, pageCount, pdfInfo, test, unzip, xlsx, type Cell } from './helpers';

const rowsOf = (page: import('@playwright/test').Page) => page.locator('button[aria-label^="Xem trước dòng"]');
const list = (page: import('@playwright/test').Page) => page.locator('section[aria-label="Danh sách người"]');

const NORMAL: Cell[][] = [
  HEADER,
  ['Thiếu úy', 'Nguyễn Văn Ân', 'Phó trung đội trưởng'],
  ['Trung úy', 'Trần Quốc Hưng', 'Trung đội trưởng'],
  ['Thượng úy', 'Lê Hoàng Diệu', 'Chính trị viên'],
  ['Đại úy', 'Phạm Văn Minh', ''],
  [],
  ['Trung úy', 'Đặng Thị Ngọc Huyền', 'Trung đội phó'],
  ['Thiếu úy', 'Nguyễn Thị Hoàng Diệp Quỳnh Anh Thư Ngọc', 'Phó chỉ huy trưởng kiêm trưởng ban chỉ đạo diễn tập khu vực phòng thủ'],
  ['Thượng úy', 'Vũ Đình Khôi', 'Đại đội phó'],
  ['', 'Bùi Thanh Tùng', 'Trung đội trưởng'],
];

test.describe('before a file is chosen', () => {
  test('the screen invites to choose a file, there are no made-up people, and the template can be downloaded and read back', async ({ page }) => {
    await goImport(page);
    await expect(page.getByText('Chưa có danh sách')).toBeVisible();
    await expect(rowsOf(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Xuất 0 bảng đã chọn/ })).toBeDisabled();
    const f = await download(page, () => page.getByRole('button', { name: /Tải file Excel mẫu/ }).click());
    expect(f.name).toBe('mau-danh-sach-bang-chuc-danh.xlsx');
    await openFile(page, f.name, f.bytes);
    await expect(rowsOf(page)).toHaveCount(2);
    await expect(page.locator('#c4')).toHaveValue('3'); // the "Số bản" column of the template is recognised
  });
});

test.describe('a normal file', () => {
  test('rows, statuses, selection, preview, copies and manual column mapping', async ({ page }) => {
    await importRows(page, NORMAL);
    await expect(rowsOf(page)).toHaveCount(8);
    await expect(page.getByText('Đã bỏ qua 1 dòng trống.')).toBeVisible();
    await expect(page.locator('#c1')).toHaveValue('0');
    await expect(page.locator('#c2')).toHaveValue('1');
    await expect(page.locator('#c3')).toHaveValue('2');
    await expect(page.getByLabel('Dòng đầu là tiêu đề cột')).toBeChecked();

    const text = await list(page).innerText();
    expect(text).toMatch(/Thiếu chức vụ/);
    expect(text).toMatch(/Thiếu cấp bậc/);
    expect(text).toMatch(/dài, tự co chữ/);
    // rows with missing information are not selected at first: 6 of 8 are
    await expect(list(page).locator('input[type=checkbox]:checked')).toHaveCount(6);
    await expect(page.getByRole('button', { name: /Xuất 6 bảng đã chọn/ })).toBeVisible();
    // row numbers are the numbers in Excel
    await expect(rowsOf(page).first()).toHaveAttribute('aria-label', /dòng 2/);

    await page.getByLabel('Chọn tất cả các dòng').click();
    await expect(page.getByRole('button', { name: /Xuất 8 bảng đã chọn/ })).toBeVisible();
    await page.getByLabel('Chọn tất cả các dòng').click();
    await expect(page.getByRole('button', { name: /Xuất 0 bảng đã chọn/ })).toBeDisabled();
    await page.getByRole('button', { name: 'Chỉ chọn các dòng không lỗi' }).click();
    await expect(page.getByRole('button', { name: /Xuất 6 bảng đã chọn/ })).toBeVisible();

    await rowsOf(page).nth(2).click();
    expect((await page.locator('svg[role=img] text').allTextContents()).join(' ')).toContain('LÊ HOÀNG DIỆU');

    const copies = page.getByLabel('Số bản của dòng 3', { exact: true });
    await copies.fill('4');
    await expect(page.getByText(/6 người · 9 bản/)).toBeVisible();

    await page.getByLabel('Dòng đầu là tiêu đề cột').uncheck();
    await expect(rowsOf(page)).toHaveCount(9); // the header row is now a person
    await page.getByLabel('Dòng đầu là tiêu đề cột').check();
    await expect(rowsOf(page)).toHaveCount(8);

    await page.locator('#c1').selectOption({ label: 'Cột C · Chức vụ' });
    await page.locator('#c3').selectOption({ label: 'Cột A · Cấp bậc' });
    await expect(rowsOf(page).first().locator('xpath=..')).toContainText('Phó trung đội trưởng');
    await page.locator('#c2').selectOption({ value: '-1' });
    await expect(page.getByText('Hãy chọn cột Họ và tên.')).toBeVisible();
    await expect(rowsOf(page)).toHaveCount(0);
    await page.locator('#c2').selectOption({ value: '1' });
    await expect(rowsOf(page)).toHaveCount(8);
  });

  test('rows are reachable and selectable with the keyboard', async ({ page }) => {
    await importRows(page, NORMAL);
    await rowsOf(page).nth(1).focus();
    await page.keyboard.press('Enter');
    await expect(rowsOf(page).nth(1)).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('other layouts of files', () => {
  test('a title above the header, a numbering column, other header names, a merged rank', async ({ page }) => {
    const bytes = await xlsx(
      {
        DS: [
          ['DANH SÁCH ĐẠI BIỂU'],
          [],
          ['STT', 'Mã', 'Quân hàm', 'Họ tên', 'Chức danh'],
          [1, 'A1', 'Đại tá', 'Phạm Văn Cường', 'Tham mưu phó'],
          [2, 'A2', null, 'Đỗ Thị Dung', 'Trợ lý'],
          [3, 'A3', null, 'Hồ Minh Đức', 'Trợ lý'],
        ],
      },
      (ws) => {
        ws.mergeCells('A1:E1');
        ws.mergeCells('C4:C6');
      },
    );
    await goImport(page);
    await openFile(page, 'shifted.xlsx', bytes);
    await expect(rowsOf(page)).toHaveCount(3);
    await expect(page.locator('#c1')).toHaveValue('2');
    await expect(page.locator('#c2')).toHaveValue('3');
    await expect(page.locator('#c3')).toHaveValue('4');
    expect((await list(page).innerText()).match(/Đại tá/g)).toHaveLength(3); // the merged rank is filled down
  });

  test('no header row: the first three columns are read in order and the first row stays', async ({ page }) => {
    await importRows(page, [['Đại tá', 'Nguyễn Văn An', 'Chỉ huy'], ['Thiếu tá', 'Lê Bình', 'Phó chỉ huy']]);
    await expect(page.getByText(/Không thấy dòng tiêu đề/)).toBeVisible();
    await expect(page.getByLabel('Dòng đầu là tiêu đề cột')).not.toBeChecked();
    await expect(rowsOf(page)).toHaveCount(2);
  });

  test('CSV with semicolons and a BOM, with a copies column', async ({ page }) => {
    await goImport(page);
    await openFile(page, 'ds.csv', Buffer.from('﻿Họ tên;Chức danh;Quân hàm;Số lượng\r\nNguyễn Văn An;Trợ lý;Đại úy;2\r\nLê Bình;Phó;Thiếu tá;1\r\n'));
    await expect(rowsOf(page)).toHaveCount(2);
    await expect(page.getByLabel('Số bản của dòng 2', { exact: true })).toHaveValue('2');
  });

  test('several sheets: the first one with people is opened, the others can be chosen', async ({ page }) => {
    await goImport(page);
    await openFile(
      page,
      'nhieu-trang.xlsx',
      await xlsx({ 'Ghi chú': [['Hướng dẫn: nhập ở trang Danh sách']], 'Danh sách': [HEADER, ['Đại tá', 'An', 'Chỉ huy']], 'Trang khác': [HEADER, ['Thiếu tá', 'Bình', 'Phó'], ['Thiếu tá', 'Cường', 'Phó']] }),
    );
    await expect(page.locator('#sheet')).toHaveValue('1');
    await expect(rowsOf(page)).toHaveCount(1);
    await page.locator('#sheet').selectOption({ label: 'Trang khác' });
    await expect(rowsOf(page)).toHaveCount(2);
  });

  test('a file that was dropped on the page is read like a chosen one', async ({ page }) => {
    await goImport(page);
    const b64 = Buffer.from(await xlsx({ S: [['Đại tá', 'Nguyễn Văn An', 'Chỉ huy']] })).toString('base64');
    await page.evaluate((b64) => {
      const dt = new DataTransfer();
      dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'keo-tha.xlsx'));
      document.querySelector('#app-root main')!.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, b64);
    await expect(page.getByText('keo-tha.xlsx')).toBeVisible();
    await expect(rowsOf(page)).toHaveCount(1);
  });
});

test.describe('files that cannot be read', () => {
  const cases: [string, Buffer, RegExp][] = [
    ['anh.xlsx', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 1, 0]), /không phải file Excel/],
    ['trong.xlsx', Buffer.alloc(0), /File này trống/],
    ['mat-khau.xlsx', Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, ...new Array(2000).fill(0)]), /mật khẩu hoặc là định dạng cũ/],
    ['hong.xlsx', Buffer.from([0x50, 0x4b, 0x03, 0x04, ...new Array(500).fill(9)]), /Không đọc được file này/],
  ];
  for (const [name, buffer, message] of cases) {
    test(`${name}: a clear message, and the list that was open is kept`, async ({ page }) => {
      await importRows(page, NORMAL);
      await openFile(page, name, buffer);
      await expect(page.getByRole('alert').first()).toContainText(message);
      await expect(rowsOf(page)).toHaveCount(8);
      await openFile(page, 'tot.xlsx', await xlsx({ S: NORMAL }));
      await expect(page.getByRole('alert')).toHaveCount(0); // a good file clears the message
    });
  }

  test('a workbook without data, and a header with no rows below it', async ({ page }) => {
    await goImport(page);
    await openFile(page, 'trang.xlsx', await xlsx({ S: [[]] }));
    await expect(page.getByRole('alert').first()).toContainText(/không có trang tính nào có dữ liệu/);
    await openFile(page, 'chi-tieu-de.xlsx', await xlsx({ S: [HEADER] }));
    await expect(page.getByText(/Không thấy dòng dữ liệu nào/)).toBeVisible();
  });
});

test.describe('long lists', () => {
  test('620 rows: the first 500 are read with a warning and the table is shown in pages', async ({ page }) => {
    await importRows(page, listRows(620));
    await expect(page.getByText(/File có 620 người/)).toBeVisible();
    await expect(rowsOf(page)).toHaveCount(200);
    await expect(page.getByText('Đang hiện 200 / 500 dòng')).toBeVisible();
    await page.getByRole('button', { name: /^Hiện thêm 100 dòng$/ }).click();
    await expect(rowsOf(page)).toHaveCount(300);
    await page.getByRole('button', { name: 'Hiện tất cả' }).click();
    await expect(rowsOf(page)).toHaveCount(500);
    // the rows that were not on screen are still selected
    await expect(page.getByRole('button', { name: /Xuất 500 bảng đã chọn/ })).toBeVisible();
  });

  test('300 rows are read in order', async ({ page }) => {
    await importRows(page, listRows(300));
    await expect(page.getByRole('heading', { name: '300 người' })).toBeVisible();
    await expect(rowsOf(page).first()).toContainText('Người số 1');
  });
});

test.describe('merged PDF of the list', () => {
  test('100 people with their own copies: pages = sum of copies, in file order, with a progress bar', async ({ page }) => {
    await importRows(page, listRows(100, true));
    await expect(page.getByText('100 người · 200 bản')).toBeVisible();
    await page.getByRole('button', { name: /Xuất 100 bảng đã chọn/ }).click();
    await expect(dlButton(page)).toHaveText('Tải PDF · 200 trang');
    let sawProgress = false;
    const poll = (async () => {
      for (let i = 0; i < 400 && !sawProgress; i++) {
        sawProgress = (await page.getByRole('progressbar').count()) > 0;
        await page.waitForTimeout(20);
      }
    })();
    const t0 = Date.now();
    const f = await download(page);
    const seconds = (Date.now() - t0) / 1000;
    await poll;
    const info = await pdfInfo(f.bytes);
    expect(info.pages).toBe(200);
    const firstPageOf = (n: number) => { let s = 0; for (let i = 1; i <= n; i++) s += ((i % 3) + 1); return s; }; // person 1 starts on page 1; (i % 3) + 1 copies each
    for (const person of [1, 2, 3, 51, 100]) expect(flat(info.texts[firstPageOf(person - 1)]), `person ${person}`).toContain(`NGƯỜISỐ${person}`);
    expect(info.texts[0]).toBe(info.texts[1]); // the two copies of person 1 are next to each other
    expect(seconds).toBeLessThan(15);
    expect(sawProgress).toBe(true);
    await expect(page.getByRole('progressbar')).toHaveCount(0);
  });

  test('picking incomplete rows warns before exporting; fold mode gives one sheet per person', async ({ page }) => {
    await importRows(page, NORMAL);
    await page.getByRole('button', { name: 'Sửa kiểu in cho cả danh sách' }).click();
    await page.getByRole('button', { name: 'Gập đôi' }).click();
    await goImport(page);
    await page.getByLabel('Chọn tất cả các dòng').click();
    await page.getByRole('button', { name: /Xuất 8 bảng đã chọn/ }).click();
    let message = '';
    page.once('dialog', async (d) => {
      message = d.message();
      await d.accept();
    });
    const f = await download(page);
    expect(message).toMatch(/trống thông tin|còn trống/i);
    expect(await pageCount(f.bytes)).toBe(8);
  });

  test('the ZIP of a list keeps one PDF per person with that person\'s copies', async ({ page }) => {
    await importRows(page, listRows(12, true));
    await page.getByRole('button', { name: /Xuất 12 bảng đã chọn/ }).click();
    await page.getByRole('button', { name: /ZIP · mỗi người 1 file PDF/ }).click();
    const z = unzip((await download(page)).bytes);
    const pages = await Promise.all(Object.values(z).map(pageCount));
    expect(pages).toEqual(Array.from({ length: 12 }, (_, i) => ((i + 1) % 3) + 1));
  });
});
