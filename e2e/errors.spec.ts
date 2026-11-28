import { allowConsoleErrors, expect, test } from './helpers';

test('a crash shows a calm Vietnamese screen with a way out, and the saved settings survive a reload', async ({ page }) => {
  allowConsoleErrors();
  await page.fill('#name', 'Lê Văn Bình');
  // break something the plate needs on every change, then change the text
  await page.evaluate(() => {
    String.prototype.toLocaleUpperCase = () => {
      throw new Error('boom');
    };
  });
  await page.fill('#name', 'Lê Văn Bình 2');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Có lỗi xảy ra');
  await expect(alert).toContainText('Dữ liệu của bạn vẫn nằm trên máy này');
  await page.reload(); // the crash was in this page only
  await expect(page.getByText('Loại biển').first()).toBeVisible();
  await expect(page.locator('#name')).toHaveValue(/Lê Văn Bình/);
});

test('"Xoá cài đặt đã lưu" clears the saved settings and comes back with the defaults', async ({ page }) => {
  allowConsoleErrors();
  await page.fill('#name', 'Tên đã lưu');
  await page.evaluate(() => {
    String.prototype.toLocaleUpperCase = () => {
      throw new Error('boom');
    };
  });
  await page.fill('#name', 'Tên đã lưu 2');
  await page.getByRole('button', { name: 'Xoá cài đặt đã lưu rồi tải lại' }).click();
  await expect(page.locator('#name')).toHaveValue('Trần Văn An');
});
