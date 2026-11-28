# Build plan

Work phase by phase. A phase is finished only when **every checkpoint passes**; then stop, report to the
user (in Vietnamese, see AGENTS.md) and wait for the user to verify before starting the next phase.
Read `docs/SPEC.md` first (locked requirements) and `AGENTS.md` (conventions).

| # | Phase | Result the user can see |
|---|---|---|
| 1 | Scaffold + UI shell | **DONE.** App runs, 3 screens per design, live mm-based preview, 14 self-hosted fonts |
| 2 | Editor complete + first deploy | **DONE (owner decision: the first deploy moves to Phase 6).** Real editor features, settings remembered |
| 3 | PDF and printing | **CODE DONE, physical print test waits for the owner (`docs/PRINT-TEST.md`).** Real PDF (1 mặt / gập đôi / 2 trang), "In ngay" |
| 4 | Excel import | **DONE.** Real .xlsx / .csv import, copies per person, merged PDF of the whole list |
| 5 | Other formats + colour accuracy | **CODE DONE, opening in Adobe / Inkscape / Corel and the real colour test wait for the owner (`docs/PRINT-TEST.md`, tests 6-10).** ZIP / SVG / PNG, CMYK + outline for workshops, colour test page and per-unit calibration |
| 6 | Hardening + release | **CODE DONE, waiting for the owner to deploy (`docs/DEPLOY.md`) and for the "never seen the app" test.** Offline/PWA, e2e tests, user guide, error screen, deploy and custom-domain instructions |

**Deployment (owner decision):** the GitHub + Cloudflare Pages connection is postponed to Phase 6, after the whole app is built. Until then the app is only run locally (`npm run dev`, or `npm run build` + a static server). `public/_headers` and `docs/DEPLOY.md` are ready, so the first deploy in Phase 6 is a configuration step, not a code change. Risks accepted by postponing: nobody outside the dev machine sees interim versions; problems that only show on the real host (the unit network blocking `*.pages.dev`, the CSP on the real response headers, `https` needed for "Dùng font cài trên máy") are found late. Phase 6 therefore starts with the deploy, before PWA and hardening.

## Phase 1 — Scaffold + UI shell (DONE)
Delivered: Vite + React 19 + TypeScript + Tailwind v4 + Zustand; 3 screens (Từng bảng, Nhập từ Excel, Xuất file);
mm-based layout engine (`src/lib/layout.ts`) with unit tests; canvas text measurement
(`src/lib/measure.ts`); self-hosted fonts with a verified Vietnamese coverage script
(`npm run check:fonts`). Import and Export screens use sample data. Buttons for later phases show a toast
"Tính năng này sẽ làm ở Phase N".
Review fixes made at the start of Phase 2: stub messages now name the right phase (PDF 3, merged list 4, ZIP/SVG/PNG/CMYK 5); the "first row is a header" checkbox is no longer a dead control; import rows are keyboard accessible; the element reset moved into `@layer base` (it used to override every Tailwind font size/weight on buttons and inputs, so the UI did not match the design); text is normalised to NFC.

## Phase 2 — Editor complete + first deploy (code done; step 5 is the owner's)
Goal: the Editor screen is fully real; the app is live for managers to try.
1. **Persistence.** Persist last-used style and content to `localStorage` (Zustand `persist`, versioned key, safe fallback on corrupt data). "Lưu kích thước này" saves a named custom size (name defaults to `W × H cm`), listed next to the presets, deletable.
2. **Quick templates.** For 1-line mode add a "Mẫu nhanh" chip row: BAN TỔ CHỨC, BAN CHÍNH TRỊ, BAN THAM MƯU, BAN HẬU CẦN, BAN KỸ THUẬT, ĐẠI BIỂU, KHÁCH MỜI, CHỦ TỌA, THƯ KÝ. One click fills the text. User can add/remove their own chips (stored locally). Free typing always works.
3. **Fonts.** (a) Upload .ttf/.otf: register with the FontFace API, read glyph coverage and the embedding permission (OS/2 `fsType`) with `fontkit` (lazy-loaded; chosen over opentype.js because it also reads WOFF2/TTC and will serve Phase 3/5 for advances and outlines), show a clear warning if embedding is restricted. Added beyond the first draft: added fonts are kept in IndexedDB so they survive a reload (`src/lib/customFonts.ts`), and can be deleted. (b) "Dùng font cài trên máy": Local Font Access API (`queryLocalFonts`) with a font picker; hide or explain gracefully when unsupported. (c) **Glyph warning**: before showing "ready", check every character of the current text(s) against the chosen font (bundled fonts: use `fontCoverage.generated.json`; uploaded/local fonts: check real cmap); show a red chip naming the missing characters. Missing glyphs must never silently render in a fallback font.
4. **Editor polish.** Keyboard accessible controls, input validation for custom size (min/max, comma or dot), sensible empty-text handling (placeholder plate), respect `prefers-reduced-motion`, no layout jumps when fonts load.
5. **First deploy: MOVED TO PHASE 6 by the owner.** (see `docs/DEPLOY.md`; needs the owner's GitHub and Cloudflare accounts, an agent cannot do it): connect the repo to Cloudflare Pages (build `npm run build`, output `dist`, Node 22). Add `public/_headers` (security headers + long cache for hashed assets, no cache for `index.html`). Verify the `*.pages.dev` URL on another machine and on a network that blocks nothing; write the URL in the final report.

Checkpoints:
- [x] `npm run typecheck`, `npm test`, `npm run build` pass; new logic has unit tests (persistence migration, size saving, glyph check, quick templates).
- [x] Reload the page: last style/content/saved sizes are restored; clearing localStorage never crashes the app. (headless Chrome, incl. 5 kinds of corrupt data)
- [ ] Type `NGUYỄN THỊ HOÀNG DIỆP`, `ƯỚC`, `ĐẶNG` in every bundled font: no missing-glyph warning; upload a font without Vietnamese: warning names the missing letters. (14 fonts, headless Chrome)
- [x] Quick template chips work in 1-line mode, custom chips persist after reload.
- [ ] **Moved to Phase 6:** live `pages.dev` URL loads, fonts come from the same origin (no request to Google), offline use is not required yet (Phase 6).

## Phase 3 — PDF and printing (code done; the physical print test is the owner's)
Goal: a PDF whose physical size is exact and whose look matches the preview.

**Spike result (decided and built):**
- Fonts are embedded from the self-hosted **woff** files. `@pdf-lib/fontkit` reads woff2 but cannot subset it (throws "Index out of range" at save), woff subsets fine. Bundled fonts come as 3 subset files, so each character uses the file that owns it, with the same ownership the page uses (`unicode-range`, see below). Uploaded / local fonts are a single file.
- Measurement: the layout is still measured once, with the canvas, in the browser. The PDF does not re-fit anything: it draws the same `PlateLayout` and only centres each line with glyph advances read from the font file (fontkit, kerning on, ligatures off, which the SVG also sets). Measured over 14 fonts x 3 palettes, the text extent in the PDF equals the preview within 1 px (0.32 mm at 3.2 px/mm).
- Text is placed on an explicit baseline stored in the layout (capitals centred on the line centre, `FontDef.capHeight`), because `dominant-baseline: central` differs per platform.
- **Phase-1 bug found by this work:** the per-subset @fontsource css files have no `unicode-range`; the browser then tried the last face (vietnamese) first and drew Á/À of Dancing Script as a plain A with a loose accent. `src/fonts.css` is now generated by `npm run check:fonts` with the real range of every file.
- Both `pdf-lib` and fontkit load only when a PDF is made (lazy chunk 554 KB gzip); first-load JS grew by app code only (94.5 to 98.6 KB gzip).
1. **Spike first (report before building everything):** with `pdf-lib` + a fontkit build, produce one A4 PDF of one plate using a bundled font with the string `NGUYỄN THỊ HOÀNG DIỆP`. Decide how to embed fonts (the fontsource packages ship woff/woff2; fontkit is already a dependency since Phase 2, lazy-loaded and able to read woff2: consider using it for advances and outlines instead of a second parser; check whether the fontkit used by `pdf-lib` reads them, otherwise ship TTF copies under an OFL-compatible licence) and how the preview's measurement (`measure.ts`) is made identical to the PDF's text widths (prefer measuring glyph advances from the font file for both). Report the decision in Vietnamese.
2. **Renderer.** Draw from `PlateLayout` (mm) to PDF: plate, frame, text, optional fold line, crop marks, 3 mm bleed. Modes: 1 mặt, Gập đôi (W × 2H, top rotated 180°, auto paper A5/A4/A3 portrait/landscape), 2 trang (dán). RGB only in this phase. Lazy-load the PDF code (it must not be in the first-load bundle).
3. **"In ngay"** (Editor and Export): open a print view with `@page { size: <paper>; margin: 0 }`, scale 100%, background graphics on; show the print tips. Print only the plate sheet (use the existing `.no-print` helper).
4. **Copies:** "Số bản" field (default 1) for the single-plate flow; PDF repeats the plate N times (N pages, or N cells if you implement tiling, but do not over-build).
5. Export screen: wire the PDF button for the Editor plate (Import list comes in Phase 4).

Checkpoints:
- [x] Unit test: PDF page size and plate rectangle in points match mm × 72 / 25.4 within 0.01 mm. (`src/lib/pdf/render.test.ts`, also fold, bleed, copies, text extraction in 14 fonts)
- [x] Rendering test (done with headless Chrome + pdf.js, not committed as a test): rasterise the PDF (e.g. with `pdfjs-dist` in a headless test) and compare against the SVG preview for the three palettes and 14 fonts; differences only from anti-aliasing.
- [ ] **Owner step, not yet done** (checklist in `docs/PRINT-TEST.md`). Physical test (user does it, you provide the checklist): print the 24 × 12,5 plate at 100%; a ruler reads 240 ± 0.5 mm × 125 ± 0.5 mm. Fold mode on A3 aligns top and bottom halves.
- [~] Vietnamese text with all tone marks is correct in the PDF in Chrome, Edge, Adobe Reader and a phone viewer. (Verified: Chrome's PDF viewer, which Edge shares, and pdf.js. Not verified: Adobe Reader, phone viewer: owner step in `docs/PRINT-TEST.md`.)
- [x] First-load JS size did not grow by the PDF libraries.

## Phase 4 — Excel import (DONE)
Decisions: `exceljs` (read + write the template; fills merged cells; last release 2023 but stable) is imported on demand: 271 KB gzip lazy chunk, nothing in the first load (first-load JS 98.6 to 104 KB gzip, app code only). CSV is parsed by our own code (UTF-8 or Windows-1258, comma / semicolon / tab). The file type is decided from the first bytes, not the extension. Imported names live in memory only: they are not saved and are gone after a reload (privacy; SPEC §10 lists only settings, sizes and templates). An optional "Số bản" column is recognised. Code: `src/lib/excel/{parse,read,state}.ts`, tests in `excel.test.ts`.

1. Parse `.xlsx` (and `.csv`) in the browser (`exceljs` or `read-excel-file`; **do not use the stale `xlsx` npm package**), lazy-loaded. Handle merged cells, trailing spaces, numbers stored as text, very large sheets (cap and warn above e.g. 500 rows).
2. Auto-detect columns by header (Cấp bậc / Họ và tên / Chức vụ, accent- and case-insensitive, common variants like "Họ tên", "Chức danh"), manual mapping selects, "first row is header" toggle, blank rows skipped, `.xlsx` template download.
3. Replace the sample list in the store with imported people; row status uses the real layout (missing info / long name); preview per row; selection; **copies per person** column.
4. Export the selected list as one merged PDF (1 page per plate × copies; fold mode as in Phase 3). Show progress for big lists and never freeze the UI.

Checkpoints:
- [x] Tests with fixture workbooks (generated with exceljs inside the tests; also CSV, several sheets, bad files, the template read back): normal, shifted columns, different header names, empty rows, merged cells, 300 rows.
- [x] A 100-row list exports a merged PDF in a few seconds (measured: 100 people, 200 pages, 0.3 s; worst case 500 people x 5 copies = 2500 pages, 4 s, longest frame gap 168 ms, 5.7 MB), page count = sum of copies, order = file order.
- [x] Bad files (not Excel, empty, password-protected, damaged, no data) show a clear Vietnamese message.
- [x] Rows with missing info are unselected by default and clearly marked.

## Phase 5 — Other formats and colour accuracy (code done; owner checks in other software)
Decisions: `fflate` (small, lazy) writes the ZIPs. Outlines come from the same fontkit glyphs and positions as the real text (`src/lib/pdf/text.ts`: `placeText`, `lineOutline`), so PDF text, PDF outlines, SVG outlines and PNG share one placement. PNG is the outlined SVG rasterised on a canvas (an image cannot use page fonts), with the dpi written into the file (pHYs chunk) so Word/Canva size it correctly; canvas guard 16384 px per side / 200 M px. PDF colour is DeviceRGB or DeviceCMYK (plain RGB-to-CMYK formula, documented in `docs/COLOR.md`); SVG and PNG are always RGB. A single SVG/PNG comes as a bare file, several as a ZIP; copies do not apply to SVG/PNG, they do to the PDFs in a ZIP. Calibrated colours live in `paletteOverrides` (persisted, STORAGE_VERSION 2) and are read through `getPalette`, so every consumer sees them. The calibration dialog is not password protected (no accounts): it is only reachable from a hint on the Export screen. The workshop's accepted format was not answered, so all formats are offered.

1. **ZIP of per-person PDFs** (file names like `01-Nguyen-Van-An.pdf`, ASCII-safe, no collisions), **SVG** per person in a ZIP (text as real text or outlined per option), **PNG** per person at 300/600 DPI in a ZIP (guard canvas size limits).
2. **Workshop preset** ("Gửi xưởng hoặc nhà in"): PDF vector with text converted to outlines (path data from the font file), **CMYK** colour output, bleed/crop options. Document how RGB is mapped to CMYK.
3. **Colour test page + calibration:** printable page with the locked red, yellow and frame lines; an admin screen (not linked from the normal flow, e.g. a "Chỉnh màu chuẩn" link in the test page area) where one person adjusts the two locked colours per palette and saves them on this machine, with a "Khôi phục màu mặc định" button. Normal users cannot edit palette colours.
4. Export screen fully wired (purpose presets set defaults as already designed).

Checkpoints:
- [~] Each format opens correctly in the target software: (verified: Chrome PDF viewer, pdf.js, our own re-import of files, PNG size and dpi in the file; **not verified**: Adobe Reader, Inkscape, Corel, Word: owner step, `docs/PRINT-TEST.md`) PDF (Adobe Reader), SVG (Inkscape and Corel if available), PNG pixel size = mm × DPI / 25.4.
- [x] Outlined-text PDF contains no font resources (tested: no Font objects, no text operators); text is visually identical to the embedded-font PDF (measured 12 font/palette combinations and a folded A3 sheet: text bbox identical, 0.02% of pixels differ on the folded sheet); text is visually identical to the embedded-font PDF.
- [x] CMYK PDF reports DeviceCMYK colours (only `k`/`K` operators, no rg/RG); values documented in `docs/COLOR.md`.
- [x] Calibrated colours persist after reload and apply to preview and all exports (PDF, CMYK PDF, SVG, test page); reset works (one palette and all).

## Phase 6 — Hardening and release (code done; the deploy itself is the owner's)
Done: PWA with a prompt-style update (`vite-plugin-pwa`, `src/pwa.ts`, `UpdateBanner`; the worker is registered after load and idle so its 6 MB precache does not compete with the page; `clientsClaim` so the first visit is already offline-capable; sw.js is not minified because terser needs a global `crypto` that Node 18 workers lack); error boundary with a Vietnamese screen; Import/Export screens lazy-loaded and a static header shell in `index.html` for a fast first paint; Import table paged after 200 rows; accessibility fixes found by axe (one h1 per screen, `<main>` on Import, rows no longer nested interactive controls, contrast of the colour sample); Playwright suite in `e2e/` (58 tests: editor, export, import, offline, accessibility with axe on every screen, error screen) run against `dist/` served with the real headers and gzip (`scripts/serve-dist.mjs`); `docs/HUONG-DAN.md` (user guide with screenshots) and a complete `docs/DEPLOY.md` for `bienchucdanh.pages.dev`.

1. Offline/PWA (`vite-plugin-pwa`): cache app shell and fonts; update prompt; installable; works with no network after first load. Keep it from breaking updates (versioned cache, `skipWaiting` strategy decided and documented).
2. Tests: Playwright end-to-end for the core flows (create plate → PDF; import Excel → merged PDF; font upload; persistence), run in CI-friendly headless mode. Add a minimal GitHub Actions workflow only if the user asks.
3. Performance: lazy-load heavy code, check first-load size, long-list rendering (virtualise or paginate the import table above ~200 rows).
4. Accessibility pass (keyboard, focus order, contrast, labels) and error boundaries with a friendly Vietnamese message.
5. One-page Vietnamese user guide (`docs/HUONG-DAN.md`): how to make a plate, import Excel, print at 100%, what to do when the colour looks off. Short, screenshot-based, for non-IT staff.
6. **First deploy (moved here from Phase 2; the owner does it with `docs/DEPLOY.md` step by step):** owner connects GitHub + Cloudflare Pages following `docs/DEPLOY.md`; then check the live URL (no request outside the origin, no CSP errors, headers, fonts, PDF download, "Dùng font cài trên máy" over https, reachable from the unit network). Then final deploy and custom-domain instructions in `docs/DEPLOY.md` (add domain in Cloudflare Pages; DNS notes; redirect `*.pages.dev` to the custom domain).

Checkpoints:
- [x] Airplane-mode test: after one online visit the app opens, edits and exports offline (`e2e/pwa.spec.ts`: network off, reload, edit, PDF, PNG, Excel import, merged PDF).
- [x] E2E suite green; no console errors in normal flows (every test fails on a console error, a CSP violation, or a request that leaves the app origin).
- [~] Lighthouse (desktop): accessibility 100, best practices 100, SEO 100; performance 89 to 96 over 5 local runs (median 95; real first paint 0.18 s, LCP 0.3 s; the lab score swings because Lighthouse simulates the throttling). Re-measure on the live URL after the first deploy.
- [ ] **Owner step:** a person who has never seen the app can make and print a plate using only `HUONG-DAN.md`.

## Open questions to ask the user when relevant (do not guess)
- Real size of the small plate and the unit's full list of standard sizes (Phase 2, when saving sizes).
- File formats the bronze workshop accepts (before Phase 5).
- Which printers the unit uses (A3 availability) and whether `--kiosk-printing` is acceptable (Phase 3).
- Whether the `*.pages.dev` URL is reachable from the unit network (Phase 2 deploy).
