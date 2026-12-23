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
4. Offline Vite build with both modern and **Chromium 53+ legacy ES2015 chunks** (`npm run build`) — local `./assets/` tags strip `crossorigin` for `file://` WebView compatibility
5. Legacy Smart TV bundle QA (`npm run check-legacy`) — checks offline HTML, relative paths, Chromium 53+ safe CSS, strict Acorn ES2015 AST parse, bundle URL allowlist, and full 500 kB cold-start transfer budget (including `public/` static media)

The self-contained production output lives in `dist/`.

---

## 2. Web / itch.io / Vewd / Opera TV / GitHub Pages Hosting

Because `vite.config.ts` sets `base: './'` and bundles zero external CDN calls:

- **GitHub Pages:** Publish the contents of `dist/` directly to your `gh-pages` branch or GitHub Pages artifact workflow.
- **itch.io (HTML5 Browser Embed — https://dmytroch.itch.io/match-the-figures-3d):**
  1. **Automated Release Deploy (`.github/workflows/deploy-itch.yml`):** Push a platform release tag matching `itch-vX.Y.Z` on a commit reachable from `main` (e.g. `itch-v0.1.0`), or trigger **Deploy to itch.io** manually via **Run workflow** (`workflow_dispatch`) on `main`. The workflow verifies `main` ancestry, runs `npm run verify` and `node scripts/pack-itch.mjs` (uploading `match-the-figures-3d-itch` as a 14-day artifact), and deploys the verified build to `dmytroch/match-the-figures-3d:html5` via itch.io's official `butler` CLI inside the `itch-io` GitHub Environment. Every PR also validates `npm run verify` + ZIP packaging in `.github/workflows/ci.yml`.
  2. **One-Time Secret Setup:** Generate an itch.io API key at https://itch.io/user/settings/api-keys and store it as `BUTLER_API_KEY` in GitHub **Settings → Secrets and variables → Actions** (Repository secrets, or scoped under **Settings → Environments → `itch-io`** where Environment secrets take precedence).
  3. **One-Time Cutover from Manual ZIP Upload:** After the first automated `itch-v*` push completes, open itch.io **Edit game → Uploads**, confirm **"This file will be played in the browser"** is checked on the new butler-managed `html5` upload, click **Save**, verify the live embed loads, and delete the older manually uploaded ZIP. Subsequent `itch-v*` pushes patch the live browser embed automatically.
  4. **Platform Tag Convention:** Use `itch-vX.Y.Z` for itch.io releases and `crazygames-vX.Y.Z` for CrazyGames releases. Future platforms reuse `scripts/resolve-platform-release.mjs --platform <name>` with the same `<platform>-vX.Y.Z` convention (`vewd-vX.Y.Z`, `tizen-vX.Y.Z`, `webos-vX.Y.Z`).
  5. **Manual Fallback:** Run `npm run pack:itch` locally to overwrite `release/match-the-figures-3d-itch.zip` (with `index.html` at the archive root and POSIX forward-slash paths), or download the 14-day `match-the-figures-3d-itch` artifact from GitHub Actions (`deploy-pages.yml` / `deploy-itch.yml`) and upload manually under **Edit game** with **Kind of project** set to `HTML` and **"This file will be played in the browser"** checked.
  6. **Recommended Embed Options:** Viewport `1024 × 576` (or `960 × 540`) to avoid horizontal scrollbars on 1280px screens, enable **Fullscreen button** and **Mobile friendly**, leave **Automatically start on page load** and **SharedArrayBuffer** unchecked.
  7. **Theme & Screenshots:** Use dark page colors (`#101217` background, `#e6edf3` text) in **Edit theme**; itch.io hides screenshots on desktop by default for HTML5 embeds (`Auto`), so set **Layout → Screenshots → Sidebar** if you want screenshots visible on desktop.
- **Vewd / Opera TV / TiVo / Titan OS:** Point the TV portal app URL to your hosted `dist/index.html` (HTTPS), or upload a zip of `dist/` if packaging offline. Remote Back key `461`, arrows `37–40`, Enter `13`, and `window.close()` are handled natively.

### Ready-to-Paste itch.io Store Page Copy

- **Title:** `Match the Figures 3D`
- **Short description / tagline:** `Rotate all 6 walls of a 3D cube and match hidden geometric pairs across four difficulty levels.`
- **Classification / Genre:** `Game` · `Puzzle`
- **Tags:** `3d`, `memory`, `puzzle`, `cube`, `casual`, `singleplayer`, `minimalist`, `geometric`, `brain-training`, `browser`
- **Description:**
  > **Match the Figures 3D** is a 6-walled 3D memory cube game. Every tile across all 6 faces hides a glowing geometric figure—and matching pairs can live on the same wall or on opposite sides of the cube.
  >
  > **Features**
  > - **True 6-Walled 3D Cube:** Smooth 90° rotation across front, back, left, right, top, and bottom walls.
  > - **4 Difficulty Presets:** Easy (`2×2`, 12 pairs), Medium (`3×3`, 27 pairs), Hard (`4×4`, 48 pairs), and Very Hard (`5×5`, 75 pairs).
  > - **75 Original Geometric Figures:** Inspect every wireframe icon anytime in the built-in Figures Gallery.
  > - **Personal Bests & Procedural Audio:** Tracks your best time and fewest moves per difficulty with synthesized Web Audio feedback.
  >
  > **Controls**
  > - **Mouse / Touch:** Click or tap any card to flip it. Drag/swipe across the cube—or use the 4 curved rotation arrows—to roll onto adjacent walls.
  > - **Keyboard / TV Remote:** Arrow keys move across tiles and roll the cube past any edge; `Enter` or `Space` flips a card; `Esc` opens the Menu.

---

## 3. CrazyGames (Basic Launch — Soft Launch Test)

CrazyGames uses a dedicated Vite build target (`--mode crazygames` → `dist-crazygames/`) so your Smart TV, GitHub Pages, and itch.io `dist/` builds remain 100% offline-first and untouched.

### What Changes in the CrazyGames Build
- **Lightweight Non-Ad SDK v3 (`src/platform/crazygames.ts`):** Injects `https://sdk.crazygames.com/crazygames-sdk-v3.js` into `dist-crazygames/index.html`, runs `SDK.init()`, reports `loadingStart`/`loadingStop`, `gameplayStart`/`gameplayStop`, `happytime()` (on New Best Record), and honors platform `muteAudio` (taking priority over the local `SFX` toggle) — with **zero ad calls** during Basic Launch.
- **Policy & Iframe Compliance:** Removes the Buy Me a Coffee widget & artwork (`buymeacoffee-badge.png`, `buymeacoffee-qr.jpg`), hides `Exit App` / `Confirm Exit` (`window.close()`), renders `Contacts` email as plain non-clickable text across all builds, prevents right-click context menus and outer-page wheel scrolling (while keeping Figures Gallery scrollable), swaps TV remote legend labels for desktop mouse/keyboard hints, and honors CrazyGames mobile `--safe-area-inset-*` CSS variables.

### Build, Automated QA & Local SDK Testing
1. Run the full CrazyGames build & QA pipeline:
   ```bash
   npm run verify:crazygames
   ```
   This verifies TypeScript, ESLint, all Vitest suites, builds `dist-crazygames/`, and runs `scripts/qa-crazygames-bundle.mjs` (checking root `index.html`, relative paths, official SDK v3 script, zero donation files, zero `mailto:` links, file count `≤ 1,500`, and total uncompressed size `≤ 20 MB` for mobile homepage eligibility).
2. Preview locally with CrazyGames SDK local debug mode:
   ```bash
   npm run preview:crazygames
   ```
   - Open `http://localhost:4173/?useLocalSdk=true` in Chrome & Edge and confirm console logs for `init`, `loadingStart`, `loadingStop`, `gameplayStart`, `gameplayStop`, and `happytime`.
   - Open `http://localhost:4173/?useLocalSdk=true&muteAudio=true` and confirm **zero audio plays** and the HUD shows `SFX: Muted` even when clicking the sound toggle.
   - Inspect in DevTools Device Mode at `800×450` (smallest CrazyGames desktop iframe), `1366×768`, `1920×1080`, `390×844` (portrait phone), and `844×390` (landscape phone).

### Versioned Release Workflow & Developer Portal Upload (Manual — No Public CLI)
CrazyGames does **not** provide a public upload CLI/API, and the Developer Portal rejects `.zip` archives directly. To keep the same versioned release trail as itch.io:
1. **Tag-Triggered Versioned Build (`.github/workflows/release-crazygames.yml`):** Push a platform release tag matching `crazygames-vX.Y.Z` on a commit reachable from `main` (e.g. `crazygames-v0.1.0`), or trigger **Release CrazyGames Build** manually via **Run workflow** (`workflow_dispatch`) on `main`. The workflow verifies `main` ancestry, resolves the release version via `scripts/resolve-platform-release.mjs --platform crazygames`, runs `npm run verify:crazygames`, and uploads the verified build as a 30-day versioned artifact (`match-the-figures-3d-crazygames-<version>`).
2. **Prepare Folder for Upload:** Either build locally with `npm run verify:crazygames` (using `dist-crazygames/`) or download and unzip the `match-the-figures-3d-crazygames-<version>` artifact from GitHub Actions into a local folder (confirming `index.html` sits at its root).
3. Sign in to https://developer.crazygames.com/ and click **Create New Game**.
4. Fill in the storefront metadata below and upload the **3 cover images** (`store-assets/crazygames-cover-*.png`) + **2 hover preview videos**.
5. Under **Upload**, **drag and drop the unzipped build folder directly** (confirm `index.html` sits at the root — do **not** upload a `.zip`).
6. Set **Supported Devices:** Desktop, Mobile, Tablet; **Supported Orientations:** Landscape & Portrait.
7. Test inside CrazyGames' **QA Preview Tool** (desktop non-fullscreen, fullscreen, mute toggle, and mobile), then submit for **Basic Launch**.

### Required CrazyGames Storefront Assets
- **3 Mandatory Cover Images (prepared in `store-assets/`):**
  - Landscape (16:9): `store-assets/crazygames-cover-landscape-1920x1080.png` (`1920×1080`)
  - Portrait (2:3): `store-assets/crazygames-cover-portrait-800x1200.png` (`800×1200`)
  - Square (1:1): `store-assets/crazygames-cover-square-800x800.png` (`800×800`)
  - *(CrazyGames rules: consistent artwork, game title only, no borders, no "Play Now"/promo text or store badges.)*
- **2 Hover Preview Videos (record before submission):**
  - **Landscape (16:9, 1080p)** & **Portrait (2:3, 1080p)** MP4 clips
  - **15–20 seconds max** (longer clips are auto-trimmed at 20s), **≤ 50 MB** each
  - **Muted** (strip audio track completely, e.g. `ffmpeg -i raw.mp4 -an -t 18 -c:v libx264 -pix_fmt yuv420p preview.mp4`)
  - No black bars, no visible mouse cursor, no promotional text overlays; start with the matching static cover image as the opening frame for a smooth hover transition.

### Ready-to-Paste CrazyGames Store Page Copy
- **Title:** `Match the Figures 3D`
- **Category:** `Puzzle` (subcategories: `Memory`, `3D`, `Brain`)
- **Tags:** `3d`, `memory`, `puzzle`, `cube`, `matching`, `brain`, `minimalist`, `single-player`
- **Age Rating:** `PEGI 12` (suitable for all ages; zero violence/chat/ads)
- **Description:**
  > **Match the Figures 3D** is a minimalist 6-walled 3D memory puzzle. Flip glowing geometric cards across all six faces of a rotating cube—pairs can hide on the same wall or on opposite sides of the cube.
  >
  > Choose from four difficulty levels—from a quick 2×2 cube (12 pairs) up to a 5×5 challenge (75 unique geometric figures)—and beat your personal best time and fewest moves.
- **Controls:**
  > - **Mouse:** Click any card to flip it. Drag across the cube (or click the curved arrows around the cube) to rotate 90° to an adjacent wall.
  > - **Keyboard:** Arrow keys move the selector and roll the cube past any edge; `Enter` or `Space` flips a card; `Esc` opens the Menu.
  > - **Mobile / Touch:** Tap cards to flip; swipe across the cube or tap the rotation arrows to turn walls.

### Evaluating Basic Launch (7–21 Days)
- Basic Launch runs until the game reaches **≥ 7 days live AND ≥ 500 plays** (capped automatically at **21 days**).
- Monitor **Conversion** (% playing ≥ 1 min), **Average Play Time** (strong target: 10+ min), **Day 1 Retention** (strong target: 10–15%), and **CTR** in the Developer Portal dashboard.
- You can push build updates at any time (auto-approved) and can click **Restart Basic Launch** once within the **first 7 days** if you make early improvements.
- After Basic Launch ends, decide whether to proceed to **Full Launch** (adding SDK v3 midgame/rewarded ads, direct-to-gameplay entry, and optional CrazyGames cloud save) or manage/unpublish the test title via the Developer Portal.

---

## 4. Packaging for Samsung Tizen TV (`.wgt`)

1. Run `npm run build`.
2. Copy `packaging/tizen/config.xml` into your Tizen package staging folder alongside the contents of `dist/`.
3. Copy `store-assets/app-icon-512.png` as `icon-512.png` (512×512 PNG) and place it next to `config.xml`.
4. Update the `id` and `package` identifiers in `config.xml` to match your Samsung Seller Office App ID.
5. Package & sign with Tizen Studio CLI:
   ```bash
   tizen package -t wgt -s <your-certificate-profile> -- <staging-folder>
   ```
6. Back button (`10009` Return) opens the in-game Menu, Exit (`10182`) is registered via `tizen.tvinputdevice.registerKey('Exit')` (backed by `<tizen:privilege name="http://tizen.org/privilege/tv.inputdevice"/>`), and confirmed Exit invokes `tizen.application.getCurrentApplication().exit()`.

---

## 5. Packaging for LG webOS TV (`.ipk`)

1. Run `npm run build`.
2. Copy `packaging/webos/appinfo.json` into your webOS package staging folder alongside the contents of `dist/`.
3. Prepare the required PNGs from `store-assets/`:
   - Resize `store-assets/app-icon-512.png` → `icon-80.png` (80×80) and `icon-130.png` (130×130)
   - Copy `store-assets/tv-banner-1280x720.png` → `banner-1280x720.png` (1280×720)
4. Package with LG webOS CLI (`ares-package`):
   ```bash
   ares-package <staging-folder>
   ```
5. `disableBackHistoryAPI: true` ensures Back (`461`) routes cleanly to the in-game Menu, `splashBackground` displays `banner-1280x720.png`, and confirmed Exit invokes `window.close()` (with `webOSSystem.platformBack()` fallback).

### Content Security Policy (CSP) Note
Because `@vitejs/plugin-legacy` injects small inline bootstrap `<script>` blocks into `dist/index.html` to select modern vs. Chromium 53+ legacy chunks, hosts configuring a strict `Content-Security-Policy` header should authorize those inline bootstrap scripts via SHA-256 script hashes or per-request nonces rather than a bare `script-src 'self'`.

---

## 6. Original Store Assets (`store-assets/`)

All artwork is **100% original** artwork authored for this project:

- `store-assets/app-icon-512.png` — Square 512×512 launcher icon
- `store-assets/crazygames-cover-landscape-1920x1080.png` — 1920×1080 (16:9) CrazyGames landscape cover
- `store-assets/crazygames-cover-portrait-800x1200.png` — 800×1200 (2:3) CrazyGames portrait cover
- `store-assets/crazygames-cover-square-800x800.png` — 800×800 (1:1) CrazyGames square cover
- `store-assets/itch-cover-630x500.png` — 630×500 itch.io game cover image
- `store-assets/itch-screenshot-1-start.png` — 1280×720 gameplay screenshot (Start screen & difficulty presets)
- `store-assets/itch-screenshot-2-gameplay.png` — 1280×720 gameplay screenshot (Medium 3×3 active 3D cube)
- `store-assets/itch-screenshot-3-gallery.png` — 1280×720 gameplay screenshot (75-Figure Gallery)
- `store-assets/tv-banner-1280x720.png` — 16:9 HD TV store banner / splash art
- `store-assets/tv-banner-1600x400.png` — 4:1 wide store header banner
- `store-assets/tv-tile-512x288.png` — 16:9 Smart TV app-row tile
- Additional store-portal JPEG exports (`*.jpg`) in `store-assets/` (`app-icon-128.jpg`, `app-icon-512.jpg`, `itch-*.jpg`, `tv-banner-1800x450.jpg`, `tv-banner-480x270.jpg`, `tv-tile-512x288.jpg`, etc.)
- `public/favicon.svg`, `public/buymeacoffee-badge.png`, `public/buymeacoffee-qr.jpg` — Browser tab icon & Buy Me a Coffee support artwork
