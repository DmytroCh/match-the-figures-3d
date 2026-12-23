# Match the Figures 3D

A 6-walled **3D memory cube game** built primarily for Smart TV platforms (Vewd / Opera TV, Samsung Tizen, LG webOS, Android TV WebView) and legacy Chromium (`53+`) browsers, playable 100% with a TV remote ("pilot") as well as **PC and smartphone web browsers** (mouse, keyboard, touch swipe, and on-screen rotation arrows).

- **Play Online (GitHub Pages):** https://dmytroch.github.io/match-the-figures-3d/
- **Play on itch.io:** https://dmytroch.itch.io/match-the-figures-3d
- **75-Figure Gallery Online:** https://dmytroch.github.io/match-the-figures-3d/?gallery=1
- **Repository:** https://github.com/DmytroCh/match-the-figures-3d
- **CI & Release Workflows:** [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs `npm run verify`, CrazyGames Basic Launch QA, and itch.io ZIP packaging on every Pull Request; [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) verifies and publishes `dist/` to GitHub Pages on every push to `main`; [`.github/workflows/deploy-itch.yml`](.github/workflows/deploy-itch.yml) publishes verified `itch-v*` release tags on `main` to itch.io via official `butler`; [`.github/workflows/release-crazygames.yml`](.github/workflows/release-crazygames.yml) builds and archives versioned `crazygames-v*` builds (`match-the-figures-3d-crazygames-<version>`) for CrazyGames Developer Portal upload.

---

## 1. Gameplay Overview

- **6-Walled 3D Cube:** Pieces do not twist or slide — every cell on all 6 walls (`front`, `back`, `left`, `right`, `top`, `bottom`) is a flippable memory card.
- **Border-Crossing Rotation:** Navigating past any edge of the active wall with the TV remote's arrow keys smoothly rolls the entire cube 90° onto the adjacent wall and lands focus on the corresponding entry edge cell.
- **Cross-Wall Random Pairs:** Pairs are uniformly shuffled via Fisher–Yates across all 6 walls (a pair may land on the same wall or on different walls, e.g., Front and Back).
- **Memory Matching Loop:** Open 2 cards → matching figures remain revealed (dimmed) and increment `Pairs: found / total`; mismatched cards highlight briefly and flip back closed with a `0.5s` animation while locking conflicting input.

### Fixed Difficulty Presets

| Preset | Grid per Wall | Total Cards ($6N^2$) | Unique Pairs ($3N^2$) |
| --- | --- | --- | --- |
| **Easy** *(default)* | `2 × 2` | 24 | **12 pairs** |
| **Medium** | `3 × 3` | 54 | **27 pairs** |
| **Hard** | `4 × 4` | 96 | **48 pairs** |
| **Very Hard** | `5 × 5` | 150 | **75 pairs** |

---

## 2. Available Routes, Endpoints & Static Assets

The app is a 100% offline-capable client-side SPA (no backend server or external runtime APIs). When running locally (`npm run dev` on default port `5173`) or hosted from `dist/`:

| Route / Path | Description |
| --- | --- |
| `/` ([Live](https://dmytroch.github.io/match-the-figures-3d/) · `http://127.0.0.1:5173/`) | Main playable **Match the Figures 3D** game (launches on the 10-foot Start Screen). |
| `/?gallery=1` ([Live](https://dmytroch.github.io/match-the-figures-3d/?gallery=1) · `http://127.0.0.1:5173/?gallery=1`) | **TV Figures Gallery** — opens the 10-foot D-pad-scrollable 75-figure gallery directly (`#1 Circle`–`#75 Gear Wheel`); also accessible anytime from **Game Menu → Figures Gallery**. |
| `/favicon.svg` | Static vector browser tab icon (`public/favicon.svg`). |

### Standalone Store Artwork (On Disk)
- `store-assets/app-icon-512.png` — 512×512 Smart TV launcher icon
- `store-assets/crazygames-cover-landscape-1920x1080.png` — 1920×1080 (16:9) CrazyGames landscape cover
- `store-assets/crazygames-cover-portrait-800x1200.png` — 800×1200 (2:3) CrazyGames portrait cover
- `store-assets/crazygames-cover-square-800x800.png` — 800×800 (1:1) CrazyGames square cover
- `store-assets/itch-cover-630x500.png` — 630×500 itch.io game cover image
- `store-assets/itch-screenshot-1-start.png` — 1280×720 itch.io screenshot (Start screen)
- `store-assets/itch-screenshot-2-gameplay.png` — 1280×720 itch.io screenshot (Medium 3×3 gameplay)
- `store-assets/itch-screenshot-3-gallery.png` — 1280×720 itch.io screenshot (75-Figure Gallery)
- `store-assets/tv-banner-1280x720.png` — 1280×720 (16:9) TV store banner / splash art
- `store-assets/tv-banner-1600x400.png` — 1600×400 (4:1) wide store header banner
- `store-assets/tv-tile-512x288.png` — 512×288 (16:9) Smart TV app-row tile
- Additional JPEG store exports (`*.jpg`, including `1800×450`, `480×270`, and `128×128`) alongside PNG sources in `store-assets/`

*(Note: All 75 in-game figures and the ambient wireframe background are generated procedurally in TypeScript as inline SVGs — not separate static `.svg` files — for zero extra HTTP requests and tiny offline bundle size.)*

---

## 3. TV Remote ("Pilot"), Desktop & Mobile Browser Controls

Smart TV D-pad remote is the primary input model. Desktop mouse/keyboard, LG Magic Remote pointer, and smartphone touch gestures are supported seamlessly without breaking D-pad focus:

- **Mouse & Touch (PC / Smartphones):**
  - **Tap / Click card** on the active front wall to flip it open.
  - **Swipe (touch) / Drag (mouse)** across the cube stage — or click/tap the **4 curved 3D-rotation arrow buttons** around the cube — to rotate 90° to any adjacent wall.
  - Click/tap **`☰ Menu`** in the top HUD to pause and open the Game Menu, click/tap **`SFX: On/Off`** to toggle sound, or tap outside a modal to close it.
  - On wide screens (TV / desktop), the Buy Me a Coffee QR card sits beside the cube and resizes cleanly; on narrower browser panes or smartphones, it moves into the top HUD in place of `"Match the Figures 3D"` as a clickable **Buy Me a Coffee** button that expands/collapses the QR code.

| Remote / Keyboard Key | Supported `key` / Legacy `keyCode` | Start Screen | In-Game Cube | Game Menu / Modals |
| --- | --- | --- | --- | --- |
| **Arrows (D-Pad)** | `ArrowLeft/Up/Right/Down`, `Left/Up/Right/Down`, `37–40` | Choose difficulty | Move selector; crossing an edge rotates cube 90° | Navigate items; `◀ ▶` cycles Difficulty / toggles Sound |
| **OK / Confirm** | `Enter`, `Space`, `13`, `32` | Start selected difficulty | Flip focused closed card | Activate focused button |
| **Back / Return** | `Escape`, `Backspace`, `BrowserBack`, `GoBack`, `XF86Back`, `27`, `8`, `461` (Vewd/webOS), `10009` (Tizen) | Open Exit confirmation | Pause timer & open **Game Menu** | Close Menu / cancel Exit |
| **Exit** | `Exit`, `10182` (Tizen) | Exit app directly | Exit app directly | Exit app directly |

An always-visible, **context-aware bottom legend** updates automatically to show the exact buttons for the active screen.

---

## 4. Project Structure

```text
match-the-figures-3d/
├── .github/
│   └── workflows/
│       ├── ci.yml                        # PR verification (npm run verify + CrazyGames QA + itch.io ZIP check)
│       ├── deploy-itch.yml               # Tag-triggered (itch-v*) verified itch.io deploy via official butler
│       ├── deploy-pages.yml              # CI verification & automatic GitHub Pages deploy on push to main
│       └── release-crazygames.yml        # Tag-triggered (crazygames-v*) verified CrazyGames build artifact release
├── index.html                            # Offline HTML5 entry shell (relative ./favicon.svg)
├── package.json                          # Scripts, Node >=20 engine & devDependencies (0 runtime deps)
├── tsconfig.json                         # Strict TypeScript config (strict, noUncheckedIndexedAccess, ES2020)
├── vite.config.ts                        # Vite config (base: './', @vitejs/plugin-legacy Chrome >= 53, file:// crossorigin strip)
├── vitest.config.ts                      # Dedicated Vitest config (excludes dist/ and release/)
├── eslint.config.mjs                     # ESLint 9 + type-checked typescript-eslint config
│
├── src/
│   ├── main.ts                           # Composition root wiring engine, renderer, input, UI, audio, storage
│   ├── core/
│   │   ├── types.ts                      # Shared immutable domain types (GameSnapshot, GameEvent, Mat3, Quaternion)
│   │   ├── presets.ts                    # 4 fixed difficulty presets (Easy 2x2, Medium 3x3, Hard 4x4, Very Hard 5x5)
│   │   ├── presets.test.ts               # Unit tests for preset math & validation
│   │   ├── shuffle.ts                    # Unbiased Fisher–Yates shuffle (injectable RNG + bounds validation)
│   │   ├── shuffle.test.ts               # Unit tests for shuffle permutation, undefined safety & RNG bounds
│   │   ├── cubeMath.ts                   # Exact 24-orientation 3D basis rotation, screen↔local mapping, SLERP, matrix3d
│   │   ├── cubeMath.test.ts              # Unit tests covering all 24 orientations, Shepperd branches & SLERP
│   │   ├── gameEngine.ts                 # Deterministic memory-cube state machine & pause-aware monotonic timer
│   │   ├── gameEngine.test.ts            # Unit tests for gameplay, mid-mismatch pause, re-entrancy & immutability
│   │   └── restartStability.test.ts      # 25-cycle seeded restart/difficulty swap timer & listener leak test
│   ├── input/
│   │   ├── remoteController.ts           # Cross-platform TV keycode normalization & directional repeat throttling
│   │   ├── focusManager.ts               # Focus router across Start, Playing, Menu, Gallery, Contacts, Exit & Win modes
│   │   └── remoteAndFocus.test.ts        # Unit tests for TV keycodes, responsive gallery & modal navigation stack
│   ├── assets/
│   │   ├── figureCatalog.ts              # Fixed catalog of 75 original procedural geometric wireframe SVGs (ID 0..74)
│   │   └── figureCatalog.test.ts         # Uniqueness, strict SVG 1.1 validity & zero-external-URL verification
│   ├── renderer/
│   │   ├── gameRenderer.ts               # Pluggable GameRenderer contract (css3d | canvas | webgl)
│   │   ├── stageLayout.ts                # Renderer-agnostic cube, support QR & gallery column layout math
│   │   ├── css3dRenderer.ts              # v1 CSS 3D cube renderer (SLERP, swipe/drag, 4 rotate arrows, lazy SVGs)
│   │   └── css3dRenderer.test.ts         # Unit tests for Css3DRenderer lifecycle, gestures, SLERP & stage layout
│   ├── test-utils/
│   │   └── fakeDom.ts                    # Shared fake browser DOM/event-propagation harness for Vitest suites
│   ├── ui/
│   │   ├── hud.ts                        # Top HUD (Pairs, Moves, Time, Best, Difficulty, SFX, Menu) + Bottom Legend
│   │   ├── modals.ts                     # Start Screen, Game Menu, TV Figures Gallery, Contacts, Confirm Exit & Victory modals
│   │   ├── backgroundBackdrop.ts         # Original subtle geometric wireframe ambient stage SVG
│   │   ├── formatTime.ts                 # MM:SS / HH:MM:SS formatter with non-finite guards
│   │   ├── formatTime.test.ts            # Unit tests for time formatting
│   │   └── appIntegration.test.ts        # Integration tests for full UI/modal/navigation/lifecycle flows
│   ├── audio/
│   │   ├── soundEngine.ts                # 100% original procedural Web Audio API SFX synthesizer + streak chimes
│   │   └── soundEngine.test.ts           # Unit tests for audio synthesis, autoplay safety, mute & silent fallback
│   ├── platform/
│   │   ├── crazygames.ts                 # Lightweight non-ad CrazyGames HTML5 SDK v3 bridge (Basic Launch)
│   │   ├── crazygames.test.ts            # Unit tests for CrazyGames SDK v3 lifecycle, muteAudio & target config
│   │   ├── device.ts                     # Zero-telemetry Smart TV / mobile / desktop platform detection
│   │   ├── device.test.ts                # Unit tests for Smart TV, mobile & iPadOS platform detection
│   │   ├── storage.ts                    # Defensive cached localStorage wrapper with write-failure in-memory fallback
│   │   ├── targetConfig.ts               # Build-target feature flags (`standard` TV/web vs `crazygames`)
│   │   ├── tvExit.ts                     # Platform exit & Tizen key registration adapter (Tizen → webOS → window.close)
│   │   └── storageAndExit.test.ts        # Unit tests for storage resilience & platform exit priority
│   └── styles/
│       ├── tokens.css                    # Refined TV dark/wireframe palette, 10-foot typography & 5% overscan safe-zone
│       ├── base.css                      # Reset, TV-safe container & ambient stage backdrop
│       ├── cube.css                      # CSS 3D cube, per-card flip perspective, focus glow, GPU-safe match pulse
│       └── ui.css                        # HUD, bottom legend, modals, 720p/1080p/mobile scaling & figure gallery styles
│
├── public/
│   ├── favicon.svg                       # Copied to dist/favicon.svg
│   ├── buymeacoffee-badge.png            # Buy Me a Coffee button badge artwork
│   └── buymeacoffee-qr.jpg               # Optimized 384×384 Buy Me a Coffee QR artwork
│
├── scripts/
│   ├── deploy-itch-workflow.test.mjs     # Structural & security invariant tests for .github/workflows/deploy-itch.yml
│   ├── pack-itch.mjs                     # Cross-platform deterministic itch.io HTML5 zip packager
│   ├── pack-itch.test.mjs                # Unit tests for ZIP Central Directory, EOCD, CRC-32 & Zip-Slip safety
│   ├── prepare-crazygames-dist.mjs       # Strips non-CrazyGames donation assets from `dist-crazygames/`
│   ├── qa-crazygames-bundle.mjs          # CrazyGames Basic Launch bundle QA validator for `dist-crazygames/`
│   ├── qa-crazygames-bundle.test.mjs     # Unit tests for CrazyGames bundle QA validators
│   ├── qa-legacy-bundle.mjs              # Offline HTML, Chrome 53 CSS, Acorn ES2015 AST & full-budget QA validator
│   ├── qa-legacy-bundle.test.mjs         # Unit tests for legacy bundle QA validators
│   ├── release-crazygames-workflow.test.mjs # Structural & security invariant tests for .github/workflows/release-crazygames.yml
│   ├── resolve-platform-release.mjs      # Reusable <platform>-v* release tag & manual version resolver for CI deploys
│   └── resolve-platform-release.test.mjs # Unit tests for platform release tag validation & GITHUB_OUTPUT safety
│
├── store-assets/                         # Original PNG & JPEG store artwork (icons, banners, screenshots, tiles)
├── packaging/
│   ├── tizen/config.xml                # Samsung Tizen TV (.wgt) manifest template
│   └── webos/appinfo.json              # LG webOS TV (.ipk) manifest template
│
└── docs/
    ├── GAMEPLAY_SPEC.md                # Full gameplay rules, presets, HUD & palette direction
    ├── TV_COMPATIBILITY.md             # Legacy Chromium 53+ CSS/JS rules, 720p/1080p overscan & TV keycode map
    ├── ARCHITECTURE.md                 # Module diagram, exact 24-state cube math, GameRenderer contract & M6 decision
    ├── PERFORMANCE_QA_REPORT.md        # Verified test, bundle size, memory stability & 720p/1080p E2E report
    └── DEPLOYMENT.md                   # Hosting & Smart TV packaging guide (GitHub Pages, Vewd, Tizen, webOS)
```

---

## 5. Development & Verification Commands

### Prerequisites
- **Node.js `>= 20`** (LTS recommended; CI runs Node `22`)

### Commands

| Command | Purpose |
| --- | --- |
| `npm install` | Install development tooling (`devDependencies` only; 0 runtime deps). |
| `npm run dev` | Start Vite dev server (default `http://localhost:5173/`). Add `?gallery=1` to inspect all 75 figures. |
| `npm run build` | Typecheck and build offline `dist/` with both modern and Chromium 53+ legacy ES2015 chunks. |
| `npm run build:crazygames` | Typecheck and build CrazyGames Basic Launch folder `dist-crazygames/` (SDK v3 tag, no donation/exit UI). |
| `npm run preview` | Preview the built `dist/` production bundle locally. |
| `npm run preview:crazygames` | Preview `dist-crazygames/` locally (append `?useLocalSdk=true` to test SDK events). |
| `npm run typecheck` | Run strict TypeScript check (`tsc --noEmit`). |
| `npm run lint` | Run ESLint across `src/`, `scripts/`, and config files. |
| `npm run test` | Run all Vitest unit, renderer, packaging & integration tests (`vitest run`). |
| `npm run test:watch` | Run Vitest in watch mode during development. |
| `npm run check-legacy` | Validate `dist/` for offline HTML, relative paths, Chrome 53 CSS rules, strict Acorn ES2015 AST parse & full cold-start size budget. |
| `npm run check:crazygames` | Validate `dist-crazygames/` for CrazyGames SDK v3 tag, relative paths, zero donation/mailto links, file count & 20 MB budget. |
| `npm run pack:itch` | Run `npm run verify` and update `release/match-the-figures-3d-itch.zip` for itch.io HTML5 upload. |
| `npm run verify` | Run the full release pipeline: `typecheck` → `lint` → `test` → `build` → `check-legacy`. |
| `npm run verify:crazygames` | Run the full CrazyGames Basic Launch verification pipeline: `typecheck` → `lint` → `test` → `build:crazygames` → `check:crazygames`. |

---

## 6. Architecture, Compatibility & Persistence Notes

- **Swappable Renderer (`GameRenderer`):** Core rules (`src/core/`), remote focus (`src/input/`), and stage layout (`src/renderer/stageLayout.ts`) have zero CSS 3D coupling. `Css3DRenderer` is the v1 default (`~52 kB` modern / `~61 kB` legacy code gzipped; `~128–137 kB` including static media), while `GameRenderer` keeps the door open for a future `Canvas2DRenderer` or `WebGLRenderer`.
- **Legacy Chromium 53+ Safeguards:** Uses `@vitejs/plugin-legacy` (`targets: ['chrome >= 53']`, `modernPolyfills: true`), relative `base: './'`, and avoids CSS Grid, Flexbox `gap`, `aspect-ratio`, `inset`, and `backdrop-filter`.
- **Local Storage Keys (`src/platform/storage.ts`):**
  - `mtf3d_settings_v1` — `{ difficulty, soundEnabled }`
  - `mtf3d_record_v1_easy`, `mtf3d_record_v1_medium`, `mtf3d_record_v1_hard`, `mtf3d_record_v1_expert` — `{ bestTimeMs, fewestMoves }`
  - Wrapped in defensive `try/catch` with automatic in-memory fallback for restricted TV WebViews.
