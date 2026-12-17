import type { Direction, GameEvent, GameSnapshot } from '../core/types';

export type RendererKind = 'css3d' | 'canvas' | 'webgl';

export interface RendererInteractionCallbacks {
  readonly onCardHover?: (cardId: string) => void;
  readonly onCardActivate?: (cardId: string) => void;
  readonly onCubeRotate?: (direction: Direction) => void;
  readonly onPointerInteract?: () => void;
}

/**
 * Pluggable rendering contract.
 * Keeps game logic and TV remote navigation 100% independent of CSS 3D, Canvas, or WebGL.
 */
export interface GameRenderer {
  readonly id: RendererKind;
  mount(
    container: HTMLElement,
    initial: GameSnapshot,
    callbacks?: RendererInteractionCallbacks,
  ): void;
  onEvent(event: GameEvent): void;
  resize(width: number, height: number): void;
  destroy(): void;
}
