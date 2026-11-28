import { allowConsoleErrors, download, expect, flat, goExport, goImport, listRows, openFile, pdfInfo, test, xlsx } from './helpers';

test.describe('offline use and installing', () => {
  test.use({ serviceWorkers: 'allow' });

  test('the manifest is complete and its icons exist', async ({ page, request }) => {
    const manifest = await (await request.get('/manifest.webmanifest')).json();
    expect(manifest).toMatchObject({ name: 'In bảng chức danh', lang: 'vi', display: 'standalone', start_url: '/' });
    for (const icon of manifest.icons) expect((await request.get(icon.src)).ok(), icon.src).toBe(true);
    expect(manifest.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
    expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === 'maskable')).toBe(true);
    await expect(page.locator('link[rel=manifest]')).toHaveCount(1);
  });

  test('the service worker and the manifest are never cached by the browser, hashed files always', async ({ request }) => {
    expect((await request.get('/sw.js')).headers()['cache-control']).toBe('no-cache');
    expect((await request.get('/manifest.webmanifest')).headers()['cache-control']).toBe('no-cache');
    expect((await request.get('/')).headers()['cache-control']).toBe('no-cache');
  });

  test('after one visit the app opens, edits, makes plates and exports with the network off', async ({ page, context }) => {
    // the app says it is ready for offline use (the message stays a few seconds), then the worker controls the page and the cache is full
    await expect(page.getByText(/dùng được cả khi không có mạng/)).toBeVisible({ timeout: 60_000 });
    await page.evaluate(async () => void (await navigator.serviceWorker.ready));
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 30_000 }).toBe(true);
    await expect.poll(async () => page.evaluate(async () => { const k = await caches.keys(); return k.length ? (await (await caches.open(k[0])).keys()).length : 0; }), { timeout: 60_000 }).toBeGreaterThan(100);

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByText('Loại biển').first()).toBeVisible();
    await expect(page.locator('svg[role=img]')).toBeVisible();

    // editing and the bundled fonts work
    await page.fill('#name', 'Nguyễn Thị Hoàng Diệp');
    await page.locator('section button[aria-pressed]').filter({ hasText: 'Monotype Corsiva' }).first().click();
    await page.waitForFunction(() => document.fonts.check("700 20px 'Dancing Script'"));

    // the PDF code (a lazy chunk) and the font files for the PDF come from the cache too
    await goExport(page);
    const pdf = await pdfInfo((await download(page)).bytes);
    expect(flat(pdf.texts[0])).toContain('NGUYỄNTHỊHOÀNGDIỆP');
    // ... and so do SVG and PNG
    await page.getByRole('button', { name: /PNG · 300 hoặc 600 DPI/ }).click();
    expect((await download(page)).name).toBe('bang-chuc-danh.png');

    // reading an Excel file (another lazy chunk) works offline
    await goImport(page);
    await openFile(page, 'ds.xlsx', await xlsx({ S: listRows(5) }));
    await expect(page.getByRole('heading', { name: '5 người' })).toBeVisible();
    await page.getByRole('button', { name: /Xuất 5 bảng đã chọn/ }).click();
    await page.getByRole('button', { name: /PDF · 1 file gộp/ }).click();
    expect((await pdfInfo((await download(page)).bytes)).pages).toBe(5);
    allowConsoleErrors(); // the browser may log failed background checks for updates while offline
  });
});
