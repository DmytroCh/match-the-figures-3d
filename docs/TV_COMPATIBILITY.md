# Smart TV & Legacy Chromium Compatibility Specification

**Status:** Implemented baseline  
**Target Baseline:** Chromium **53+** (with ES2015 legacy fallback bundle)

---

## 1. Target Platforms & Browser Floor

| Platform | Typical Engine / WebView | Target Notes |
| --- | --- | --- |
| **Vewd / Opera TV / TiVo / Titan OS** | Chromium 53–87+ (Blink) | Legacy `keyCode` `461` for Back; limited GPU memory. |
| **Samsung Tizen TV** | Chromium 56–94+ (Tizen 3.0+) | Back key `10009` (`Return`); exit via `tizen.application.getCurrentApplication().exit()`. |
| **LG webOS TV** | Chromium 53–94+ (webOS 3.5+) | Back key `461`; Magic Remote pointer + D-pad hybrid. |
| **Android TV / Fire TV WebView** | Chromium 60+ | Standard `Arrow*` / `Enter` / `Escape` / `BrowserBack`. |
| **Desktop Browsers (PC / Web)** | Modern Chrome / Edge / Firefox / Safari | Keyboard + mouse drag, on-screen rotation arrows, clickable HUD Menu/SFX, automated E2E QA. |
| **Mobile & Tablet Browsers** | iOS Safari / iPadOS / Android Chrome | Touch swipe & 4 curved rotation arrows, tappable HUD Menu/SFX/QR toggle, responsive Chromium 53-safe Flexbox layout. |

---

## 2. JavaScript & Build Compatibility Rules

- **Build Pipeline:** Vite + `@vitejs/plugin-legacy` generating:
  - Modern ES module chunks for newer TVs/browsers.
  - Legacy ES2015 chunks (`targets: ['chrome >= 53']`) with `core-js` polyfills automatically loaded only when needed.
- **Runtime API Constraints:**
  - Always guard optional browser APIs (`window.AudioContext || window.webkitAudioContext`, `window.performance.now`, `requestAnimationFrame`).
  - Wrap `localStorage` in defensive `try/catch` with an in-memory fallback (restricted TV WebViews can throw `SecurityError` or `QuotaExceededError`).
  - **No runtime CDN dependencies:** All code, fonts (if any), and SVGs must be bundled locally so the app runs 100% offline.
  - **Explicit resource cleanup:** Always cancel pending `requestAnimationFrame` handles, `setTimeout` timers, and DOM listeners on restart/destroy to avoid memory leaks on low-RAM TV hardware.

---

## 3. CSS Compatibility Matrix (Chromium 53+ Safe Subset)

### Safe to Use
- CSS 3D Transforms: `perspective`, `transform-style: preserve-3d`, `backface-visibility: hidden`, `transform: matrix3d(...)`, `translate3d(...)`, `rotateY(...)`
- Flexbox (`display: flex`, `flex-direction`, `justify-content`, `align-items`)
- CSS Custom Properties (`--var-name`, supported since Chrome 49)
- `rgba(r, g, b, a)` legacy comma syntax
- CSS `transition` and `@keyframes` animations targeting GPU-composited properties only (`transform`, `opacity`)

### Strictly Avoid (Broken / Unsupported / Too Slow on Older TVs)
| Feature | Reason to Avoid | Safe Alternative |
| --- | --- | --- |
| Flexbox `gap` (`row-gap` / `column-gap`) | Unsupported in Chromium < 84 | Explicit margins / negative wrapper margin or percentage padding |
| `aspect-ratio` | Unsupported in Chromium < 88 | Explicit computed square dimensions (`px` / `vmin`) or padding-top box |
| `backdrop-filter: blur(...)` | Unsupported in Chromium < 76 and very heavy on TV GPUs | Semi-opaque solid dark scrim (`rgba(10, 12, 16, 0.85)`) |
| `inset` shorthand | Unsupported in Chromium < 87 | Explicit `top`, `right`, `bottom`, `left` |
| Modern color syntax `rgb(0 0 0 / 50%)` | Unsupported in older Chromium | `rgba(0, 0, 0, 0.5)` |
| CSS Grid (`display: grid`) | Only landed in Chrome 57 (risky on Chrome 53–56 TVs) | Explicit Flexbox rows/wraps or absolute percentage cell positioning inside each cube wall |
| Heavy `box-shadow` / `filter: drop-shadow` animation | Triggers CPU repaints on weak ARM TV SoCs | Animate `transform` & `opacity` on pre-styled border/glow pseudo-layers |

---

## 4. Display, Resolution & 10-Foot TV UI Rules

- **Primary Viewport Targets:**
  - **720p HD (`1280 × 720`)** — design & legibility baseline
  - **1080p Full HD (`1920 × 1080`)** — crisp proportional scaling (and 4K upscaling)
- **TV Overscan Safe Zone (5% Margin):**
  - Keep all interactive controls, HUD counters, modals, and the remote legend strictly inside the inner **90% safe area** (`5%` padding on top/bottom/left/right: `64px` horizontal, `36px` vertical at 720p).
- **10-Foot Typography & Contrast:**
  - Minimum readable label size at 720p: **`18–20px`** (legend), **`24–32px`** (HUD counters, menu buttons), **`36–48px`** (modal headings).
  - Unmistakable high-contrast focus indicator (bright border + subtle scale/elevation) clearly visible from 3 meters away.

---

## 5. TV Remote ("Pilot") Keycode Normalization Map

Always inspect both `event.key` and legacy `event.keyCode` / `event.which` because older Smart TV Chromium builds frequently omit modern `event.key` values for vendor remote keys:

| Logical Action | `event.key` Values | Legacy `event.keyCode` | Notes |
| --- | --- | --- | --- |
| `MOVE_LEFT` | `'ArrowLeft'`, `'Left'` | `37` | Move selector left / rotate cube |
| `MOVE_UP` | `'ArrowUp'`, `'Up'` | `38` | Move selector up / rotate cube |
| `MOVE_RIGHT` | `'ArrowRight'`, `'Right'` | `39` | Move selector right / rotate cube |
| `MOVE_DOWN` | `'ArrowDown'`, `'Down'` | `40` | Move selector down / rotate cube |
| `CONFIRM` | `'Enter'`, `' '`, `'Spacebar'`, `'Select'`, `'Accept'`, `'OK'` | `13`, `23`, `32` | Flip focused card / activate menu item (`23` = Android TV / Fire TV `DPAD_CENTER`) |
| `BACK` | `'Escape'`, `'Backspace'`, `'BrowserBack'`, `'GoBack'`, `'XF86Back'`, `'Back'`, `'Return'` | `4`, `8`, `27`, `166`, `461`, `10009` | Open/close Game Menu (`4` = Android TV, `461` = Vewd/webOS, `10009` = Tizen Return) |
| `EXIT` | `'Exit'` | `10182` | Dedicated Samsung Tizen Exit key (registered via `tizen.tvinputdevice.registerKey('Exit')` with `tv.inputdevice` privilege) — invokes platform exit directly |

- Call `event.preventDefault()` on handled navigation/Back keys so TV browsers do not scroll the page or navigate away unexpectedly.
- **Repeat Throttling:** Debounce/throttle rapid key-repeat events during cube 90° rotation transitions so holding down an arrow key stays smooth and predictable rather than queuing excessive spins.

---

## 6. Platform Exit Contract

When the user confirms **Exit** in the In-Game Menu:
1. If Samsung Tizen API exists (`window.tizen?.application?.getCurrentApplication`), call `.exit()`.
2. Else on LG webOS (`window.webOSSystem` detected), call `window.close()` (official webOS custom-dialog exit) with `webOSSystem.platformBack()` fallback.
3. Fallback to `window.close()` (standard for Vewd / Opera TV) — if the browser blocks closing a desktop tab, show a clean non-error status notice ("You can safely close this tab").

---

## 7. Future WebGL / Canvas Extensibility Notes

- v1 ships with `Css3DRenderer` for zero-dependency legacy TV compatibility. If WebGL is added in a future version, target **WebGL 1.0** (e.g., Three.js `r152`–`r162`) because Chromium 53–55 lacks WebGL 2 and many TV GPUs expose only WebGL 1 drivers.
- Always detect context availability and handle `webglcontextlost` / `webglcontextrestored`, keeping `Css3DRenderer` as the zero-dependency automatic fallback.
