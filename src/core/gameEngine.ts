import {
  ALL_FACES,
  IDENTITY_MAT3,
  getActiveFace,
  localToScreenCoord,
  makeCardId,
  rotateOrientation,
  screenToLocalCoord,
} from './cubeMath';
import {
  DEFAULT_DIFFICULTY,
  TOTAL_UNIQUE_FIGURES,
  getDifficultyPreset,
  type DifficultyId,
} from './presets';
import { fisherYatesShuffle, type Rng } from './shuffle';
import type {
  CardState,
  CardVisibility,
  Direction,
  FaceId,
  GameEvent,
  GamePhase,
  GameSnapshot,
  Mat3,
} from './types';

export interface TimerScheduler {
  schedule(callback: () => void, delayMs: number): unknown;
  cancel(handle: unknown): void;
}

export interface GameEngineOptions {
  readonly difficulty?: DifficultyId;
  readonly rng?: Rng;
  readonly now?: () => number;
  readonly scheduler?: TimerScheduler;
  readonly mismatchPreviewMs?: number;
  readonly mismatchCloseDurationMs?: number;
}

export type GameEventListener = (event: GameEvent) => void;

const DEFAULT_MISMATCH_PREVIEW_MS = 450;
const DEFAULT_MISMATCH_CLOSE_DURATION_MS = 500;

const defaultScheduler: TimerScheduler = {
  schedule(callback: () => void, delayMs: number): ReturnType<typeof setTimeout> {
    return setTimeout(callback, delayMs);
  },
  cancel(handle: unknown): void {
    clearTimeout(handle as ReturnType<typeof setTimeout>);
  },
};

interface MutableCard {
  readonly id: string;
  readonly face: FaceId;
  readonly localRow: number;
  readonly localCol: number;
  readonly figureId: number;
  visibility: CardVisibility;
}

function monotonicNow(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

export class GameEngine {
  private readonly rng: Rng;
  private readonly now: () => number;
  private readonly scheduler: TimerScheduler;
  private readonly mismatchPreviewMs: number;
  private readonly mismatchCloseDurationMs: number;
  private readonly listeners = new Set<GameEventListener>();

  private difficulty: DifficultyId;
  private gridSize = 2;
  private totalPairs = 12;
  private phase: GamePhase = 'ready';
  private phaseBeforePause: 'ready' | 'playing' = 'ready';

  private orientation: Mat3 = IDENTITY_MAT3;
  private focusScreenRow = 0;
  private focusScreenCol = 0;

  private cards: MutableCard[] = [];
  private cardsById = new Map<string, MutableCard>();
  private openCardIds: string[] = [];

  private foundPairs = 0;
  private moves = 0;
  private accumulatedElapsedMs = 0;
  private timerStartMs: number | null = null;

  private sessionId = 0;
  private pendingMismatchHandle: unknown = null;
  private pendingMismatchIds: readonly [string, string] | null = null;

  public constructor(options: GameEngineOptions = {}) {
    this.difficulty = options.difficulty ?? DEFAULT_DIFFICULTY;
    this.rng = options.rng ?? Math.random;
    this.now = options.now ?? monotonicNow;
    this.scheduler = options.scheduler ?? defaultScheduler;
    this.mismatchPreviewMs = options.mismatchPreviewMs ?? DEFAULT_MISMATCH_PREVIEW_MS;
    this.mismatchCloseDurationMs =
      options.mismatchCloseDurationMs ?? DEFAULT_MISMATCH_CLOSE_DURATION_MS;

    this.initializeBoard(this.difficulty, false);
  }

  public getDifficulty(): DifficultyId {
    return this.difficulty;
  }

  public getPhase(): GamePhase {
    return this.phase;
  }

  public getElapsedMs(): number {
    return this.computeElapsedMs();
  }

  public getFocusedCardId(): string {
    const activeFace = getActiveFace(this.orientation);
    const localCoord = screenToLocalCoord(
      this.orientation,
      activeFace,
      this.gridSize,
      this.focusScreenRow,
      this.focusScreenCol,
    );
    return makeCardId(activeFace, localCoord.row, localCoord.col);
  }

  public subscribe(listener: GameEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getSnapshot(): GameSnapshot {
    const activeFace = getActiveFace(this.orientation);
    const localCoord = screenToLocalCoord(
      this.orientation,
      activeFace,
      this.gridSize,
      this.focusScreenRow,
      this.focusScreenCol,
    );
    const focusedCardId = makeCardId(activeFace, localCoord.row, localCoord.col);

    return {
      difficulty: this.difficulty,
      gridSize: this.gridSize,
      phase: this.phase,
      activeFace,
      focusScreenRow: this.focusScreenRow,
      focusScreenCol: this.focusScreenCol,
      focusedCardId,
      orientationMatrix: this.orientation,
      cards: this.cards.map(
        (card): CardState => ({
          id: card.id,
          face: card.face,
          localRow: card.localRow,
          localCol: card.localCol,
          figureId: card.figureId,
          visibility: card.visibility,
        }),
      ),
      foundPairs: this.foundPairs,
      totalPairs: this.totalPairs,
      moves: this.moves,
      elapsedMs: this.computeElapsedMs(),
    };
  }

  public moveFocus(direction: Direction): boolean {
    if (!this.isPlayablePhase()) {
      return false;
    }

    let nextRow = this.focusScreenRow;
    let nextCol = this.focusScreenCol;
    let rotated = false;

    switch (direction) {
      case 'left':
        if (nextCol > 0) {
          nextCol -= 1;
        } else {
          this.orientation = rotateOrientation(this.orientation, 'left');
          nextCol = this.gridSize - 1;
          rotated = true;
        }
        break;
      case 'right':
        if (nextCol < this.gridSize - 1) {
          nextCol += 1;
        } else {
          this.orientation = rotateOrientation(this.orientation, 'right');
          nextCol = 0;
          rotated = true;
        }
        break;
      case 'up':
        if (nextRow > 0) {
          nextRow -= 1;
        } else {
          this.orientation = rotateOrientation(this.orientation, 'up');
          nextRow = this.gridSize - 1;
          rotated = true;
        }
        break;
      case 'down':
        if (nextRow < this.gridSize - 1) {
          nextRow += 1;
        } else {
          this.orientation = rotateOrientation(this.orientation, 'down');
          nextRow = 0;
          rotated = true;
        }
        break;
    }

    this.focusScreenRow = nextRow;
    this.focusScreenCol = nextCol;

    const snapshot = this.getSnapshot();
    if (rotated) {
      this.emit({ type: 'cube_rotated', direction, snapshot });
    } else {
      this.emit({ type: 'focus_moved', snapshot });
    }
    return true;
  }

  public rotateCube(direction: Direction): boolean {
    if (!this.isPlayablePhase()) {
      return false;
    }

    this.orientation = rotateOrientation(this.orientation, direction);
    this.emit({ type: 'cube_rotated', direction, snapshot: this.getSnapshot() });
    return true;
  }

  public focusCardById(cardId: string): boolean {
    if (!this.isPlayablePhase()) {
      return false;
    }

    const card = this.cardsById.get(cardId);
    if (!card) {
      return false;
    }

    const activeFace = getActiveFace(this.orientation);
    if (card.face !== activeFace) {
      return false;
    }

    const screenCoord = localToScreenCoord(
      this.orientation,
      activeFace,
      this.gridSize,
      card.localRow,
      card.localCol,
    );

    if (
      screenCoord.row === this.focusScreenRow &&
      screenCoord.col === this.focusScreenCol
    ) {
      return false;
    }

    this.focusScreenRow = screenCoord.row;
    this.focusScreenCol = screenCoord.col;
    this.emit({ type: 'focus_moved', snapshot: this.getSnapshot() });
    return true;
  }

  public openFocusedCard(): boolean {
    if (!this.isPlayablePhase()) {
      return false;
    }

    const activeFace = getActiveFace(this.orientation);
    const localCoord = screenToLocalCoord(
      this.orientation,
      activeFace,
      this.gridSize,
      this.focusScreenRow,
      this.focusScreenCol,
    );
    const cardId = makeCardId(activeFace, localCoord.row, localCoord.col);
    const card = this.cardsById.get(cardId);

    if (!card || card.visibility !== 'closed') {
      return false;
    }

    if (this.phase === 'ready') {
      this.phase = 'playing';
      this.timerStartMs = this.now();
    }

    card.visibility = 'open';
    this.openCardIds.push(card.id);
    this.emit({ type: 'card_opened', cardId: card.id, snapshot: this.getSnapshot() });

    if (this.openCardIds.length === 2) {
      this.resolveOpenedPair();
    }

    return true;
  }

  public pause(): void {
    if (this.phase === 'paused' || this.phase === 'won') {
      return;
    }

    // If pausing mid-mismatch, resolve closing immediately so no timer dangles
    if (this.phase === 'resolving_mismatch') {
      this.flushPendingMismatch(true);
    }

    this.freezeTimer();
    this.phaseBeforePause = this.phase === 'ready' ? 'ready' : 'playing';
    this.phase = 'paused';
    this.emit({ type: 'paused', snapshot: this.getSnapshot() });
  }

  public resume(): void {
    if (this.phase !== 'paused') {
      return;
    }

    this.phase = this.phaseBeforePause;
    if (this.phase === 'playing') {
      this.timerStartMs = this.now();
    }
    this.emit({ type: 'resumed', snapshot: this.getSnapshot() });
  }

  public restart(): void {
    this.initializeBoard(this.difficulty, true);
  }

  public setDifficulty(difficulty: DifficultyId): void {
    this.initializeBoard(difficulty, true);
  }

  public destroy(): void {
    this.cancelPendingMismatchTimer();
    this.listeners.clear();
  }

  private isPlayablePhase(): boolean {
    return this.phase === 'ready' || this.phase === 'playing';
  }

  private initializeBoard(difficulty: DifficultyId, shouldEmit: boolean): void {
    this.sessionId += 1;
    this.cancelPendingMismatchTimer();

    const preset = getDifficultyPreset(difficulty);
    this.difficulty = preset.id;
    this.gridSize = preset.gridSize;
    this.totalPairs = preset.totalPairs;

    this.phase = 'ready';
    this.phaseBeforePause = 'ready';
    this.orientation = IDENTITY_MAT3;
    this.focusScreenRow = 0;
    this.focusScreenCol = 0;
    this.openCardIds = [];
    this.foundPairs = 0;
    this.moves = 0;
    this.accumulatedElapsedMs = 0;
    this.timerStartMs = null;

    // Pick totalPairs unique figures from the fixed 75-figure catalog
    const allFigureIds: number[] = [];
    for (let i = 0; i < TOTAL_UNIQUE_FIGURES; i += 1) {
      allFigureIds.push(i);
    }
    const chosenFigures = fisherYatesShuffle(allFigureIds, this.rng).slice(
      0,
      preset.totalPairs,
    );

    // Duplicate each figure into a pair and uniformly shuffle across all 6 walls
    const deck: number[] = [];
    for (const figId of chosenFigures) {
      deck.push(figId, figId);
    }
    const shuffledDeck = fisherYatesShuffle(deck, this.rng);

    this.cards = [];
    this.cardsById.clear();

    let deckIndex = 0;
    for (const face of ALL_FACES) {
      for (let localRow = 0; localRow < preset.gridSize; localRow += 1) {
        for (let localCol = 0; localCol < preset.gridSize; localCol += 1) {
          const figureId = shuffledDeck[deckIndex];
          if (figureId === undefined) {
            throw new Error('Deck size mismatch during board initialization.');
          }
          deckIndex += 1;
          const card: MutableCard = {
            id: makeCardId(face, localRow, localCol),
            face,
            localRow,
            localCol,
            figureId,
            visibility: 'closed',
          };
          this.cards.push(card);
          this.cardsById.set(card.id, card);
        }
      }
    }

    if (shouldEmit) {
      this.emit({ type: 'board_reset', snapshot: this.getSnapshot() });
    }
  }

  private resolveOpenedPair(): void {
    const firstId = this.openCardIds[0];
    const secondId = this.openCardIds[1];
    if (!firstId || !secondId) {
      return;
    }

    const first = this.cardsById.get(firstId);
    const second = this.cardsById.get(secondId);
    if (!first || !second) {
      return;
    }

    this.moves += 1;

    if (first.figureId === second.figureId) {
      first.visibility = 'matched';
      second.visibility = 'matched';
      this.openCardIds = [];
      this.foundPairs += 1;

      const pairIds: readonly [string, string] = [first.id, second.id];

      if (this.foundPairs === this.totalPairs) {
        this.freezeTimer();
        this.phase = 'won';
        const wonSnapshot = this.getSnapshot();
        this.emit({ type: 'pair_matched', cardIds: pairIds, snapshot: wonSnapshot });
        this.emit({ type: 'game_won', snapshot: wonSnapshot });
      } else {
        this.emit({
          type: 'pair_matched',
          cardIds: pairIds,
          snapshot: this.getSnapshot(),
        });
      }
      return;
    }

    // Mismatch: lock input during brief preview + 0.5s close animation
    const pairIds: readonly [string, string] = [first.id, second.id];
    const activeSessionId = this.sessionId;
    this.phase = 'resolving_mismatch';
    this.pendingMismatchIds = pairIds;

    this.emit({
      type: 'pair_mismatched',
      cardIds: pairIds,
      previewMs: this.mismatchPreviewMs,
      closeDurationMs: this.mismatchCloseDurationMs,
      snapshot: this.getSnapshot(),
    });

    const totalDelayMs = this.mismatchPreviewMs + this.mismatchCloseDurationMs;
    this.pendingMismatchHandle = this.scheduler.schedule(() => {
      if (this.sessionId !== activeSessionId) {
        return;
      }
      this.flushPendingMismatch(true);
    }, totalDelayMs);
  }

  private flushPendingMismatch(emitEvent: boolean): void {
    const pairIds = this.pendingMismatchIds;
    this.cancelPendingMismatchTimer();

    if (pairIds) {
      for (const id of pairIds) {
        const card = this.cardsById.get(id);
        if (card && card.visibility === 'open') {
          card.visibility = 'closed';
        }
      }
    }

    this.openCardIds = [];
    if (this.phase === 'resolving_mismatch') {
      this.phase = 'playing';
    }

    if (emitEvent && pairIds) {
      this.emit({
        type: 'cards_closed',
        cardIds: pairIds,
        snapshot: this.getSnapshot(),
      });
    }
  }

  private cancelPendingMismatchTimer(): void {
    if (this.pendingMismatchHandle !== null) {
      this.scheduler.cancel(this.pendingMismatchHandle);
      this.pendingMismatchHandle = null;
    }
    this.pendingMismatchIds = null;
  }

  private freezeTimer(): void {
    if (this.timerStartMs !== null) {
      const delta = Math.max(0, this.now() - this.timerStartMs);
      this.accumulatedElapsedMs += delta;
      this.timerStartMs = null;
    }
  }

  private computeElapsedMs(): number {
    if (this.timerStartMs === null) {
      return this.accumulatedElapsedMs;
    }
    return this.accumulatedElapsedMs + Math.max(0, this.now() - this.timerStartMs);
  }

  private emit(event: GameEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}
