# Performance, Compatibility & QA Report — Match the Figures 3D

**Build Version:** `0.1.0`  
**Target Floor:** Smart TV Chromium `53+` (Vewd / Opera TV, Samsung Tizen 3.0+, LG webOS 3.5+, Android TV WebView)

---

## 1. Automated Verification Pipeline (`npm run verify`)

| Check | Command | Result |
| --- | --- | --- |
| **Strict TypeScript** (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) | `npm run typecheck` | **Passed** (0 errors) |
| **ESLint (`typescript-eslint` type-checked)** | `npm run lint` | **Passed** (0 errors, 0 warnings) |
| **Unit, Renderer & Integration Tests (Vitest)** | `npm run test` | **Passed** — **87 / 87 tests** across **15 test suites** |
| **Legacy Smart TV Bundle QA** | `npm run check-legacy` | **Passed** — offline HTML, relative paths, zero external runtime URLs, expanded Chrome 53 CSS rules, strict Acorn ES2015 AST parse & full cold-start budget |

---

## 2. Production Bundle & Cold-Start Budget (`dist/`)

Target cold-start Smart TV budget: **< 500 kB gzipped** (including static media in `public/`).

| Artifact | Raw Size | Gzip Size | Notes |
| --- | --- | --- | --- |
| `dist/index.html` | `2.00 kB` | `0.94 kB` | Relative `./assets/` & `./favicon.svg`, local `crossorigin` stripped for `file://` |
| `dist/assets/index-*.css` | `24.38 kB` | `5.24 kB` | Chromium 53+ safe (no Grid, flex `gap`, `aspect-ratio`, `inset`, `backdrop-filter`, `clamp/min/max`, `:focus-visible`, or `box-shadow` keyframes) |
| `dist/assets/index-*.js` (Modern) | `95.73 kB` | `25.65 kB` | All 75 original SVG figures, 3D cube math, engine, UI & Web Audio SFX |
| `dist/assets/polyfills-*.js` (Modern) | `55.49 kB` | `21.05 kB` | Protects mid-era Chromium 61–87 TV browsers |
| `dist/assets/index-legacy-*.js` (Legacy) | `120.19 kB` | `30.72 kB` | Verified via strict Acorn Chrome 53 (`ecmaVersion: 2015`) AST parse |
| `dist/assets/polyfills-legacy-*.js` (Legacy) | `67.52 kB` | `25.42 kB` | `core-js` ES2015 polyfills + `file://`-safe SystemJS loader |
| Static Media (`public/*`: QR 384×384, badge, favicon) | `~78 kB` | `76.57 kB` | Optimized `384×384` Buy Me a Coffee QR JPEG (cut from `201 kB` to `65 kB`) |
| **Total Modern Transfer (Code + Media)** | — | **`128.21 kB`** | `51.63 kB` code + `76.57 kB` media (**~25.6%** of 500 kB TV budget) |
| **Total Legacy Chromium 53+ Transfer (Code + Media)** | — | **`137.43 kB`** | `60.85 kB` code + `76.57 kB` media (**~27.5%** of 500 kB TV budget) |

---

## 3. Memory, GPU & Lifecycle Stability

- `src/core/restartStability.test.ts` runs **25 deterministic seeded cycles** of difficulty switches (`Easy` → `Medium` → `Hard` → `Very Hard`) and mid-mismatch restarts, confirming zero dangling timers and zero leaked listeners.
- `Css3DRenderer` flattens `.cube-face` (using per-card local `perspective: 700px` rather than a shared global `preserve-3d` tree across 150 cards), delegates card events on `.cube-pivot`, batches DOM creation via `DocumentFragment`, lazily mounts SVG markup only on card open, and animates match pulse strictly with `transform` + `opacity`.
- `bootstrapGame()` auto-pauses on `document.visibilitychange`, preserves `pagehide` bfcache state, coalesces resize via `requestAnimationFrame`, and returns a `dispose()` teardown verified to leave **0 window listeners, 0 document listeners, and 0 mounted shell nodes**.

---

## 4. Keyboard-Only & Responsive Viewport QA

- **1280×720 (720p HD TV) & 1920×1080 (1080p Full HD / 4K TV):** Start screen, Game Menu, HUD, and Bottom Legend scale cleanly via `@media (min-width: 1600px) and (min-height: 900px)` inside the 5% overscan safe zone with matched modal specificity.
- **Desktop Embeds (`960×540`) & Mobile Viewports (Portrait & Landscape):** `computeSupportLayout` checks both stage width and stage height so the Support QR card never overflows short landscape viewports; narrow landscape phone HUDs keep `☰ Menu` visible; responsive Gallery D-pad navigation dynamically matches 6-, 4-, and 3-column CSS breakpoints.
- **Original Figure Library (`/?gallery=1` & `figureCatalog.test.ts`):** All **75 / 75** original geometric SVG figures pass strict SVG 1.1 checks (zero `rgba()` presentation attributes, zero duplicates, zero scripts/handlers, zero external URLs).
- **Offline & Network Hygiene:** **0 external-origin requests** and **0 third-party scripts injected** — verified both by `appIntegration.test.ts` and `qa-legacy-bundle.mjs`'s strict bundle URL allowlist.
