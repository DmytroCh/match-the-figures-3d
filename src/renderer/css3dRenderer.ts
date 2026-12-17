import { getFigureById } from '../assets/figureCatalog';
import {
  ALL_FACES,
  computeFocusTilt,
  getFaceIconRotationDeg,
  mat3ToQuaternion,
  quaternionToCssMatrix3d,
  slerpQuaternion,
} from '../core/cubeMath';
import type {
  CardState,
  Direction,
  FaceId,
  GameEvent,
  GameSnapshot,
  Quaternion,
} from '../core/types';
import type { GameRenderer, RendererInteractionCallbacks } from './gameRenderer';

const CUBE_ROTATION_DURATION_MS = 280;
const MIN_CUBE_SIZE_PX = 140;
const MAX_CUBE_SIZE_PX = 540;
const COMPACT_STAGE_WIDTH_PX = 780;
const COMPACT_STAGE_HEIGHT_PX = 360;
const DESKTOP_ARROW_BTN_PX = 44;
const COMPACT_ARROW_BTN_PX = 38;
const TILT_OVERHANG_RATIO = 0.115;
const FOCUS_TILT_MAX_DEG = 12;
const DEFAULT_SWIPE_THRESHOLD_PX = 30;
const TOUCH_MOUSE_GUARD_MS = 600;
const DRAG_CLICK_SUPPRESS_MS = 350;

export const MIN_SUPPORT_CARD_WIDTH_PX = 168;
const MAX_SUPPORT_CARD_WIDTH_720_PX = 224;
const MAX_SUPPORT_CARD_WIDTH_1080_PX = 264;
const SUPPORT_STAGE_GAP_PX = 16;

export interface CubeLayout {
  readonly cubeSizePx: number;
  readonly arrowBtnSizePx: number;
  readonly arrowOffsetPx: number;
}

export interface SupportLayout {
  readonly placement: 'side' | 'hud';
  readonly cardWidthPx: number;
}

/**
 * Curved 3D orbital roll-arrow SVGs that visually communicate turning the 3D cube
 * to an adjacent wall rather than stepping within the same flat face.
 */
const ROTATE_ICON_SVG: Readonly<Record<Direction, string>> = {
  right:
    '<svg viewBox="0 0 28 28" aria-hidden="true" focusable="false">' +
    '<path d="M 7 10 C 11 6, 17 6, 21 10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity="0.38"/>' +
    '<path d="M 6 15 C 10 21, 18 21, 22 15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>' +
    '<polyline points="17.5 14 22.5 14.5 20.5 19.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>',
  left:
    '<svg viewBox="0 0 28 28" aria-hidden="true" focusable="false">' +
    '<path d="M 21 10 C 17 6, 11 6, 7 10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity="0.38"/>' +
    '<path d="M 22 15 C 18 21, 10 21, 6 15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>' +
    '<polyline points="10.5 14 5.5 14.5 7.5 19.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>',
  up:
    '<svg viewBox="0 0 28 28" aria-hidden="true" focusable="false">' +
    '<path d="M 18 7 C 22 11, 22 17, 18 21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity="0.38"/>' +
    '<path d="M 13 22 C 7 18, 7 10, 13 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>' +
    '<polyline points="8.5 7.5 13.5 5.5 14 10.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>',
  down:
    '<svg viewBox="0 0 28 28" aria-hidden="true" focusable="false">' +
    '<path d="M 18 21 C 22 17, 22 11, 18 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity="0.38"/>' +
    '<path d="M 13 6 C 7 10, 7 18, 13 22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>' +
    '<polyline points="8.5 20.5 13.5 22.5 14 17.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>',
};

const ROTATE_CONTROLS: ReadonlyArray<{
  readonly direction: Direction;
  readonly label: string;
}> = [
  { direction: 'up', label: 'Rotate cube to top wall' },
  { direction: 'down', label: 'Rotate cube to bottom wall' },
  { direction: 'left', label: 'Rotate cube to left wall' },
  { direction: 'right', label: 'Rotate cube to right wall' },
];

/**
 * Maps a touch swipe or mouse drag vector (dx, dy) into the adjacent wall
 * that rolls into view (physical cube rolling direction).
 */
export function classifySwipeDirection(
  dx: number,
  dy: number,
  thresholdPx = DEFAULT_SWIPE_THRESHOLD_PX,
): Direction | null {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX < thresholdPx && absY < thresholdPx) {
    return null;
  }
  if (absX >= absY) {
    return dx < 0 ? 'right' : 'left';
  }
  return dy < 0 ? 'down' : 'up';
}

/**
 * Solves cube size and rotation-arrow offsets so the tilted 3D cube (~11.5%
 * perspective overhang at 12 deg) and all 4 rotation buttons always fit strictly
 * inside the stage without overlapping the cube, HUD, or bottom legend.
 */
export function computeCubeLayout(width: number, height: number): CubeLayout {
  const safeW = Math.max(240, width);
  const safeH = Math.max(200, height);
  const minDim = Math.min(safeW, safeH);
  const isCompact = safeW < COMPACT_STAGE_WIDTH_PX || safeH < COMPACT_STAGE_HEIGHT_PX;
  const arrowBtnSizePx = isCompact ? COMPACT_ARROW_BTN_PX : DESKTOP_ARROW_BTN_PX;
  const edgeMarginPx = isCompact ? 6 : 10;
  const minTiltGapPx = isCompact ? 12 : 16;

  const rawCube = Math.floor(
    (minDim - 2 * (arrowBtnSizePx + edgeMarginPx)) / (1 + 2 * TILT_OVERHANG_RATIO),
  );
  let cubeSizePx = Math.max(MIN_CUBE_SIZE_PX, Math.min(MAX_CUBE_SIZE_PX, rawCube));
  let tiltGapPx = Math.max(minTiltGapPx, Math.ceil(cubeSizePx * TILT_OVERHANG_RATIO));
  let arrowOffsetPx = arrowBtnSizePx + tiltGapPx;

  const overflow = cubeSizePx + 2 * arrowOffsetPx - (minDim - 2 * edgeMarginPx);
  if (overflow > 0) {
    cubeSizePx = Math.max(MIN_CUBE_SIZE_PX, cubeSizePx - overflow);
    tiltGapPx = Math.max(minTiltGapPx, Math.ceil(cubeSizePx * TILT_OVERHANG_RATIO));
    arrowOffsetPx = arrowBtnSizePx + tiltGapPx;
  }

  return { cubeSizePx, arrowBtnSizePx, arrowOffsetPx };
}

/**
 * Determines whether the Support QR card fits cleanly beside the cube + left
 * rotation arrow without dropping below MIN_SUPPORT_CARD_WIDTH_PX; otherwise
 * moves support into the top HUD as an expandable Buy Me a Coffee button.
 */
export function computeSupportLayout(
  stageWidth: number,
  cubeSizePx: number,
  arrowOffsetPx: number,
): SupportLayout {
  const maxWidth =
    stageWidth >= 1400 ? MAX_SUPPORT_CARD_WIDTH_1080_PX : MAX_SUPPORT_CARD_WIDTH_720_PX;
  const leftSpace = Math.floor(
    stageWidth / 2 - (cubeSizePx / 2 + arrowOffsetPx) - SUPPORT_STAGE_GAP_PX,
  );
  if (leftSpace < MIN_SUPPORT_CARD_WIDTH_PX) {
    return { placement: 'hud', cardWidthPx: 0 };
  }
  return {
    placement: 'side',
    cardWidthPx: Math.min(maxWidth, leftSpace),
  };
}

interface CardDomRefs {
  readonly root: HTMLDivElement;
  readonly inner: HTMLDivElement;
}

function easeOutCubic(t: number): number {
  const inv = 1 - t;
  return 1 - inv * inv * inv;
}

function getFaceTransform(face: FaceId, halfSize: number): string {
  const z = `${String(halfSize)}px`;
  switch (face) {
    case 'front':
      return `translateZ(${z})`;
    case 'back':
      return `rotateY(180deg) translateZ(${z})`;
    case 'right':
      return `rotateY(90deg) translateZ(${z})`;
    case 'left':
      return `rotateY(-90deg) translateZ(${z})`;
    case 'top':
      return `rotateX(90deg) translateZ(${z})`;
    case 'bottom':
      return `rotateX(-90deg) translateZ(${z})`;
  }
}

/**
 * CSS 3D 6-Walled Rubik's Memory Cube Renderer (v1 default).
 *
 * - Uses exact quaternion SLERP + matrix3d(...) for gimbal-lock-free cube turns.
 * - Uses Chromium 53+ safe CSS (percentage cell positioning, no grid/flex-gap/aspect-ratio).
 * - Preserves crisp 1:1 front wall scaling by pulling the camera back by half cube size.
 */
export class Css3DRenderer implements GameRenderer {
  public readonly id = 'css3d' as const;

  private container: HTMLElement | null = null;
  private callbacks: RendererInteractionCallbacks = {};

  private frameEl: HTMLDivElement | null = null;
  private sceneEl: HTMLDivElement | null = null;
  private cameraEl: HTMLDivElement | null = null;
  private tiltEl: HTMLDivElement | null = null;
  private pivotEl: HTMLDivElement | null = null;
  private faceEls = new Map<FaceId, HTMLDivElement>();
  private coreFaceEls = new Map<FaceId, HTMLDivElement>();
  private cardRefs = new Map<string, CardDomRefs>();

  private cubeSizePx = 400;

  private currentQuat: Quaternion = { x: 0, y: 0, z: 0, w: 1 };
  private animFromQuat: Quaternion = { x: 0, y: 0, z: 0, w: 1 };
  private animToQuat: Quaternion = { x: 0, y: 0, z: 0, w: 1 };
  private animStartMs: number | null = null;
  private rafHandle: number | null = null;

  private mismatchPreviewTimer: ReturnType<typeof setTimeout> | null = null;
  private mismatchClosingIds: readonly [string, string] | null = null;
  private focusedCardId: string | null = null;

  private touchStartPoint: { readonly x: number; readonly y: number } | null = null;
  private mouseStartPoint: { readonly x: number; readonly y: number } | null = null;
  private lastTouchTimeMs = -Infinity;
  private suppressClickUntilMs = -Infinity;
  private detachStageListeners: (() => void) | null = null;

  public mount(
    container: HTMLElement,
    initial: GameSnapshot,
    callbacks: RendererInteractionCallbacks = {},
  ): void {
    this.destroy();
    this.container = container;
    this.callbacks = callbacks;

    const scene = document.createElement('div');
    scene.className = 'cube-scene';

    const camera = document.createElement('div');
    camera.className = 'cube-camera';

    const tilt = document.createElement('div');
    tilt.className = 'cube-tilt';

    const pivot = document.createElement('div');
    pivot.className = 'cube-pivot';

    // Watertight dark inner core seals rounded outer cube-face corners so nothing peeks inside
    for (const face of ALL_FACES) {
      const coreEl = document.createElement('div');
      coreEl.className = 'cube-core-face';
      pivot.appendChild(coreEl);
      this.coreFaceEls.set(face, coreEl);
    }

    for (const face of ALL_FACES) {
      const faceEl = document.createElement('div');
      faceEl.className = `cube-face cube-face--${face}`;
      faceEl.setAttribute('data-face', face);
      pivot.appendChild(faceEl);
      this.faceEls.set(face, faceEl);
    }

    const frame = document.createElement('div');
    frame.className = 'cube-frame';

    tilt.appendChild(pivot);
    camera.appendChild(tilt);
    scene.appendChild(camera);
    frame.appendChild(scene);

    for (const control of ROTATE_CONTROLS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `cube-rotate-btn cube-rotate-btn--${control.direction}`;
      btn.setAttribute('data-rotate-dir', control.direction);
      btn.setAttribute('aria-label', control.label);
      btn.setAttribute('tabindex', '-1');
      btn.innerHTML = ROTATE_ICON_SVG[control.direction];

      const dir = control.direction;
      btn.addEventListener('click', (event) => {
        if (event && typeof event.stopPropagation === 'function') {
          event.stopPropagation();
        }
        this.callbacks.onPointerInteract?.();
        this.callbacks.onCubeRotate?.(dir);
      });

      frame.appendChild(btn);
    }

    container.innerHTML = '';
    container.appendChild(frame);

    this.frameEl = frame;
    this.sceneEl = scene;
    this.cameraEl = camera;
    this.tiltEl = tilt;
    this.pivotEl = pivot;

    this.attachStageGestureListeners(container);
    this.resize(container.clientWidth || 1280, container.clientHeight || 720);
    this.rebuildBoard(initial);
  }

  public onEvent(event: GameEvent): void {
    if (!this.pivotEl) {
      return;
    }

    switch (event.type) {
      case 'board_reset':
        this.clearMismatchState();
        this.rebuildBoard(event.snapshot);
        break;
      case 'focus_moved':
        this.updateFocus(event.snapshot.focusedCardId);
        this.updateFocusParallax(event.snapshot);
        break;
      case 'cube_rotated':
        this.updateActiveFaceMarker(event.snapshot);
        this.updateFocus(event.snapshot.focusedCardId);
        this.updateFocusParallax(event.snapshot);
        this.animateRotationTo(mat3ToQuaternion(event.snapshot.orientationMatrix));
        break;
      case 'card_opened':
        this.syncCardStatesByIds(event.snapshot.cards, [event.cardId]);
        break;
      case 'pair_matched':
        this.syncCardStatesByIds(event.snapshot.cards, event.cardIds);
        this.triggerMatchPulse(event.cardIds);
        break;
      case 'pair_mismatched':
        this.syncCardStatesByIds(event.snapshot.cards, event.cardIds);
        this.startMismatchAnimation(
          event.cardIds,
          event.previewMs,
          event.closeDurationMs,
        );
        break;
      case 'cards_closed':
        this.clearMismatchState();
        this.syncCardStatesByIds(event.snapshot.cards, event.cardIds);
        break;
      case 'game_won':
      case 'paused':
      case 'resumed':
        break;
    }
  }

  public resize(width: number, height: number): void {
    if (!this.sceneEl || !this.cameraEl || !this.pivotEl) {
      return;
    }

    const layout = computeCubeLayout(width, height);
    this.cubeSizePx = layout.cubeSizePx;

    if (this.frameEl) {
      const btnHalf = Math.round(layout.arrowBtnSizePx / 2);
      this.frameEl.style.setProperty?.(
        '--cube-btn-size',
        `${String(layout.arrowBtnSizePx)}px`,
      );
      this.frameEl.style.setProperty?.('--cube-btn-half', `-${String(btnHalf)}px`);
      this.frameEl.style.setProperty?.(
        '--cube-btn-offset',
        `-${String(layout.arrowOffsetPx)}px`,
      );
    }

    const sizePx = `${String(this.cubeSizePx)}px`;
    const half = this.cubeSizePx / 2;

    this.sceneEl.style.width = sizePx;
    this.sceneEl.style.height = sizePx;
    this.sceneEl.style.perspective = `${String(Math.round(this.cubeSizePx * 3.1))}px`;

    this.pivotEl.style.width = sizePx;
    this.pivotEl.style.height = sizePx;

    const coreSizePx = `${String(this.cubeSizePx - 4)}px`;
    const coreHalf = (this.cubeSizePx - 4) / 2;
    for (const [face, coreEl] of this.coreFaceEls.entries()) {
      coreEl.style.width = coreSizePx;
      coreEl.style.height = coreSizePx;
      coreEl.style.transform = getFaceTransform(face, coreHalf);
    }

    for (const [face, faceEl] of this.faceEls.entries()) {
      faceEl.style.width = sizePx;
      faceEl.style.height = sizePx;
      faceEl.style.transform = getFaceTransform(face, half);
    }

    this.applyCameraDepth(0);
  }

  public destroy(): void {
    this.cancelRotationAnimation();
    this.clearMismatchState();
    this.detachStageListeners?.();
    this.detachStageListeners = null;
    this.touchStartPoint = null;
    this.mouseStartPoint = null;
    this.faceEls.clear();
    this.coreFaceEls.clear();
    this.cardRefs.clear();
    this.focusedCardId = null;

    if (this.container) {
      this.container.innerHTML = '';
    }
    this.container = null;
    this.frameEl = null;
    this.sceneEl = null;
    this.cameraEl = null;
    this.tiltEl = null;
    this.pivotEl = null;
  }

  private rebuildBoard(snapshot: GameSnapshot): void {
    this.cancelRotationAnimation();
    this.cardRefs.clear();
    // Reset cached focus ID so the newly built DOM card always receives `.is-focused`
    this.focusedCardId = null;

    for (const faceEl of this.faceEls.values()) {
      faceEl.innerHTML = '';
      faceEl.setAttribute('data-grid-size', String(snapshot.gridSize));
    }

    const cellPct = 100 / snapshot.gridSize;

    for (const card of snapshot.cards) {
      const faceEl = this.faceEls.get(card.face);
      if (!faceEl) {
        continue;
      }

      const cardEl = document.createElement('div');
      cardEl.className = 'cube-card';
      cardEl.setAttribute('data-card-id', card.id);
      cardEl.style.width = `${cellPct.toFixed(4)}%`;
      cardEl.style.height = `${cellPct.toFixed(4)}%`;
      cardEl.style.left = `${(card.localCol * cellPct).toFixed(4)}%`;
      cardEl.style.top = `${(card.localRow * cellPct).toFixed(4)}%`;

      const innerEl = document.createElement('div');
      innerEl.className = 'card-inner';

      // Closed tile cover
      const coverEl = document.createElement('div');
      coverEl.className = 'card-side card-cover';
      const emblemEl = document.createElement('span');
      emblemEl.className = 'card-cover-mark';
      coverEl.appendChild(emblemEl);

      // Revealed figure side
      const figureEl = document.createElement('div');
      figureEl.className = 'card-side card-figure';
      const figure = getFigureById(card.figureId);
      figureEl.innerHTML = figure.svgMarkup;
      figureEl.setAttribute('aria-label', figure.name);

      innerEl.appendChild(coverEl);
      innerEl.appendChild(figureEl);
      cardEl.appendChild(innerEl);

      // Optional pointer support for desktop / mobile / LG Magic Remote without breaking D-pad
      const cardId = card.id;
      cardEl.addEventListener('mouseenter', () => {
        if (Date.now() - this.lastTouchTimeMs < TOUCH_MOUSE_GUARD_MS) {
          return;
        }
        this.callbacks.onCardHover?.(cardId);
      });
      cardEl.addEventListener('click', () => {
        if (Date.now() < this.suppressClickUntilMs) {
          return;
        }
        this.callbacks.onCardActivate?.(cardId);
      });

      faceEl.appendChild(cardEl);
      this.cardRefs.set(cardId, { root: cardEl, inner: innerEl });
    }

    this.currentQuat = mat3ToQuaternion(snapshot.orientationMatrix);
    this.applyPivotTransform(this.currentQuat);
    this.applyCameraDepth(0);
    this.updateActiveFaceMarker(snapshot);
    this.syncAllCardStates(snapshot.cards);
    this.updateFocus(snapshot.focusedCardId);
    this.updateFocusParallax(snapshot);
  }

  private syncAllCardStates(cards: readonly CardState[]): void {
    for (const card of cards) {
      this.syncCardState(card);
    }
  }

  private syncCardStatesByIds(
    cards: readonly CardState[],
    ids: readonly string[],
  ): void {
    let remaining = ids.length;
    for (const card of cards) {
      if (ids.indexOf(card.id) !== -1) {
        this.syncCardState(card);
        remaining -= 1;
        if (remaining === 0) {
          break;
        }
      }
    }
  }

  private syncCardState(card: CardState): void {
    const refs = this.cardRefs.get(card.id);
    if (!refs) {
      return;
    }

    const isRevealed = card.visibility === 'open' || card.visibility === 'matched';
    const isMatched = card.visibility === 'matched';

    // Do not overwrite an active visual mismatch close animation prematurely
    const isClosingMismatch =
      this.mismatchClosingIds !== null &&
      (this.mismatchClosingIds[0] === card.id ||
        this.mismatchClosingIds[1] === card.id);

    if (!isClosingMismatch) {
      refs.root.classList.toggle('is-open', isRevealed);
    }
    refs.root.classList.toggle('is-matched', isMatched);
  }

  private updateFocus(nextFocusedId: string): void {
    if (this.focusedCardId === nextFocusedId) {
      return;
    }

    if (this.focusedCardId) {
      this.cardRefs.get(this.focusedCardId)?.root.classList.remove('is-focused');
    }

    this.focusedCardId = nextFocusedId;
    this.cardRefs.get(nextFocusedId)?.root.classList.add('is-focused');
  }

  private updateActiveFaceMarker(snapshot: GameSnapshot): void {
    const iconRotation = getFaceIconRotationDeg(
      snapshot.orientationMatrix,
      snapshot.activeFace,
    );
    for (const [face, faceEl] of this.faceEls.entries()) {
      const isActive = face === snapshot.activeFace;
      faceEl.classList.toggle('is-active-face', isActive);
      if (isActive) {
        faceEl.setAttribute('data-icon-rotation', String(iconRotation));
      }
    }
  }

  private triggerMatchPulse(cardIds: readonly [string, string]): void {
    for (const id of cardIds) {
      const refs = this.cardRefs.get(id);
      if (!refs) {
        continue;
      }
      refs.root.classList.remove('is-match-pulse');
      // Force reflow so rapid consecutive pulses replay cleanly
      void refs.root.offsetWidth;
      refs.root.classList.add('is-match-pulse');
    }
  }

  private startMismatchAnimation(
    cardIds: readonly [string, string],
    previewMs: number,
    closeDurationMs: number,
  ): void {
    this.clearMismatchState();

    for (const id of cardIds) {
      this.cardRefs.get(id)?.root.classList.add('is-mismatch');
    }

    this.mismatchPreviewTimer = setTimeout(() => {
      this.mismatchPreviewTimer = null;
      this.mismatchClosingIds = cardIds;

      for (const id of cardIds) {
        const refs = this.cardRefs.get(id);
        if (!refs) {
          continue;
        }
        refs.inner.style.transitionDuration = `${String(closeDurationMs)}ms`;
        refs.root.classList.remove('is-open');
      }
    }, Math.max(0, previewMs));
  }

  private clearMismatchState(): void {
    if (this.mismatchPreviewTimer !== null) {
      clearTimeout(this.mismatchPreviewTimer);
      this.mismatchPreviewTimer = null;
    }

    this.mismatchClosingIds = null;

    for (const refs of this.cardRefs.values()) {
      refs.root.classList.remove('is-mismatch');
      refs.inner.style.transitionDuration = '';
    }
  }

  private animateRotationTo(targetQuat: Quaternion): void {
    this.cancelRotationAnimation();

    this.animFromQuat = this.currentQuat;
    this.animToQuat = targetQuat;
    this.animStartMs = null;

    const step = (timestamp: number): void => {
      if (this.animStartMs === null) {
        this.animStartMs = timestamp;
      }
      const rawT = Math.min(1, (timestamp - this.animStartMs) / CUBE_ROTATION_DURATION_MS);
      const easedT = easeOutCubic(rawT);

      this.currentQuat = slerpQuaternion(this.animFromQuat, this.animToQuat, easedT);
      this.applyPivotTransform(this.currentQuat);

      // Subtle depth pullback mid-turn so rotating cube corners never clip
      const pull = Math.sin(Math.PI * rawT) * Math.round(this.cubeSizePx * 0.14);
      this.applyCameraDepth(pull);

      if (rawT < 1) {
        this.rafHandle = window.requestAnimationFrame(step);
      } else {
        this.currentQuat = this.animToQuat;
        this.applyPivotTransform(this.currentQuat);
        this.applyCameraDepth(0);
        this.rafHandle = null;
      }
    };

    this.rafHandle = window.requestAnimationFrame(step);
  }

  private cancelRotationAnimation(): void {
    if (this.rafHandle !== null) {
      window.cancelAnimationFrame(this.rafHandle);
      this.rafHandle = null;
    }
    this.animStartMs = null;
  }

  private applyPivotTransform(q: Quaternion): void {
    if (this.pivotEl) {
      this.pivotEl.style.transform = quaternionToCssMatrix3d(q);
    }
  }

  private applyCameraDepth(extraPullPx: number): void {
    if (this.cameraEl) {
      const baseZ = -(this.cubeSizePx / 2 + extraPullPx);
      this.cameraEl.style.transform = `translateZ(${baseZ.toFixed(2)}px)`;
    }
  }

  /**
   * Symmetric 3D preview tilt angled toward the adjacent wall the selector is approaching.
   */
  private updateFocusParallax(snapshot: GameSnapshot): void {
    if (!this.tiltEl) {
      return;
    }
    const { rotateX, rotateY } = computeFocusTilt(
      snapshot.focusScreenRow,
      snapshot.focusScreenCol,
      snapshot.gridSize,
      FOCUS_TILT_MAX_DEG,
    );
    this.tiltEl.style.transform = `rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg)`;
  }

  private attachStageGestureListeners(container: HTMLElement): void {
    const onTouchStart = (event: TouchEvent): void => {
      const touch = event.touches?.[0];
      if (!touch) {
        return;
      }
      this.lastTouchTimeMs = Date.now();
      this.touchStartPoint = { x: touch.clientX, y: touch.clientY };
      this.callbacks.onPointerInteract?.();
    };

    const onTouchEnd = (event: TouchEvent): void => {
      this.lastTouchTimeMs = Date.now();
      const start = this.touchStartPoint;
      this.touchStartPoint = null;
      const touch = event.changedTouches?.[0];
      if (!start || !touch) {
        return;
      }
      const dir = classifySwipeDirection(touch.clientX - start.x, touch.clientY - start.y);
      if (dir) {
        this.suppressClickUntilMs = Date.now() + DRAG_CLICK_SUPPRESS_MS;
        this.callbacks.onCubeRotate?.(dir);
      }
    };

    const onTouchCancel = (): void => {
      this.touchStartPoint = null;
    };

    const onMouseDown = (event: MouseEvent): void => {
      if (Date.now() - this.lastTouchTimeMs < TOUCH_MOUSE_GUARD_MS) {
        return;
      }
      if (typeof event.button === 'number' && event.button !== 0) {
        return;
      }
      this.mouseStartPoint = { x: event.clientX, y: event.clientY };
      this.callbacks.onPointerInteract?.();
    };

    const onMouseUp = (event: MouseEvent): void => {
      const start = this.mouseStartPoint;
      this.mouseStartPoint = null;
      if (!start) {
        return;
      }
      const dir = classifySwipeDirection(event.clientX - start.x, event.clientY - start.y);
      if (dir) {
        this.suppressClickUntilMs = Date.now() + DRAG_CLICK_SUPPRESS_MS;
        this.callbacks.onCubeRotate?.(dir);
      }
    };

    const onMouseLeave = (): void => {
      this.mouseStartPoint = null;
    };

    container.addEventListener('touchstart', onTouchStart);
    container.addEventListener('touchend', onTouchEnd);
    container.addEventListener('touchcancel', onTouchCancel);
    container.addEventListener('mousedown', onMouseDown);
    container.addEventListener('mouseup', onMouseUp);
    container.addEventListener('mouseleave', onMouseLeave);

    this.detachStageListeners = () => {
      container.removeEventListener('touchstart', onTouchStart);
      container.removeEventListener('touchend', onTouchEnd);
      container.removeEventListener('touchcancel', onTouchCancel);
      container.removeEventListener('mousedown', onMouseDown);
      container.removeEventListener('mouseup', onMouseUp);
      container.removeEventListener('mouseleave', onMouseLeave);
    };
  }
}
