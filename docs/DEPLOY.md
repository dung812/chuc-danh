# Deploying to Cloudflare Pages

The app is a static site (`dist/` after `npm run build`). The free plan is enough: unlimited bandwidth, 500 builds per month.
A deploy needs the owner's own GitHub and Cloudflare accounts, so an AI agent cannot do it; this file is the exact procedure.

Target: **https://bienchucdanh.knguyn16.workers.dev/** opens the app directly (the site root is the app, there is no landing page).

## One-time setup (Git integration, recommended: every push deploys by itself)

### 0. Check the build on your machine
```bash
npm ci
npm run typecheck && npm test && npm run build
npm run e2e          # optional, 1 minute: end-to-end tests in headless Chrome against dist/ with the real headers
```

### 1. Put the code on GitHub
1. GitHub → New repository. Name `chuc-danh`, **Private**, leave "Add a README / .gitignore / licence" **unchecked** (the repo already has them).
2. In the project folder:
   ```bash
   git branch -M main                  # the local branch is called master; Cloudflare and GitHub expect main
   git remote add origin https://github.com/<your-user>/chuc-danh.git
   git push -u origin main
   ```
   `node_modules/` and `dist/` are ignored on purpose; Cloudflare builds them itself.

### 2. Create the Pages project
1. <https://dash.cloudflare.com> → **Workers & Pages** → **Create** → **Pages** → **Import an existing Git repository** (the wording changes now and then).
2. **Connect GitHub**, allow Cloudflare to read the `chuc-danh` repository only, select it, **Begin setup**.
3. Set up builds and deployments:
   | Field | Value |
   |---|---|
   | **Project name** | `bienchucdanh` (this becomes `bienchucdanh.pages.dev`; it cannot be renamed later, only a custom domain can be added) |
   | **Production branch** | `main` |
   | **Framework preset** | `None` |
   | **Build command** | `npm run build` |
   | **Build output directory** | `dist` |
   | **Environment variables** | `NODE_VERSION` = `22` (add it for Production, and for Preview if shown) |
   Leave "Root directory" empty.
4. **Save and Deploy**. The first build takes 1 to 3 minutes; the log is shown live.
5. When it says *Success*, open `https://bienchucdanh.knguyn16.workers.dev/`.

If the name `bienchucdanh` is already taken (names are shared by everybody on Cloudflare), the form says so or appends letters. Pick another, for example `bienchucdanh-dv`, and use that address everywhere (also in `docs/HUONG-DAN.md`).

### 3. Check the live site (do this once, then after big changes)
Open the URL in a **private window**.
1. The app opens straight on the "Từng bảng" screen.
2. DevTools (F12) → **Console**: no red errors, no `Content-Security-Policy` messages.
3. DevTools → **Network** → reload: every request goes to `bienchucdanh.pages.dev` (no Google, no other host). Click `index.html` → Headers: `cache-control: no-cache`; click a file under `/assets/`: `cache-control: public, max-age=31536000, immutable`; the security headers (`content-security-policy`, `x-content-type-options`, ...) are present.
4. DevTools → **Application** → *Manifest* has no errors and *Service Workers* shows the worker as *activated*. The app shows "App đã sẵn sàng: lần sau dùng được cả khi không có mạng".
5. Make a plate, press **Xuất file** → **Tải PDF**: a PDF is downloaded. Import an Excel file and export it.
6. Switch the network off (DevTools → Network → *Offline*), reload: the app still opens and exports.
7. Open it from a second computer and **from the unit's network**: some networks block `*.pages.dev`. If it is blocked, see "Internal server" below.

## Every later update
```bash
git add -A && git commit -m "describe the change" && git push
```
Cloudflare builds and publishes by itself (1 to 3 minutes). People who already have the app see the box **"Có phiên bản mới của app"** and choose when to update (an open Excel list lives in memory, so the app never reloads on its own). Pushes to other branches get their own preview address and do not touch the live site.

**Roll back:** Cloudflare → the project → **Deployments** → pick an older successful one → **Rollback to this deployment**.

## Deploy from this computer (no GitHub needed)
The live site is a **Worker** named `bienchucdanh` serving `dist/` as static assets, configured by `wrangler.jsonc` (no Worker script). It can be updated straight from this computer, for example while the GitHub connection is broken (a flagged GitHub account cannot authorize Cloudflare, and builds then fail with "The project is linked to a repository that no longer exists").

1. **Node 22** is required: Wrangler 4 needs Node ≥ 22.12 (`.nvmrc` says 22). Check with `node --version`; install the LTS from <https://nodejs.org> if it is older. Without upgrading, the one-off form `npm run build && npx -p node@22 -p wrangler@4 wrangler deploy` also works.
2. Once per computer: `npx wrangler@4 login` (opens the browser, log in to the Cloudflare account that owns the Worker, allow).
3. Every update: `npm run deploy` (= `npm run build` + `wrangler deploy`). It uploads only the files that changed and prints the address when done.
4. Check the site as in "Check the live site" above. Rollback works the same way (Deployments).

Notes:
- `name` in `wrangler.jsonc` must stay `bienchucdanh`; another name creates a second Worker at another address.
- `public/_headers` is copied into `dist/` and applied by Cloudflare (it is not served itself). Limits: 100 rules, 2,000 characters per line, 25 MiB per file, 20,000 files (we use 6 rules and about 160 files).
- When Git works again, pushes deploy by themselves as before (Cloudflare's build runs `npx wrangler deploy`, which reads the same `wrangler.jsonc`). Manual deploys and Git deploys can be mixed; the newest one is live.

## Offline pack (computers with no Internet)
`npm run pack:offline` builds the app and writes `release/bien-chuc-danh-offline-<date>.zip` (about 7 MB, `release/` is git-ignored). Copy it to the computers with a USB stick. Inside: `app/` (the built site), `CHAY-APP.bat` + `server.ps1` (a tiny local web server written in PowerShell: nothing to install, localhost only, port 8731, 8732... if busy), `HUONG-DAN-CAI-DAT.txt`, `HUONG-DAN/` (the user guide), `PHIEN-BAN.txt`.

- Why a server: browsers refuse to run the app's modules from `file://`, and the service worker (offline mode, install as app) and "use fonts installed on this computer" need `http://localhost` or https. The service worker also makes the app work after the PowerShell window is closed, until the browser's cache is cleared.
- If PowerShell scripts are blocked by policy, `CHAY-APP.bat` falls back to `python -m http.server` when Python exists; otherwise any web server pointed at `app/` works.
- Update: ship a new zip; people unzip over the old folder and run `CHAY-APP.bat`; the browser offers "Có phiên bản mới". Settings stay as long as the address (`http://localhost:8731/`) and the browser stay the same.
- Test hook: set `BCD_NO_BROWSER=1` to start the server without opening a browser (used for automated checks).
- Checked on Windows 11 / PowerShell 5.1: correct MIME types, `_headers` and path traversal refused (404/403), and after one visit the app still opens and exports a PDF with the server stopped.

## Without Git (direct upload)
`npm run build`, then Cloudflare → Workers & Pages → Create → Pages → **Upload assets**, name the project, drop the **contents** of `dist` (it contains `_headers`, `sw.js`, `manifest.webmanifest`). Repeat for each update. A project created this way cannot be switched to Git later.

## What `public/_headers` does
Vite copies it into `dist/`; Cloudflare Pages applies it with no dashboard setting.
- `/`, `/index.html`, `/sw.js`, `/manifest.webmanifest`: `Cache-Control: no-cache`, so a new deploy and a new service worker are noticed on the next visit.
- `/assets/*`: one year, `immutable` (every file there has a content hash in its name).
- Security headers everywhere: `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, a restrictive `Permissions-Policy`, and a `Content-Security-Policy` that only allows the site's own origin plus `data:` / `blob:` (fonts the user adds, files generated in the browser).
- If a future feature needs something the policy blocks (an inline script, another origin), the console shows `Content-Security-Policy` errors: extend the policy in `public/_headers`, do not remove it. The end-to-end tests fail on such errors because they run against these headers (`scripts/serve-dist.mjs`).

## How updates and offline work (service worker)
- `vite-plugin-pwa` writes `sw.js`: on the first visit it downloads and caches the whole app (about 6 MB: code, lazy chunks, 14 fonts, icons) and takes control of the page right away.
- Updates use the **prompt** strategy: a new worker installs in the background and waits; the user presses **Cập nhật** (or ignores it). `cleanupOutdatedCaches` removes old files after the switch. The cache is versioned by the file hashes, so there is nothing to bump by hand.
- Service workers only run on `https://` or `http://localhost`. On a plain `http://` internal server the app still works, only the offline mode and "install as app" are unavailable.

## Custom domain (later)
1. Cloudflare → the project → **Custom domains** → **Set up a custom domain** → enter e.g. `bangchucdanh.example.vn` (a subdomain of a domain you own).
2. If the domain's DNS is on Cloudflare, it adds the record itself. Otherwise create a **CNAME** at your DNS provider: `bangchucdanh` → `bienchucdanh.pages.dev`, then wait for the status to turn *Active* (certificate is issued automatically). A root domain (no subdomain) needs the DNS zone on Cloudflare.
3. Optional: make the old address redirect to the new one (Cloudflare → Rules → Redirect Rules: hostname equals `bienchucdanh.pages.dev` → `https://bangchucdanh.example.vn`).
4. Nothing in the code changes: all asset URLs are root-relative (`base: '/'`) and the manifest uses `/`. People who installed the app from the old address keep working there; they would have to install again from the new one.

## Internal server (if `*.pages.dev` is blocked on the unit's network)
`dist/` is plain static files. Serve it with any web server (IIS, nginx, Apache, `npx serve dist`) and send the same headers as `public/_headers` (at least the cache rules for `/`, `/index.html`, `/sw.js` and `/manifest.webmanifest`). For offline mode, "install as app" and "Dùng font cài trên máy" the server must use **https** (or be opened as `http://localhost`).

## Trying the production build on your machine
`npm run build && npm run serve:dist` serves `dist/` on <http://localhost:4180> **with** the `_headers` rules and compression (`vite preview` ignores `_headers`, so it can hide a Content-Security-Policy problem).

## Troubleshooting
| Problem | Likely cause and fix |
|---|---|
| Build fails with a message about Node | The `NODE_VERSION=22` variable is missing. Add it under Settings → Variables and secrets, then retry the deployment. |
| Build fails at `tsc` | A type error. Run `npm run typecheck` locally and fix it; the same command runs on Cloudflare. |
| Blank page, red errors mentioning `Content-Security-Policy` | The policy blocks something new: see "What `_headers` does". |
| The live site shows an old version | Normal for up to a few minutes: a returning visitor gets the box "Có phiên bản mới", press **Cập nhật**. Force it: DevTools → Application → Service Workers → Unregister, then reload. |
| `git push` is rejected | The GitHub repo was created with a README. Either `git pull --rebase origin main` first, or delete the repo and create it empty. |
| Cloudflare cannot see the repository | GitHub → Settings → Applications → Cloudflare Pages → Configure → add the repository. |
