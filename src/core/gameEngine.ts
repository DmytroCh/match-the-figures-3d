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
  readonly onListenerError?: (error: unknown, event: GameEvent) => void;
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

function clampDurationMs(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(0, value);
}

function freezeCardState(card: MutableCard): CardState {
  return Object.freeze({
    id: card.id,
    face: card.face,
    localRow: card.localRow,
    localCol: card.localCol,
    figureId: card.figureId,
    visibility: card.visibility,
  });
}

export class GameEngine {
  private readonly rng: Rng;
  private readonly now: () => number;
  private readonly scheduler: TimerScheduler;
  private readonly mismatchPreviewMs: number;
  private readonly mismatchCloseDurationMs: number;
  private readonly onListenerError: ((error: unknown, event: GameEvent) => void) | undefined;
  private readonly listeners = new Set<GameEventListener>();

  private difficulty: DifficultyId;
  private gridSize = 2;
  private totalPairs = 12;
  private phase: GamePhase = 'ready';
  private phaseBeforePause: 'ready' | 'playing' = 'ready';
  private destroyed = false;

  private orientation: Mat3 = IDENTITY_MAT3;
  private focusScreenRow = 0;
  private focusScreenCol = 0;

  private cards: MutableCard[] = [];
  private cardSnapshots: CardState[] = [];
  private cardIndexById = new Map<string, number>();
  private cardsById = new Map<string, MutableCard>();
  private openCardIds: string[] = [];

  private foundPairs = 0;
  private moves = 0;
  private accumulatedElapsedMs = 0;
  private timerStartMs: number | null = null;
  private lastMonotonicNowMs: number | null = null;

  private sessionId = 0;
  private pendingMismatchHandle: unknown = null;
  private pendingMismatchIds: readonly [string, string] | null = null;

  public constructor(options: GameEngineOptions = {}) {
    this.difficulty = options.difficulty ?? DEFAULT_DIFFICULTY;
    this.rng = options.rng ?? Math.random;
    this.now = options.now ?? monotonicNow;
    this.scheduler = options.scheduler ?? defaultScheduler;
    this.mismatchPreviewMs = clampDurationMs(
      options.mismatchPreviewMs,
      DEFAULT_MISMATCH_PREVIEW_MS,
    );
    this.mismatchCloseDurationMs = clampDurationMs(
      options.mismatchCloseDurationMs,
      DEFAULT_MISMATCH_CLOSE_DURATION_MS,
    );
    this.onListenerError = options.onListenerError;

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
    if (this.destroyed) {
      return () => undefined;
    }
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

    return Object.freeze({
      difficulty: this.difficulty,
      gridSize: this.gridSize,
      phase: this.phase,
      activeFace,
      focusScreenRow: this.focusScreenRow,
      focusScreenCol: this.focusScreenCol,
      focusedCardId,
      orientationMatrix: Object.freeze<Mat3>([...this.orientation]),
      cards: Object.freeze(this.cardSnapshots.slice()),
      foundPairs: this.foundPairs,
      totalPairs: this.totalPairs,
      moves: this.moves,
      elapsedMs: this.computeElapsedMs(),
    });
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

  public openCardById(cardId: string): boolean {
    if (!this.isPlayablePhase()) {
      return false;
    }

    const card = this.cardsById.get(cardId);
    if (!card || card.visibility !== 'closed') {
      return false;
    }

    const activeFace = getActiveFace(this.orientation);
    if (card.face !== activeFace) {
      return false;
    }

    this.focusCardById(cardId);
    return this.openFocusedCard();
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
      const now = this.now();
      this.timerStartMs = now;
      this.lastMonotonicNowMs = now;
    }

    this.setCardVisibility(card, 'open');
    this.openCardIds.push(card.id);
    this.emit({ type: 'card_opened', cardId: card.id, snapshot: this.getSnapshot() });

    if (this.isPlayablePhase() && this.openCardIds.length >= 2) {
      this.resolveOpenedPair();
    }

    return true;
  }

  public pause(): void {
    if (this.destroyed || this.phase === 'paused' || this.phase === 'won') {
      return;
    }

    const hadPendingMismatch = this.phase === 'resolving_mismatch';
    const closedPairIds = hadPendingMismatch ? this.closePendingMismatchState() : null;

    this.freezeTimer();
    this.phaseBeforePause = this.phase === 'ready' ? 'ready' : 'playing';
    this.phase = 'paused';

    if (closedPairIds) {
      this.emit({
        type: 'cards_closed',
        cardIds: Object.freeze<readonly [string, string]>([
          closedPairIds[0],
          closedPairIds[1],
        ]),
        snapshot: this.getSnapshot(),
      });
    }
    this.emit({ type: 'paused', snapshot: this.getSnapshot() });
  }

  public resume(): void {
    if (this.destroyed || this.phase !== 'paused') {
      return;
    }

    this.phase = this.phaseBeforePause;
    if (this.phase === 'playing') {
      const now = this.now();
      this.timerStartMs = now;
      this.lastMonotonicNowMs = now;
    }
    this.emit({ type: 'resumed', snapshot: this.getSnapshot() });
  }

  public restart(): void {
    if (this.destroyed) {
      return;
    }
    this.initializeBoard(this.difficulty, true);
  }

  public setDifficulty(difficulty: DifficultyId): void {
    if (this.destroyed) {
      return;
    }
    this.initializeBoard(difficulty, true);
  }

  public destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.sessionId += 1;
    this.cancelPendingMismatchTimer();
    this.openCardIds = [];
    this.freezeTimer();
    this.listeners.clear();
  }

  private isPlayablePhase(): boolean {
    return !this.destroyed && (this.phase === 'ready' || this.phase === 'playing');
  }

  private setCardVisibility(card: MutableCard, visibility: CardVisibility): void {
    card.visibility = visibility;
    const index = this.cardIndexById.get(card.id);
    if (index !== undefined) {
      this.cardSnapshots[index] = freezeCardState(card);
    }
  }

  private initializeBoard(difficulty: DifficultyId, shouldEmit: boolean): void {
    // Validate preset before mutating session state or cancelling active timers
    const preset = getDifficultyPreset(difficulty);

    this.sessionId += 1;
    this.cancelPendingMismatchTimer();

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
    this.lastMonotonicNowMs = null;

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
    this.cardSnapshots = [];
    this.cardIndexById.clear();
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
          const cardIndex = this.cards.length;
          this.cards.push(card);
          this.cardSnapshots.push(freezeCardState(card));
          this.cardIndexById.set(card.id, cardIndex);
          this.cardsById.set(card.id, card);
        }
      }
    }

    if (shouldEmit) {
      this.emit({ type: 'board_reset', snapshot: this.getSnapshot() });
    }
  }

  private resolveOpenedPair(): void {
    if (!this.isPlayablePhase()) {
      return;
    }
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
      this.setCardVisibility(first, 'matched');
      this.setCardVisibility(second, 'matched');
      this.openCardIds = [];
      this.foundPairs += 1;

      const pairIds = Object.freeze<readonly [string, string]>([first.id, second.id]);

      if (this.foundPairs === this.totalPairs) {
        this.freezeTimer();
        this.phase = 'won';
        this.emit({ type: 'pair_matched', cardIds: pairIds, snapshot: this.getSnapshot() });
        this.emit({ type: 'game_won', snapshot: this.getSnapshot() });
      } else {
        this.emit({
          type: 'pair_matched',
          cardIds: pairIds,
          snapshot: this.getSnapshot(),
        });
      }
      return;
    }

    // Mismatch: schedule close timer BEFORE emitting so re-entrant pause/restart/destroy cancels cleanly
    const pairIds = Object.freeze<readonly [string, string]>([first.id, second.id]);
    const activeSessionId = this.sessionId;
    this.phase = 'resolving_mismatch';
    this.pendingMismatchIds = pairIds;

    const totalDelayMs = this.mismatchPreviewMs + this.mismatchCloseDurationMs;
    this.pendingMismatchHandle = this.scheduler.schedule(() => {
      if (this.destroyed || this.sessionId !== activeSessionId) {
        return;
      }
      this.flushPendingMismatch(true);
    }, totalDelayMs);

    this.emit({
      type: 'pair_mismatched',
      cardIds: Object.freeze<readonly [string, string]>([pairIds[0], pairIds[1]]),
      previewMs: this.mismatchPreviewMs,
      closeDurationMs: this.mismatchCloseDurationMs,
      snapshot: this.getSnapshot(),
    });
  }

  private closePendingMismatchState(): readonly [string, string] | null {
    const pairIds = this.pendingMismatchIds;
    this.cancelPendingMismatchTimer();

    if (pairIds) {
      for (const id of pairIds) {
        const card = this.cardsById.get(id);
        if (card && card.visibility === 'open') {
          this.setCardVisibility(card, 'closed');
        }
      }
    }

    this.openCardIds = [];
    if (this.phase === 'resolving_mismatch') {
      this.phase = 'playing';
    }
    return pairIds;
  }

  private flushPendingMismatch(emitEvent: boolean): void {
    const pairIds = this.closePendingMismatchState();

    if (emitEvent && pairIds) {
      this.emit({
        type: 'cards_closed',
        cardIds: Object.freeze<readonly [string, string]>([pairIds[0], pairIds[1]]),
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

  private advanceMonotonicTimer(): void {
    if (this.timerStartMs === null) {
      return;
    }
    const current = this.now();
    if (!Number.isFinite(current)) {
      return;
    }
    const prev = this.lastMonotonicNowMs ?? this.timerStartMs;
    if (current > prev) {
      this.accumulatedElapsedMs += current - prev;
    }
    this.lastMonotonicNowMs = current;
  }

  private freezeTimer(): void {
    if (this.timerStartMs !== null) {
      this.advanceMonotonicTimer();
      this.timerStartMs = null;
      this.lastMonotonicNowMs = null;
    }
  }

  private computeElapsedMs(): number {
    this.advanceMonotonicTimer();
    return this.accumulatedElapsedMs;
  }

  private emit(event: GameEvent): void {
    const snapshotListeners = Array.from(this.listeners);
    for (const listener of snapshotListeners) {
      try {
        listener(event);
      } catch (error) {
        if (this.onListenerError) {
          this.onListenerError(error, event);
        } else {
          console.error(`GameEngine listener threw on "${event.type}":`, error);
        }
      }
    }
  }
}
