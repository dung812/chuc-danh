import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, goExport, goImport, importRows, listRows, test } from './helpers';

/** WCAG 2.0/2.1 A and AA plus axe's best practices. Serious and critical problems fail the test; everything is printed. */
async function scan(page: Page, where: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze();
  const lines = violations.map((v) => `${v.impact} ${v.id}: ${v.help} (${v.nodes.length}) e.g. ${v.nodes[0]?.target.join(' ')}`);
  if (lines.length) console.log(`[axe] ${where}\n  ${lines.join('\n  ')}`);
  expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id), `${where}: serious problems`).toEqual([]);
  expect(violations.map((v) => v.id), `${where}: any problem`).toEqual([]);
}

test.describe('accessibility (axe)', () => {
  test('editor: 3 lines, 1 line with the template editor, bronze', async ({ page }) => {
    await scan(page, 'editor');
    await page.getByRole('button', { name: /Tự chọn màu nền/ }).click();
    await scan(page, 'editor, Mica with free colours');
    await page.getByRole('button', { name: /Chuẩn · đỏ, vàng/ }).click();
    await page.getByRole('button', { name: '2 mặt', exact: true }).click();
    await scan(page, 'editor, 2 mặt');
    await page.getByLabel('Mặt sau có chữ khác mặt trước').check();
    await page.getByRole('button', { name: 'Mặt sau', exact: true }).click();
    await scan(page, 'editor, 2 mặt with a back of its own');
    await page.getByLabel('Mặt sau có chữ khác mặt trước').uncheck();
    await page.getByRole('button', { name: '1 dòng' }).click();
    await page.getByRole('button', { name: 'Sửa danh sách' }).click();
    await scan(page, 'editor, 1 line, templates being edited');
    await page.getByRole('button', { name: /Đồng đế gỗ/ }).click();
    await scan(page, 'editor, bronze');
    await page.getByRole('button', { name: /Lưu kích thước này/ }).click();
    await scan(page, 'editor, naming a size');
  });

  test('import: empty, with a list, with an error', async ({ page }) => {
    await goImport(page);
    await scan(page, 'import, empty');
    await importRows(page, listRows(8, true));
    await scan(page, 'import, with a list');
    await page.getByRole('button', { name: /^Đổi vị trí dòng 3:/ }).dragTo(page.getByRole('button', { name: /^Xem trước dòng 2/ }));
    await expect(page.getByText('Danh sách đã đổi thứ tự')).toBeVisible();
    await scan(page, 'import, list reordered');
    await page.locator('input[type=file]').first().setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 13]) });
    await expect(page.getByRole('alert').first()).toBeVisible();
    await scan(page, 'import, with an error message');
  });

  test('export: each format, the workshop preset and the colour dialog', async ({ page }) => {
    await goExport(page);
    await scan(page, 'export');
    await page.getByLabel(/Xếp nhiều biển trên một tờ/).check();
    await scan(page, 'export, several plates per sheet');
    await page.getByLabel(/Xếp nhiều biển trên một tờ/).uncheck();
    await page.getByRole('button', { name: /PNG · 300 hoặc 600 DPI/ }).click();
    await scan(page, 'export, PNG');
    await page.getByRole('button', { name: /Gửi xưởng hoặc nhà in/ }).click();
    await scan(page, 'export, workshop preset');
    await page.getByRole('button', { name: /Chỉnh màu chuẩn/ }).click();
    await scan(page, 'colour dialog');
  });
});
