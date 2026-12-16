# Deployment & Smart TV Packaging Guide

This guide explains how to build, host, and package **Match the Figures 3D** for web portals and Smart TV app stores.

---

## 1. Production Build & Automated Verification

Run the complete verification pipeline before every release:

```bash
npm run verify
```

This runs:
1. Strict TypeScript check (`npm run typecheck`)
2. ESLint check (`npm run lint`)
3. Unit & restart-stability tests (`npm run test`)
4. Offline Vite build with both modern and **Chromium 53+ legacy ES5 chunks** (`npm run build`)
5. Legacy Smart TV bundle QA (`npm run check-legacy`) — checks zero external URLs, relative `./assets/` paths, Chromium 53+ safe CSS, ES5 legacy output, and cold-start size budget

The self-contained production output lives in `dist/`.

---

## 2. Web / Vewd / Opera TV / GitHub Pages Hosting

Because `vite.config.ts` sets `base: './'` and bundles zero external CDN calls:

- **GitHub Pages:** Publish the contents of `dist/` directly to your `gh-pages` branch or GitHub Pages artifact workflow.
- **Vewd / Opera TV / TiVo / Titan OS:** Point the TV portal app URL to your hosted `dist/index.html` (HTTPS), or upload a zip of `dist/` if packaging offline. Remote Back key `461`, arrows `37–40`, Enter `13`, and `window.close()` are handled natively.

---

## 3. Packaging for Samsung Tizen TV (`.wgt`)

1. Run `npm run build`.
2. Copy `packaging/tizen/config.xml` into your Tizen package staging folder alongside the contents of `dist/`.
3. Copy `store-assets/app-icon-512.png` as `icon-512.png` (512×512 PNG) and place it next to `config.xml`.
4. Update the `id` and `package` identifiers in `config.xml` to match your Samsung Seller Office App ID.
5. Package & sign with Tizen Studio CLI:
   ```bash
   tizen package -t wgt -s <your-certificate-profile> -- <staging-folder>
   ```
6. Back button (`10009` Return) opens the in-game Menu and invokes `tizen.application.getCurrentApplication().exit()` when Exit is confirmed.

---

## 4. Packaging for LG webOS TV (`.ipk`)

1. Run `npm run build`.
2. Copy `packaging/webos/appinfo.json` into your webOS package staging folder alongside the contents of `dist/`.
3. Prepare the required PNGs from `store-assets/`:
   - Resize `store-assets/app-icon-512.png` → `icon-80.png` (80×80) and `icon-130.png` (130×130)
   - Copy `store-assets/tv-banner-1280x720.png` → `banner-1280x720.png` (1280×720)
4. Package with LG webOS CLI (`ares-package`):
   ```bash
   ares-package <staging-folder>
   ```
5. `disableBackHistoryAPI: true` ensures Back (`461`) routes cleanly to the in-game Menu, and confirmed Exit invokes `webOSSystem.close()`.

---

## 5. Original Store Assets (`store-assets/`)

All artwork is **100% original** artwork authored for this project:

- `store-assets/app-icon-512.png` — Square 512×512 launcher icon
- `store-assets/tv-banner-1280x720.png` — 16:9 HD TV store banner / splash art
- `store-assets/tv-tile-512x288.png` — 16:9 Smart TV app-row tile
- `public/favicon.svg` — Browser tab icon
