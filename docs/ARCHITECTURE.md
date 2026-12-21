# Architecture Specification — Match the Figures 3D

**Status:** Implemented baseline

---

## 1. Architectural Goals

1. **Strict Separation of Concerns:** Game rules, 3D cube math, and TV remote input have **zero dependency on DOM, CSS, Canvas, or WebGL**.
2. **Swappable Renderer (`GameRenderer`):** Ships with `Css3DRenderer` while keeping the rendering layer completely replaceable by `Canvas2DRenderer` or `WebGLRenderer` with zero changes to `core/`, `input/`, or `ui/`. Stage & support layout math lives in renderer-agnostic `src/renderer/stageLayout.ts`.
3. **Clean, Deterministic Foundation:** Unbiased Fisher–Yates shuffle, single centralized keyboard listener, immutable/structured state snapshots, clean restart lifecycle with full timer/animation disposal, and zero fragile DOM indexing.
4. **Senior Engineering Quality Bar:** TypeScript `strict: true`, no implicit/explicit `any`, pure unit-tested domain modules, deterministic state machine, and explicit cleanup contracts.

---

## 2. High-Level Module Structure

```mermaid
flowchart TD
    Remote["src/input/remoteController.ts\n(TV Keys + Repeat Throttle)"] --> Router["src/input/focusManager.ts\n(Cube vs Menu/Modal Focus)"]
    Router --> Engine["src/core/gameEngine.ts\n(State Machine + Rules)"]
    Engine --> CubeMath["src/core/cubeMath.ts\n(6-Face Topology + Exact 3D Rotation)"]
    Main["src/main.ts\n(Composition Root)"] --> Storage["src/platform/storage.ts\n(Safe localStorage)"]
    Main --> Exit["src/platform/tvExit.ts\n(Platform Exit Adapter)"]
    Engine -->|"State Snapshots & Events"| Renderer["src/renderer/gameRenderer.ts\n(Pluggable Interface)"]
    Engine -->|"State Snapshots & Events"| UI["src/ui/\n(HUD, Legend, Modals)"]
    Engine -->|"Sound Events"| Audio["src/audio/soundEngine.ts\n(Procedural Web Audio)"]
    Renderer --> CSS3D["src/renderer/css3dRenderer.ts\n(v1 Default)"]
    Renderer -.->|"Optional Future"| CanvasWebGL["Canvas2DRenderer / WebGLRenderer"]
    Assets["src/assets/figureCatalog.ts\n(Fixed 75 Original Figures)"] --> Renderer
```

### Directory Layout

```text
src/
├── main.ts                     # Composition root: wires engine, input, renderer, UI, audio
├── core/
│   ├── types.ts                # Shared domain types (Difficulty, FaceId, CardState, GameSnapshot)
│   ├── presets.ts              # 4 fixed presets: Easy (2x2), Medium (3x3), Hard (4x4), Very Hard/Expert (5x5)
│   ├── cubeMath.ts             # Exact discrete 3D cube orientation & edge-crossing topology
│   ├── shuffle.ts              # Unbiased Fisher–Yates shuffle (injectable RNG for tests)
│   └── gameEngine.ts           # Deterministic memory-cube state machine & event emitter
├── input/
│   ├── remoteController.ts     # Cross-platform TV keycode normalization & repeat throttling
│   └── focusManager.ts         # Focus stack for In-Game Cube, Menu Overlay, Win/Exit Modals
├── assets/
│   └── figureCatalog.ts        # Fixed 75 original geometric figures (ID 0..74, SVG generators)
├── renderer/
│   ├── gameRenderer.ts         # Pluggable GameRenderer interface & interaction callbacks
│   ├── stageLayout.ts          # Renderer-agnostic cube, support QR, and gallery column layout math
│   ├── css3dRenderer.ts        # v1 CSS 3D cube renderer (matrix3d/SLERP, swipe/drag, 4 rotate arrows)
│   └── css3dRenderer.test.ts   # Unit tests for Css3DRenderer lifecycle, gestures, SLERP & stage layout
├── ui/
│   ├── hud.ts                  # Top HUD (Pairs, Moves, Time, Best, Difficulty, SFX, Menu) + Bottom Legend
│   ├── modals.ts               # Start screen, Game Menu, Figures Gallery, Contacts, Confirm Exit & Win modal
│   ├── backgroundBackdrop.ts   # Procedural ambient geometric wireframe stage SVG
│   └── formatTime.ts           # MM:SS / HH:MM:SS elapsed-time formatter
├── audio/
│   └── soundEngine.ts          # Procedural Web Audio SFX + mute toggle
├── platform/
│   ├── device.ts               # Zero-telemetry Smart TV / mobile / desktop UA classification
│   ├── storage.ts              # Defensive cached localStorage wrapper with in-memory fallback
│   └── tvExit.ts               # Tizen / webOS / Vewd exit & remote key registration adapter
└── styles/
    ├── tokens.css              # Color palette & TV 10-foot typography / safe-zone tokens
    ├── base.css                # Reset & 720p/1080p responsive safe-zone layout
    ├── cube.css                # CSS 3D cube, card flip, focus highlight styles
    └── ui.css                  # HUD, bottom legend, menu & modal styles
```

---

## 3. Exact 3D Cube Math & Edge-Crossing Topology (`src/core/cubeMath.ts`)

A common pitfall with CSS 3D cubes is using naive Euler angles (`rotateX`, `rotateY`), which causes **gimbal lock** and flipped controls after a sequence like `Right → Up → Left`.

### Solution: Discrete Right-Handed Basis Matrix (24 Exact Orientations)
- Represent the cube's logical orientation using an **exact integer $3 \times 3$ orthonormal basis** (`right`, `up`, `forward` unit vectors with components in `{-1, 0, 1}`):
  - **Zero floating-point drift** even after thousands of rotations.
  - **Zero gimbal lock** — pressing `Left`, `Right`, `Up`, or `Down` always applies an exact 90° screen-space roll around the viewer's vertical or horizontal axis!
- Every face `FaceId` (`'front' | 'back' | 'left' | 'right' | 'top' | 'bottom'`) has a fixed local `(u, v, normal)` basis on the cube:
  - When the cube is in any of its 24 orientations, we know **which `FaceId` currently faces the viewer** AND **how that face's local `(row, col)` maps to screen `(screenRow, screenCol)`**!
  - Navigating with TV remote arrows operates cleanly in **screen space** (`screenRow`, `screenCol` in `0..N-1`), so:
    - Pressing `Right` always moves visibly right on screen.
    - Crossing `screenCol === N - 1` toward the right smoothly rolls the cube 90° left so the right wall becomes front, and lands focus on `(screenRow, 0)` of the newly facing wall!
- **Rendering Conversion:**
  - The discrete orientation converts directly to a **unit Quaternion** for smooth SLERP animation between 90° turns, and then to:
    - CSS `transform: matrix3d(...)` in `Css3DRenderer`, OR
    - `THREE.Quaternion` / `THREE.Matrix4` in a future `WebGLRenderer`.

---

## 4. Core Domain Types & Renderer Contract

### Key Domain Types (`src/core/presets.ts`, `src/core/types.ts`)
```ts
export type DifficultyId = 'easy' | 'medium' | 'hard' | 'expert'; // in src/core/presets.ts
export type FaceId = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';
export type Direction = 'up' | 'down' | 'left' | 'right';
export type GamePhase = 'ready' | 'playing' | 'resolving_mismatch' | 'paused' | 'won';
export type CardVisibility = 'closed' | 'open' | 'matched';

export interface CardState {
  readonly id: string;           // e.g. "front-0-1"
  readonly face: FaceId;
  readonly localRow: number;     // 0..N-1 in face-local coordinates
  readonly localCol: number;     // 0..N-1 in face-local coordinates
  readonly figureId: number;     // 0..74 referencing figureCatalog
  readonly visibility: CardVisibility;
}

export interface GameSnapshot {
  readonly difficulty: DifficultyId;
  readonly gridSize: number;     // 2, 3, 4, or 5
  readonly phase: GamePhase;
  readonly activeFace: FaceId;
  readonly focusScreenRow: number;
  readonly focusScreenCol: number;
  readonly focusedCardId: string;
  readonly orientationMatrix: Mat3; // frozen 9-element 3x3 integer basis
  readonly cards: readonly CardState[];
  readonly foundPairs: number;
  readonly totalPairs: number;
  readonly moves: number;
  readonly elapsedMs: number;
}
```

### Domain Events (`src/core/types.ts`) & Pluggable Renderer Interface (`src/renderer/gameRenderer.ts`)
```ts
export type GameEvent =
  | { readonly type: 'board_reset'; readonly snapshot: GameSnapshot }
  | { readonly type: 'focus_moved'; readonly snapshot: GameSnapshot }
  | { readonly type: 'cube_rotated'; readonly direction: Direction; readonly snapshot: GameSnapshot }
  | { readonly type: 'card_opened'; readonly cardId: string; readonly snapshot: GameSnapshot }
  | { readonly type: 'pair_matched'; readonly cardIds: readonly [string, string]; readonly snapshot: GameSnapshot }
  | {
      readonly type: 'pair_mismatched';
      readonly cardIds: readonly [string, string];
      readonly previewMs: number;
      readonly closeDurationMs: number;
      readonly snapshot: GameSnapshot;
    }
  | { readonly type: 'cards_closed'; readonly cardIds: readonly [string, string]; readonly snapshot: GameSnapshot }
  | { readonly type: 'paused'; readonly snapshot: GameSnapshot }
  | { readonly type: 'resumed'; readonly snapshot: GameSnapshot }
  | { readonly type: 'game_won'; readonly snapshot: GameSnapshot };

export interface RendererInteractionCallbacks {
  readonly onCardHover?: (cardId: string) => void;
  readonly onCardActivate?: (cardId: string) => void;
  readonly onCubeRotate?: (direction: Direction) => void;
  readonly onPointerInteract?: () => void;
}

export interface GameRenderer {
  readonly id: 'css3d' | 'canvas' | 'webgl';
  mount(
    container: HTMLElement,
    initial: GameSnapshot,
    callbacks?: RendererInteractionCallbacks,
  ): void;
  onEvent(event: GameEvent): void;
  resize(width: number, height: number): void;
  destroy(): void;
}
```

---

## 5. Timing & Concurrency Guarantees

- **Mismatch Close Timing:** `450ms` recognition preview hold (`DEFAULT_MISMATCH_PREVIEW_MS`) followed by a `500ms` animated flip-close (`DEFAULT_MISMATCH_CLOSE_DURATION_MS`, per [GAMEPLAY_SPEC.md](./GAMEPLAY_SPEC.md)).
- **No Stale Timers:** Every pending mismatch timer is tracked by an incrementing `sessionId` and cleared immediately on `restart()` or `setDifficulty()`, preventing stale-timer races.
- **Pause Behavior:** Opening the `Back` Menu pauses the elapsed timer and suspends cube input while preserving the exact board state.

---

## 6. Code Quality & Testing Standards

- **Strict TypeScript:** `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`, `noImplicitOverride: true`, `noUnusedLocals: true`, `noUnusedParameters: true`, `noFallthroughCasesInSwitch: true`.
- **Unit Testing (Vitest):**
  - 100% coverage of `cubeMath.ts` (all 24 orientations, full 4-step loops return to exact start face & cell, every edge crossing).
  - Full state-machine tests for `gameEngine.ts` (Fisher–Yates uniqueness, all 4 presets, cross-wall matching, mismatch lock & close, mid-turn restart, pause/resume, win condition).
  - Focus routing tests for `focusManager.ts` (Start ↔ Cube ↔ Menu ↔ Gallery / Contacts / Exit ↔ Win transitions).
- **Clean Commits & Modularity:** Keep modules cohesive with clear boundaries, pure functions preferred, explicit types at every module boundary.

---

## 7. Renderer Evaluation Decision

- **Decision:** Keep and polish **`Css3DRenderer`** (Option A) for v1 release.
- **Direct Rotation API:** Alongside edge-crossing D-pad navigation (`GameEngine.moveFocus`), `GameEngine.rotateCube(direction)` rotates the cube 90° directly for touch swipes, mouse drags, and on-screen rotation arrows while respecting pause and mismatch-lock phases.
- **Rationale:** Live evaluation of the 6-walled memory cube confirmed crisp vector legibility, smooth gimbal-lock-free quaternion SLERP rotations, **0 runtime third-party dependencies**, **~53 kB gzipped** modern code transfer (`~62 kB` legacy Chromium 53+ including polyfills; `~129–139 kB` including static media), and maximum compatibility across older Chromium 53+ Smart TV browsers as well as desktop and mobile browsers.
- **Future Extensibility:** `GameRenderer` (`src/renderer/gameRenderer.ts`) and `stageLayout.ts` remain cleanly decoupled from `core/`, `input/`, and `ui/`, preserving the option to plug in a `Canvas2DRenderer` or `WebGLRenderer` in a future version without modifying game, remote, or HUD logic.
