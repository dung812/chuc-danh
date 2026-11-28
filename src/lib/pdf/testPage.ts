import type { Color } from 'pdf-lib';
import { cmykPercent } from '../color';
import { FONTS } from '../fonts';
import type { Palette } from '../palettes';
import { drawTextLine, FontPool, newDocument, paint, PT_PER_MM, type ColorMode } from './render';
import { FaceCache, type FontBytesProvider } from './text';

/**
 * The colour test page: one A4 sheet with the locked Mica colours (background, text and frame), a plate sample drawn like
 * the real one, and frame strokes of three widths. Printed once, it shows how the unit's printer renders the two colours
 * of every palette, so the manager can adjust them ("Chỉnh màu chuẩn"). Uses the colours currently in force.
 */

const pt = (mm: number) => mm * PT_PER_MM;
const PAGE = { w: 210, h: 297 };

export async function renderColorTestPage(palettes: Palette[], mode: ColorMode, fonts: FontBytesProvider): Promise<Uint8Array> {
  const pdf = await newDocument('Trang test màu');
  const pool = new FontPool(pdf);
  const faces = await new FaceCache(fonts).get(FONTS.find((f) => f.id === 'arial')!); // Arimo Bold: has every Vietnamese letter
  const page = pdf.addPage([pt(PAGE.w), pt(PAGE.h)]);
  const c = paint(mode);

  const rect = (x: number, y: number, w: number, h: number, color: Color, outline = false) =>
    page.drawRectangle({ x: pt(x), y: pt(PAGE.h - y - h), width: pt(w), height: pt(h), color, ...(outline ? { borderColor: c.black, borderWidth: 0.25 } : {}) });
  const text = (s: string, size: number, x: number, baseline: number, align: 'middle' | 'start' = 'start', color: Color = c.black) =>
    drawTextLine(page, pool, faces, s, size, { x, baseline, pageH: PAGE.h, align }, color);

  await text('Trang test màu', 7, 15, 22);
  await text('In ở tỉ lệ 100%, bật In màu, tắt chế độ tiết kiệm mực. Đặt cạnh mẫu giấy chuẩn của đơn vị', 3.3, 15, 31);
  await text('rồi so màu. Nếu màu in bị lệch, người quản lý vào Xuất file > Chỉnh màu chuẩn để sửa.', 3.3, 15, 36);
  await text(mode === 'cmyk' ? 'Trang này dùng màu CMYK (gửi xưởng).' : 'Trang này dùng màu RGB (máy in văn phòng).', 3.3, 15, 41);

  let y0 = 50;
  for (const p of palettes) {
    const [bg, fg] = [c.of(p.bg), c.of(p.fg)];
    const cm = (hex: string) => cmykPercent(hex).map((v, i) => 'CMYK'[i] + v).join(' ');
    await text(p.title, 4.6, 15, y0 + 5);
    await text(`Nền ${p.bg}  (${cm(p.bg)})`, 3.2, 15, y0 + 10);
    await text(`Chữ và khung ${p.fg}  (${cm(p.fg)})`, 3.2, 15, y0 + 14.5);

    // a plate drawn like the real one (inset 4.5 % and frame 1.4 % of the height)
    const px = 15, py = y0 + 18, pw = 96, ph = 50;
    const inset = ph * 0.045, border = Math.max(0.6, ph * 0.014);
    rect(px, py, pw, ph, bg);
    page.drawRectangle({ x: pt(px + inset + border / 2), y: pt(PAGE.h - (py + ph - inset - border / 2)), width: pt(pw - 2 * inset - border), height: pt(ph - 2 * inset - border), borderColor: fg, borderWidth: pt(border) });
    await text('ĐẠI TÁ', 9, px + pw / 2, py + ph / 2 + 3.2, 'middle', fg);

    // the two colours as plain squares
    rect(120, py, 30, 30, bg, true);
    await text('Nền', 3.2, 135, py + 35, 'middle');
    rect(155, py, 30, 30, fg, true);
    await text('Chữ và khung', 3.2, 170, py + 35, 'middle');

    // frame strokes of three widths on the background
    rect(120, py + 38, 65, 12, bg);
    [0.5, 1, 2].forEach((w, i) => rect(124, py + 41 + i * 3.4 - w / 2 + 0.5, 57, w, fg));
    await text('Nét khung 0,5 · 1 · 2 mm', 3.2, 152.5, py + 54, 'middle');
    y0 += 80;
  }
  return pdf.save();
}
