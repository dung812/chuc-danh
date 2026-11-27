# Deploying to Cloudflare Pages

The app is a static site (`dist/` after `npm run build`). Free plan is enough: unlimited bandwidth, 500 builds per month.
Nothing here can be done by an AI agent: it needs the owner's GitHub and Cloudflare accounts.

## Option A — Git integration (recommended, auto-deploys on every push)
1. Create a GitHub repository (private is fine) and push this repo: `git remote add origin <url>`, `git push -u origin main`.
   (The local branch is currently `master`; Cloudflare's production branch setting must match whichever branch you push, or rename with `git branch -M main`.)
2. Cloudflare dashboard → Workers & Pages → Create → Pages → Connect to Git → pick the repo.
3. Build settings: framework preset **None**, build command `npm run build`, output directory `dist`, environment variable `NODE_VERSION=22`.
4. Save and deploy. The site is live at `https://<project-name>.pages.dev`. Every push to the production branch redeploys; other branches get preview URLs.

## Option B — Direct upload (no Git)
`npm run build`, then in Cloudflare → Pages → Create → Upload assets, drop the `dist` folder (it contains `_headers`). Repeat for each update.

## What `public/_headers` does
Vite copies `public/_headers` into `dist/`; Cloudflare Pages applies it, so no dashboard setting is needed.
- `/` and `/index.html`: `Cache-Control: no-cache`, so a new deploy shows up on the next reload.
- `/assets/*`: one year, `immutable` (Vite adds a content hash to every file name there).
- Security headers on every response: `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, a restrictive `Permissions-Policy`, and a `Content-Security-Policy` that only allows the site's own origin plus `data:`/`blob:` (fonts the user adds, files generated in the browser).
- If a later phase needs something the policy blocks (a PDF worker, a WASM module, an inline script) the browser console shows `Content-Security-Policy` errors: extend the policy in `public/_headers`, do not remove it.

The same headers should be sent by any other static server (internal server option below).

## Custom domain later
Pages project → Custom domains → Set up a domain. Subdomains can be pointed with a CNAME from any DNS provider; an apex (root) domain needs the DNS zone on Cloudflare. The app needs no code change because all asset URLs are root-relative.

## Checks after each deploy
1. Open the URL in a clean browser profile (or a private window). DevTools → Network: every request goes to the site's own origin (fonts are self-hosted), Console: no errors, no `Content-Security-Policy` messages.
2. Response headers: click `index.html` in Network → Headers: `cache-control: no-cache`; click a file under `/assets/`: `cache-control: public, max-age=31536000, immutable`, plus the security headers.
3. Open it on another machine, and from the unit network. The unit network may block `*.pages.dev`: if it does, serve the same `dist/` folder from any internal static server (it must be `https://` or `http://localhost` for "Dùng font cài trên máy" to work: browsers only allow the Local Font Access API in a secure context; everything else works over plain `http://`).
4. Walk through the Phase 2 checks in `docs/PLAN.md` on the live URL: reload keeps settings, quick templates, saved sizes, upload a font.

## Local test of the production build (what an agent can do)
`npm run build` then serve `dist/` with any static server that applies `_headers` (or `npx vite preview`, which ignores it). Headless Chrome against such a server is how Phase 2 was checked, including the CSP.
