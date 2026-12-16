# Performance, Compatibility & QA Report — Match the Figures 3D

**Build Version:** `0.1.0`  
**Target Floor:** Smart TV Chromium `53+` (Vewd / Opera TV, Samsung Tizen 3.0+, LG webOS 3.5+, Android TV WebView)

---

## 1. Automated Verification Pipeline (`npm run verify`)

| Check | Command | Result |
| --- | --- | --- |
| **Strict TypeScript** (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) | `npm run typecheck` | **Passed** (0 errors) |
| **ESLint (`typescript-eslint` type-checked)** | `npm run lint` | **Passed** (0 errors, 0 warnings) |
| **Unit & Stability Tests (Vitest)** | `npm run test` | **Passed** — **38 / 38 tests** across **10 test suites** |
| **Legacy Smart TV Bundle QA** | `npm run check-legacy` | **Passed** — offline HTML, relative paths, Chrome 53 CSS & ES2015 AST parse |

---

## 2. Production Bundle & Cold-Start Budget (`dist/`)

Target cold-start Smart TV budget: **< 500 kB gzipped**.

| Artifact | Raw Size | Gzip Size | Notes |
| --- | --- | --- | --- |
| `dist/index.html` | `1.82 kB` | `0.84 kB` | 100% offline, relative `./assets/` & `./favicon.svg` |
| `dist/assets/index-*.css` | `13.75 kB` | `3.31 kB` | Chromium 53+ safe (no Grid, flex `gap`, `aspect-ratio`, `inset`, `backdrop-filter`) |
| `dist/assets/index-*.js` (Modern) | `69.30 kB` | `19.10 kB` | Includes all 75 original SVG figures, 3D cube math, engine, UI & Web Audio SFX |
| `dist/assets/polyfills-*.js` (Modern) | `57.47 kB` | `21.84 kB` | Protects mid-era Chromium 61–87 TV browsers |
| `dist/assets/index-legacy-*.js` (Legacy) | `82.72 kB` | `22.08 kB` | Verified via Terser Chrome 53 (ES2015) AST parse |
| `dist/assets/polyfills-legacy-*.js` (Legacy) | `64.97 kB` | `24.53 kB` | `core-js@3.51.0` ES5/ES2015 polyfills |
| **Total Modern Transfer** | — | **`44.04 kB`** | **~8.8%** of 500 kB TV budget |
| **Total Legacy Chromium 53+ Transfer** | — | **`49.57 kB`** | **~9.9%** of 500 kB TV budget |

---

## 3. Memory & Restart Stability

- `src/core/restartStability.test.ts` runs **25 consecutive difficulty switches (`Easy` → `Medium` → `Hard` → `Very Hard`) and mid-mismatch restarts**, confirming:
  - **0 dangling timers** after mid-mismatch restart or `destroy()`
  - **0 leaked event listeners** after unsubscribe / `destroy()`
  - Valid, duplicate-free 6-wall decks across every cycle
- `Css3DRenderer.destroy()` cancels active `requestAnimationFrame` handles and mismatch preview timers and clears card DOM references.
- `bootstrapGame()` returns a `dispose()` teardown cleanly clearing intervals, `window.resize`, keyboard listeners, and Web Audio context.

---

## 4. Keyboard-Only E2E & TV Viewport QA

Verified live against the running app using **keyboard/TV-remote controls only**:

- **1280×720 (720p HD TV):**
  - Start Screen modal sits centered between Top HUD (`y = 36–98.8px`) and Bottom Legend (`y = 624.4–684.0px`) with ~18px clearance above and ~17px below (zero overlap, inside 5% overscan safe zone).
  - Easy (`2×2`) and Medium (`3×3`) boards, focus glow, resting 3D tilt, card flip, mismatch close animation, and Game Menu all verified cleanly.
- **1920×1080 (1080p Full HD TV):**
  - Start Screen, Top HUD, and Bottom Legend scale cleanly via `@media (min-width: 1600px) and (min-height: 900px)` (~129px clearance top, ~138px clearance bottom).
  - Started **Hard (`4×4`, 96 cards / 48 pairs)** via remote keys, navigated across right and bottom cube borders (`ArrowRight × 4`, `ArrowDown × 4`), matched a pair (`Pairs: 1 / 48`, `Moves: 1`), toggled Sound (`On → Off → On`), opened `Exit App` → `Cancel` → resumed cleanly.
- **Original Figure Library (`/?gallery=1` & `figureCatalog.test.ts`):**
  - Confirmed all **75 / 75** original geometric SVG figures have valid inline SVG markup with zero duplicates and zero external URLs.
- **Console & Network Hygiene:**
  - **0 console errors** across all screens and transitions.
  - **0 failed network requests** and **0 external-origin requests** (100% local / offline-capable).
