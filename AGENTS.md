# AGENTS.md — conventions for AI agents working on this repo

Project: static web app to design and print military name/title plates ("bảng chức danh").
Read in this order: `docs/SPEC.md` (locked requirements) → `docs/PLAN.md` (phases and checkpoints) → this file.

## Language
- **Code, comments, commit messages, docs in `docs/`: English.**
- **User-facing UI text: Vietnamese**, plain words, same tone as the existing screens.
- **Your final report to the user after each phase: Vietnamese** (what was done, how to verify, known gaps, next phase). The user is a developer but the app's end users are not.

## Working rules
- Work one phase at a time, exactly as scoped in `docs/PLAN.md`. Finish all checkpoints, then stop and report. Do not start the next phase.
- Do not change `docs/SPEC.md` or the visual design without asking. If a requirement is impossible, say so and propose options.
- Do not claim something works unless you ran it. Before reporting a phase done run `npm run typecheck && npm test && npm run build` and exercise the feature in a real browser (headless Chrome/Playwright is fine). Say plainly what you could not verify (for example physical printing).
- Keep it simple: no backend, no accounts, no analytics, no CDN assets, no new dependency without a reason. Lazy-load heavy libraries (PDF, Excel).
- Prefer small, reviewable commits (when asked to commit). Never commit secrets or `node_modules`/`dist`.

## Stack
Vite 7, React 19, TypeScript (strict), Tailwind CSS v4 (theme tokens in `src/index.css`), Zustand, Vitest. Node 22 (`.nvmrc`).

Commands: `npm run dev` · `npm run build` · `npm run typecheck` · `npm test` · `npm run check:fonts` (verifies Vietnamese glyph coverage of every bundled font and regenerates `src/lib/fontCoverage.generated.json`).

## Architecture rules
- **One layout model in millimetres** (`src/lib/layout.ts`, `computeLayout`). The SVG preview, PDF, SVG and PNG exporters must all render this same `PlateLayout`. Never re-implement sizing in a renderer.
- Text width comes from a `TextMeasurer`. The browser preview uses `canvasMeasurer` (`src/lib/measure.ts`); unit tests use `estimateMeasurer`. Exporters must use measurements that match what they draw (see Phase 3 spike).
- Plate geometry constants (base font ratios, 80% fill, 60% wrap threshold, inset 4.5% of height, frame 1.4% of height) live in `layout.ts` and in `docs/SPEC.md` §6; change them in both or not at all.
- Fonts: `src/lib/fonts.ts` (list, substitutes, `k` estimates) and `src/fonts.css` (self-hosted `@fontsource` imports: latin + latin-ext + vietnamese). Any new bundled font must pass `npm run check:fonts` with 0 missing Vietnamese letters.
- State: Zustand store in `src/store.ts`; screens in `src/screens`, shared UI in `src/components`.
- Buttons for features not yet built use `StubButton` / `notify` ("Tính năng này sẽ làm ở Phase N"). Replace them when the phase delivers the feature; never leave a dead button.
- Print: elements that must not appear in print carry the `no-print` class (see `src/index.css`).
- Asset URLs stay root-relative (`base: '/'`) so a custom domain needs no change.

## Reference
- `docs/design-reference/*.dc.html` — original design source (static mock, not part of the build; its wording and numbers are the spec for the UI).
- `docs/screenshots/` — how the app should look after Phase 1.
