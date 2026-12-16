import type { DifficultyId } from './presets';

export type FaceId = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';
export type Direction = 'up' | 'down' | 'left' | 'right';
export type GamePhase = 'ready' | 'playing' | 'resolving_mismatch' | 'paused' | 'won';
export type CardVisibility = 'closed' | 'open' | 'matched';

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * Row-major 3x3 integer rotation matrix representing one of the 24 exact
 * right-handed orientations of the cube (entries in {-1, 0, 1}).
 */
export type Mat3 = readonly [
  number, number, number,
  number, number, number,
  number, number, number,
];

export interface Quaternion {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
}

export interface CardState {
  readonly id: string;
  readonly face: FaceId;
  readonly localRow: number;
  readonly localCol: number;
  readonly figureId: number;
  readonly visibility: CardVisibility;
}

export interface GameSnapshot {
  readonly difficulty: DifficultyId;
  readonly gridSize: number;
  readonly phase: GamePhase;
  readonly activeFace: FaceId;
  readonly focusScreenRow: number;
  readonly focusScreenCol: number;
  readonly focusedCardId: string;
  readonly orientationMatrix: Mat3;
  readonly cards: readonly CardState[];
  readonly foundPairs: number;
  readonly totalPairs: number;
  readonly moves: number;
  readonly elapsedMs: number;
}

export type GameEvent =
  | { readonly type: 'board_reset'; readonly snapshot: GameSnapshot }
  | { readonly type: 'focus_moved'; readonly snapshot: GameSnapshot }
  | {
      readonly type: 'cube_rotated';
      readonly direction: Direction;
      readonly snapshot: GameSnapshot;
    }
  | { readonly type: 'card_opened'; readonly cardId: string; readonly snapshot: GameSnapshot }
  | {
      readonly type: 'pair_matched';
      readonly cardIds: readonly [string, string];
      readonly snapshot: GameSnapshot;
    }
  | {
      readonly type: 'pair_mismatched';
      readonly cardIds: readonly [string, string];
      readonly previewMs: number;
      readonly closeDurationMs: number;
      readonly snapshot: GameSnapshot;
    }
  | {
      readonly type: 'cards_closed';
      readonly cardIds: readonly [string, string];
      readonly snapshot: GameSnapshot;
    }
  | { readonly type: 'paused'; readonly snapshot: GameSnapshot }
  | { readonly type: 'resumed'; readonly snapshot: GameSnapshot }
  | { readonly type: 'game_won'; readonly snapshot: GameSnapshot };

export interface BestRecord {
  readonly bestTimeMs: number;
  readonly fewestMoves: number;
}

export interface PersistedSettings {
  readonly difficulty: DifficultyId;
  readonly soundEnabled: boolean;
}
