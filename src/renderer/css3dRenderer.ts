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
  FaceId,
  GameEvent,
  GameSnapshot,
  Quaternion,
} from '../core/types';
import type { GameRenderer, RendererInteractionCallbacks } from './gameRenderer';

const CUBE_ROTATION_DURATION_MS = 280;
const MIN_CUBE_SIZE_PX = 260;
const MAX_CUBE_SIZE_PX = 540;
const FOCUS_TILT_MAX_DEG = 12;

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

    tilt.appendChild(pivot);
    camera.appendChild(tilt);
    scene.appendChild(camera);
    container.innerHTML = '';
    container.appendChild(scene);

    this.sceneEl = scene;
    this.cameraEl = camera;
    this.tiltEl = tilt;
    this.pivotEl = pivot;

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

    const safeW = Math.max(320, width);
    const safeH = Math.max(240, height);
    const computed = Math.floor(Math.min(safeW * 0.62, safeH * 0.72));
    this.cubeSizePx = Math.max(MIN_CUBE_SIZE_PX, Math.min(MAX_CUBE_SIZE_PX, computed));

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
    this.faceEls.clear();
    this.coreFaceEls.clear();
    this.cardRefs.clear();
    this.focusedCardId = null;

    if (this.container) {
      this.container.innerHTML = '';
    }
    this.container = null;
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

      // Optional pointer support for desktop / LG Magic Remote without breaking D-pad
      const cardId = card.id;
      cardEl.addEventListener('mouseenter', () => {
        this.callbacks.onCardHover?.(cardId);
      });
      cardEl.addEventListener('click', () => {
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
}
