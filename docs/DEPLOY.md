# Deploying to Cloudflare Pages

The app is a static site (`dist/` after `npm run build`). Free plan is enough: unlimited bandwidth, 500 builds per month.

## Option A — Git integration (recommended, auto-deploys on every push)
1. Push this repo to GitHub (private is fine).
2. Cloudflare dashboard → Workers & Pages → Create → Pages → Connect to Git → pick the repo.
3. Build settings: framework preset **None**, build command `npm run build`, output directory `dist`, environment variable `NODE_VERSION=22`.
4. Save and deploy. The site is live at `https://<project-name>.pages.dev`. Every push to `main` redeploys; other branches get preview URLs.

## Option B — Direct upload (no Git)
`npm run build`, then in Cloudflare → Pages → Create → Upload assets, drop the `dist` folder. Repeat for each update.

## Custom domain later
Pages project → Custom domains → Set up a domain. Subdomains can be pointed with a CNAME from any DNS provider; an apex (root) domain needs the DNS zone on Cloudflare. The app needs no code change because all asset URLs are root-relative.

## Checks after each deploy
- Open the URL in a clean browser profile; DevTools → Network: no request leaves the site's own origin (fonts are self-hosted).
- The unit network may block `*.pages.dev`: test from the real network before showing managers. If blocked, the same `dist/` folder can be served by any internal static server.
