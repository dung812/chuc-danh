# Product spec (LOCKED by the product owner)

Web app to design and print military "bảng chức danh" (name / title plates). It replaces CorelDRAW work
(drag-and-drop, manual text scaling). Target users are military staff, not IT people: every flow must be
simple, few options, Vietnamese UI copy, no jargon.

Do not change anything in this file without asking the user. If something here is impossible or wrong,
stop and report it (in Vietnamese) instead of silently deviating.

## 1. Platform and constraints
- Static front-end only. **No backend, no login, no server storage.** All data (names, Excel files, fonts) is processed in the browser and stays on the device. Never add analytics or third-party trackers.
- Desktop/laptop first (Chrome / Edge, Windows most likely). Phone / PWA install is a later phase.
- Hosting: Cloudflare Pages (free), default `*.pages.dev` domain first, custom domain later. Asset URLs must stay root-relative (`base: '/'`), no hard-coded absolute URLs, so a custom domain needs zero code change.
- All fonts are self-hosted (no Google Fonts CDN): the unit network may block or lack internet.
- Mode of deployment must also work as plain static files on an internal server.

## 2. Plate content
- 3 lines (Cấp bậc / Họ và tên / Chức vụ) or 1 line. Auto uppercase (Vietnamese-aware, `toLocaleUpperCase('vi')`) with a toggle.
- Quick 1-line templates for conferences (see Phase 2): some built-in boards (BAN TỔ CHỨC, BAN CHÍNH TRỊ, BAN THAM MƯU, ...) plus ĐẠI BIỂU, KHÁCH MỜI, CHỦ TỌA, THƯ KÝ. There are many different "ban", so the list is editable and the user can always type freely.
- **Suggestions** *(added after user feedback, 2026-11; this used to be listed under "not wanted")*: the rank and post boxes offer a `<datalist>`: built-in ranks (Đại tướng … Binh nhì, Chuẩn úy), common posts, and the posts the user typed before (kept locally, newest first, max 40). Suggestions never restrict typing.

## 3. Plate types
1. **Mica để bàn** (standard, most common). Three built-in palettes (frame colour = text colour) plus a fourth choice **"Tuỳ chỉnh"** with free text / frame / background colours, so other services (e.g. Công an) and civil offices can use their own colours. *(Changed after the first user feedback, 2026-11: Mica used to be locked to the three palettes.)* Print modes (§7) stay available with custom colours.
   - Chuẩn: red background `#E10F1A`, yellow text/frame `#FFE500`
   - Hội nghị xanh dương: `#14357A` background, white text/frame
   - Hội nghị xanh lá: `#1F5A32` background, yellow text/frame
   - Hex values are screen estimates; calibrated per unit in Phase 5 (print test page).
2. **Đồng đế gỗ** (bronze on wood, for commanders). Free colours: text colour, frame colour (checkbox "Khung cùng màu chữ"), background colour. Output goes to a workshop (vector / outline text / CMYK).

## 4. Sizes
- Unit standard sizes + custom (cm, decimal comma). Known: **Lớn 24 × 12,5 cm** (confirmed). **Nhỏ 15 × 9 cm is only an estimate** (marked with `*`); the user edits and saves their own with "Lưu kích thước này" (stored locally).
- Open question for the user: real small size and the full list of unit standard sizes.

## 5. Fonts
- Default: **"Sans-serif · đậm, hẹp"** (rendered with Anton).
- Others: Arial, Helvetica, Calibri, Myriad, Franklin Gothic, Futura, Optima, Times New Roman, Garamond, Bodoni, Clarendon, Trajan, Monotype Corsiva.
- Commercial fonts cannot be bundled, so each uses a free, Vietnamese-capable equivalent. **Verified** with `npm run check:fonts` (all 148 precomposed Vietnamese letters present):

| UI name | Bundled equivalent |
|---|---|
| Sans-serif đậm, hẹp (default) | Anton |
| Arial | Arimo |
| Helvetica | Inter |
| Calibri | Carlito |
| Myriad | Source Sans 3 |
| Franklin Gothic | Libre Franklin |
| Futura | League Spartan |
| Optima | Philosopher |
| Times New Roman | Tinos |
| Garamond | EB Garamond |
| Bodoni | Playfair Display |
| Clarendon | Roboto Slab |
| Trajan | Cormorant SC |
| Monotype Corsiva | Dancing Script |

  (Jost, Marcellus, Bodoni Moda and Cinzel were rejected: they lack Vietnamese diacritics.)
- Also: upload own font (.ttf / .otf) and "use font installed on this computer" (Local Font Access API, Chrome/Edge, permission-based, graceful fallback elsewhere).
- Warn before printing if the chosen font lacks any glyph used in the text.

## 6. Auto-fit
- Toggle "Tự co chữ vừa khung" (default on). Text may use at most 80% of plate width.
- Base sizes as a fraction of plate height: name 0.30, rank 0.13, role 0.115, single line 0.34.
- If the role would shrink below 60% of base, it wraps to 2 lines (balanced split, 0.8 of base size).
- Chips show what happened ("Chức vụ co còn 83%", "Chức vụ xuống 2 dòng"). With auto-fit off, overflow is an error chip.
- Measurement must use the real font. Preview, PDF, SVG and PNG must all come from the same mm-based layout object (`src/lib/layout.ts`).

## 7. Print modes (Mica)
- **1 mặt** (default): one plate per cell.
- **2 mặt** (duplex): one sheet printed on both sides; 2 pages per copy (front, back), the plate centred on both so the sides coincide whichever edge the printer flips on, then only the margin is cut. Choosing it switches on crop marks and 3 mm bleed (printers shift the back by 1–2 mm). The screen names the flip edge (landscape paper: short edge, portrait: long edge); an option turns the back page by 180° for printers that flip the other way (remembered per machine). The PDF asks the viewer for duplex printing (/ViewerPreferences /Duplex). *(Added after user feedback, 2026-11: cutting and gluing two separate sheets rarely lines up.)*
- **Gập đôi** (tent card): one sheet of W × 2H, top plate rotated 180°, fold line in the middle. Paper auto-chosen (A5/A4/A3, portrait/landscape); 24 × 12,5 needs A3.
- **2 trang (dán)**: two identical pages, glued back to back (for printers without A3 or without duplex).
- **2 mặt, back with its own text** *(added after user feedback, 2026-11)*: option "Mặt sau có chữ khác mặt trước"; the back boxes override the front text field by field, an empty box takes the front text. For a list, the back boxes are shared by everybody and empty boxes take each person's own text. The toolbar switches the preview between the two sides.
- **Several plates per sheet** *(added after user feedback, 2026-11)*: export option for PDF and "In ngay", **1 mặt only** (not duplex/fold/double, not ZIP/SVG/PNG). A4 or A3, whichever way up fits more; plates fill the grid in list order (copies expanded), the last sheet may be partly filled. Switching it on switches crop marks on. Gap between plates: 8 mm with bleed, 6 mm with crop marks only, else 4 mm; page margin 8 mm with crop marks, else 5 mm; crop marks are short (1.5 mm offset, 4 mm long) so they fit in the gap.
- Bronze plates are always single.

## 8. Excel import
- One plate per row, columns Cấp bậc / Họ và tên / Chức vụ, auto column detection by header, manual mapping, "first row is header" toggle, downloadable .xlsx template. Blank rows skipped.
- Row status: ready / long name (auto-fit) / missing info (not selected by default). Preview per row, select rows to export.
- Per-person **number of copies** (default 1).
- Row order is the file order by default. **Drag-and-drop reordering** *(added after user feedback, 2026-11; this used to be a "no")*: a grip at the start of each row (keyboard: Alt + ArrowUp/ArrowDown on it); "Trả về thứ tự trong file" restores the file order; the export follows the order on screen. The order is not persisted and is reset when the file or the column mapping changes. No inline row editing needed (user decision).

## 9. Export
- Purpose presets: **"In giấy hoặc decal"** (PDF, RGB, fonts embedded) and **"Gửi xưởng hoặc nhà in"** (PDF vector, text outlined, CMYK).
- Formats: PDF merged (recommended), ZIP of per-person PDFs, SVG (ZIP), PNG 300/600 DPI (ZIP).
- Options: RGB/CMYK, outline text, fold line, crop marks, 3 mm bleed, file name.
- Printing: "In ngay" opens the browser print dialog with the paper size preset and 0 margin. Tip for fixed-printer PCs: Chrome `--kiosk-printing` shortcut. Desktop wrapper (Electron/Tauri) only if really needed later.
- Browsers cannot list printers; do not pretend to.

## 10. Persistence (local only, no config import/export)
- Remember the last used settings (type, size, font, palette or custom colours, mode) and reopen with them.
- Saved custom sizes, editable list of quick templates.
- Calibrated palette colours (Phase 5) are stored on the machine of the person who calibrated.
- Also remembered: the text of the back page, the posts the user typed (suggestions).
- Explicitly NOT wanted: exporting/importing config files, login, server storage. Keep the military users' workflow simple. (Drag-reorder rows and rank/title suggestions were on this list until the first user feedback; they are now features, see §2 and §8.)

## 10b. Offline pack *(added after user feedback, 2026-11)*
- For computers that never have Internet: `npm run pack:offline` makes `release/bien-chuc-danh-offline-<date>.zip` with the built app, a tiny PowerShell web server (`CHAY-APP.bat` + `server.ps1`, nothing to install, localhost only, port 8731), Vietnamese instructions and the user guide. A browser cannot run the app from `file://`, and the service worker needs `http://localhost` or https.

## 11. Colour test page (Phase 5)
- A printable test page (red, yellow, frame) so a manager can print once and adjust the two locked colours to match the unit's printer. Normal users cannot change locked colours.

## 12. UI language and tone
- All user-facing text in Vietnamese, plain words, no technical terms. Keep the existing wording style.
