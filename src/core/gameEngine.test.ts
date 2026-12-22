import { describe, expect, it } from 'vitest';
import { GameEngine, type TimerScheduler } from './gameEngine';
import { DIFFICULTY_ORDER, getDifficultyPreset } from './presets';
import type { GameEvent } from './types';

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

class ManualScheduler implements TimerScheduler {
  private nextId = 1;
  private tasks = new Map<number, { callback: () => void; delayMs: number }>();

  public schedule(callback: () => void, delayMs: number): number {
    const id = this.nextId;
    this.nextId += 1;
    this.tasks.set(id, { callback, delayMs });
    return id;
  }

  public cancel(handle: unknown): void {
    this.tasks.delete(handle as number);
  }

  public get pendingCount(): number {
    return this.tasks.size;
  }

  public runAll(): void {
    const entries = Array.from(this.tasks.entries());
    this.tasks.clear();
    for (const [, task] of entries) {
      task.callback();
    }
  }
}

describe('GameEngine', () => {
  it('initializes valid, duplicate-free decks across all 6 walls for all 4 fixed presets', () => {
    for (const difficulty of DIFFICULTY_ORDER) {
      const preset = getDifficultyPreset(difficulty);
      const engine = new GameEngine({ difficulty, rng: createSeededRng(42) });
      const snap = engine.getSnapshot();

      expect(snap.difficulty).toBe(difficulty);
      expect(snap.gridSize).toBe(preset.gridSize);
      expect(snap.cards).toHaveLength(preset.totalCards);
      expect(snap.totalPairs).toBe(preset.totalPairs);
      expect(snap.foundPairs).toBe(0);
      expect(snap.moves).toBe(0);
      expect(snap.phase).toBe('ready');

      const figureCounts = new Map<number, number>();
      const faceCounts = new Map<string, number>();

      for (const card of snap.cards) {
        expect(card.visibility).toBe('closed');
        figureCounts.set(card.figureId, (figureCounts.get(card.figureId) ?? 0) + 1);
        faceCounts.set(card.face, (faceCounts.get(card.face) ?? 0) + 1);
      }

      // Every figure appears exactly twice (one pair)
      expect(figureCounts.size).toBe(preset.totalPairs);
      for (const count of figureCounts.values()) {
        expect(count).toBe(2);
      }

      // Every face has exactly gridSize^2 cards
      expect(faceCounts.size).toBe(6);
      for (const count of faceCounts.values()) {
        expect(count).toBe(preset.gridSize * preset.gridSize);
      }
    }
  });

  it('navigates within a wall and smoothly rotates the cube when crossing any edge', () => {
    const engine = new GameEngine({ difficulty: 'easy', rng: createSeededRng(7) });
    const events: GameEvent[] = [];
    engine.subscribe((e) => events.push(e));

    // Start at front (0, 0) on 2x2
    expect(engine.getSnapshot().activeFace).toBe('front');
    expect(engine.getSnapshot().focusScreenRow).toBe(0);
    expect(engine.getSnapshot().focusScreenCol).toBe(0);

    // Move right inside front wall -> (0, 1)
    engine.moveFocus('right');
    expect(engine.getSnapshot().activeFace).toBe('front');
    expect(engine.getSnapshot().focusScreenCol).toBe(1);
    expect(events[events.length - 1]?.type).toBe('focus_moved');

    // Cross right border -> rotates to 'right' face at (0, 0)
    engine.moveFocus('right');
    expect(engine.getSnapshot().activeFace).toBe('right');
    expect(engine.getSnapshot().focusScreenRow).toBe(0);
    expect(engine.getSnapshot().focusScreenCol).toBe(0);
    expect(events[events.length - 1]?.type).toBe('cube_rotated');

    // Cross top border -> rotates to 'top' face at (1, 0)
    engine.moveFocus('up');
    expect(engine.getSnapshot().activeFace).toBe('top');
    expect(engine.getSnapshot().focusScreenRow).toBe(1);
    expect(engine.getSnapshot().focusScreenCol).toBe(0);

    // Cross bottom border back -> returns to 'right' face at (0, 0)
    engine.moveFocus('down');
    expect(engine.getSnapshot().activeFace).toBe('right');
    expect(engine.getSnapshot().focusScreenRow).toBe(0);
    expect(engine.getSnapshot().focusScreenCol).toBe(0);
  });

  it('handles mismatch lock, 0.5s close animation event, and clean card closing', () => {
    const scheduler = new ManualScheduler();
    let clock = 1000;
    const engine = new GameEngine({
      difficulty: 'easy',
      rng: createSeededRng(100),
      now: () => clock,
      scheduler,
    });
    const events: GameEvent[] = [];
    engine.subscribe((e) => events.push(e));

    const snap0 = engine.getSnapshot();
    const firstCard = snap0.cards.find((c) => c.id === snap0.focusedCardId);
    expect(firstCard).toBeDefined();

    // Find a card on the front face with a different figureId
    const mismatchCard = snap0.cards.find(
      (c) => c.face === 'front' && c.figureId !== firstCard?.figureId,
    );
    expect(mismatchCard).toBeDefined();

    expect(engine.openFocusedCard()).toBe(true);
    expect(engine.getSnapshot().phase).toBe('playing');

    // Re-opening an already-open card is ignored
    expect(engine.openFocusedCard()).toBe(false);

    clock += 500;
    expect(engine.focusCardById(mismatchCard!.id)).toBe(true);
    expect(engine.openFocusedCard()).toBe(true);

    const duringMismatch = engine.getSnapshot();
    expect(duringMismatch.phase).toBe('resolving_mismatch');
    expect(duringMismatch.moves).toBe(1);
    expect(duringMismatch.foundPairs).toBe(0);
    expect(scheduler.pendingCount).toBe(1);

    const mismatchEvent = events.find((e) => e.type === 'pair_mismatched');
    expect(mismatchEvent?.type).toBe('pair_mismatched');
    if (mismatchEvent?.type === 'pair_mismatched') {
      expect(mismatchEvent.closeDurationMs).toBe(500);
    }

    // Input is locked while mismatch animation runs
    expect(engine.moveFocus('right')).toBe(false);
    expect(engine.openFocusedCard()).toBe(false);

    // Complete mismatch timer -> both cards close and input unlocks
    scheduler.runAll();
    const afterClose = engine.getSnapshot();
    expect(afterClose.phase).toBe('playing');
    expect(afterClose.cards.every((c) => c.visibility === 'closed')).toBe(true);
    expect(events[events.length - 1]?.type).toBe('cards_closed');
    expect(engine.moveFocus('right')).toBe(true);
  });

  it('cancels pending mismatch timers cleanly on mid-turn restart (no stale state)', () => {
    const scheduler = new ManualScheduler();
    const engine = new GameEngine({
      difficulty: 'easy',
      rng: createSeededRng(200),
      scheduler,
    });

    const snap0 = engine.getSnapshot();
    const first = snap0.cards.find((c) => c.id === snap0.focusedCardId)!;
    const other = snap0.cards.find(
      (c) => c.face === 'front' && c.figureId !== first.figureId,
    )!;

    engine.openFocusedCard();
    engine.focusCardById(other.id);
    engine.openFocusedCard();
    expect(engine.getSnapshot().phase).toBe('resolving_mismatch');
    expect(scheduler.pendingCount).toBe(1);

    // Restart while mismatch is pending
    engine.restart();
    expect(scheduler.pendingCount).toBe(0);
    expect(engine.getSnapshot().phase).toBe('ready');
    expect(engine.getSnapshot().moves).toBe(0);
    expect(engine.getSnapshot().foundPairs).toBe(0);
    expect(engine.getSnapshot().cards.every((c) => c.visibility === 'closed')).toBe(true);
  });

  it('pauses and resumes elapsed timer accurately and resolves active mismatch on pause', () => {
    const scheduler = new ManualScheduler();
    let clock = 5000;
    const engine = new GameEngine({
      difficulty: 'easy',
      rng: createSeededRng(300),
      now: () => clock,
      scheduler,
    });

    const events: GameEvent[] = [];
    engine.subscribe((e) => events.push(e));

    // Open two mismatching cards on the active face -> enters resolving_mismatch
    const snap = engine.getSnapshot();
    const first = snap.cards.find((c) => c.id === snap.focusedCardId)!;
    const mismatchCard = snap.cards.find(
      (c) => c.face === snap.activeFace && c.figureId !== first.figureId,
    )!;

    engine.openFocusedCard();
    clock += 1500;
    engine.focusCardById(mismatchCard.id);
    engine.openFocusedCard();
    clock += 500;
    expect(engine.getSnapshot().phase).toBe('resolving_mismatch');
    expect(scheduler.pendingCount).toBe(1);
    expect(engine.getSnapshot().elapsedMs).toBe(2000);

    // Pause mid-mismatch -> cancels timer, closes mismatched cards, freezes timer, enters paused
    events.length = 0;
    engine.pause();
    expect(scheduler.pendingCount).toBe(0);
    expect(engine.getSnapshot().phase).toBe('paused');
    expect(events.map((e) => e.type)).toEqual(['cards_closed', 'paused']);
    // During cards_closed emitted by pause(), phase must already be 'paused' (no phantom 'playing')
    expect(events[0]?.snapshot.phase).toBe('paused');
    expect(engine.getSnapshot().cards.find((c) => c.id === first.id)?.visibility).toBe('closed');
    expect(engine.getSnapshot().cards.find((c) => c.id === mismatchCard.id)?.visibility).toBe(
      'closed',
    );

    clock += 10000;
    expect(engine.getSnapshot().elapsedMs).toBe(2000);

    // Resume and play 1.5s more -> total 3500ms
    engine.resume();
    expect(engine.getSnapshot().phase).toBe('playing');
    clock += 1500;
    expect(engine.getSnapshot().elapsedMs).toBe(3500);
  });

  it('supports matching pairs across different walls and winning a complete 2x2 cube', () => {
    let clock = 0;
    const engine = new GameEngine({
      difficulty: 'easy',
      rng: createSeededRng(12345),
      now: () => clock,
    });
    const events: GameEvent[] = [];
    engine.subscribe((e) => events.push(e));

    // Helper: rotate cube until desired face is active
    const rotateToFace = (targetFace: string): void => {
      const sequence: readonly ('right' | 'up')[] = [
        'right',
        'right',
        'right',
        'right',
        'up',
        'up',
        'up',
      ];
      for (const dir of sequence) {
        if (engine.getSnapshot().activeFace === targetFace) {
          return;
        }
        // Step across border until cube rotates
        const startFace = engine.getSnapshot().activeFace;
        while (engine.getSnapshot().activeFace === startFace) {
          engine.moveFocus(dir);
        }
      }
      if (engine.getSnapshot().activeFace !== targetFace) {
        // One more pass for opposite/side faces
        for (let i = 0; i < 4; i += 1) {
          if (engine.getSnapshot().activeFace === targetFace) {
            return;
          }
          const startFace = engine.getSnapshot().activeFace;
          while (engine.getSnapshot().activeFace === startFace) {
            engine.moveFocus('right');
          }
        }
      }
      expect(engine.getSnapshot().activeFace).toBe(targetFace);
    };

    const initialCards = engine.getSnapshot().cards;
    const pairsByFigure = new Map<number, [string, string]>();
    for (const card of initialCards) {
      const existing = pairsByFigure.get(card.figureId);
      if (!existing) {
        pairsByFigure.set(card.figureId, [card.id, '']);
      } else {
        existing[1] = card.id;
      }
    }

    let crossWallMatches = 0;
    for (const [idA, idB] of pairsByFigure.values()) {
      const cardA = initialCards.find((c) => c.id === idA)!;
      const cardB = initialCards.find((c) => c.id === idB)!;
      if (cardA.face !== cardB.face) {
        crossWallMatches += 1;
      }

      rotateToFace(cardA.face);
      engine.focusCardById(cardA.id);
      clock += 100;
      expect(engine.openFocusedCard()).toBe(true);

      rotateToFace(cardB.face);
      engine.focusCardById(cardB.id);
      clock += 100;
      expect(engine.openFocusedCard()).toBe(true);
    }

    // Confirm pairs were genuinely distributed across multiple walls
    expect(crossWallMatches).toBeGreaterThan(0);

    const finalSnap = engine.getSnapshot();
    expect(finalSnap.phase).toBe('won');
    expect(finalSnap.foundPairs).toBe(12);
    expect(finalSnap.totalPairs).toBe(12);
    expect(finalSnap.moves).toBe(12);
    expect(events[events.length - 1]?.type).toBe('game_won');

    // Timer stays frozen after win
    const wonTime = finalSnap.elapsedMs;
    clock += 5000;
    expect(engine.getSnapshot().elapsedMs).toBe(wonTime);
    expect(engine.moveFocus('right')).toBe(false);
  });

  it('only allows focusCardById for cards on the currently facing wall', () => {
    const engine = new GameEngine({ difficulty: 'easy', rng: createSeededRng(9) });
    expect(engine.focusCardById('back-0-0')).toBe(false);
    expect(engine.focusCardById('front-1-1')).toBe(true);
    expect(engine.getSnapshot().focusedCardId).toBe('front-1-1');
  });

  it('rotates the cube directly via rotateCube without requiring edge traversal and respects non-playable phases', () => {
    const scheduler = new ManualScheduler();
    const engine = new GameEngine({
      difficulty: 'medium',
      rng: createSeededRng(55),
      scheduler,
    });
    const events: GameEvent[] = [];
    engine.subscribe((e) => events.push(e));

    // Focus center cell (1, 1) on front wall — edge traversal would not rotate yet
    engine.moveFocus('right');
    engine.moveFocus('down');
    expect(engine.getSnapshot().activeFace).toBe('front');
    expect(engine.getSnapshot().focusScreenRow).toBe(1);
    expect(engine.getSnapshot().focusScreenCol).toBe(1);

    // Direct rotateCube('right') rolls right face to front and preserves screen focus cell
    expect(engine.rotateCube('right')).toBe(true);
    const afterRight = engine.getSnapshot();
    expect(afterRight.activeFace).toBe('right');
    expect(afterRight.focusScreenRow).toBe(1);
    expect(afterRight.focusScreenCol).toBe(1);
    expect(events[events.length - 1]?.type).toBe('cube_rotated');

    // Direct rotateCube('up') rolls top face to front
    expect(engine.rotateCube('up')).toBe(true);
    expect(engine.getSnapshot().activeFace).toBe('top');

    // Blocked while paused
    engine.pause();
    expect(engine.rotateCube('left')).toBe(false);
    expect(engine.getSnapshot().activeFace).toBe('top');

    // Works again after resume
    engine.resume();
    expect(engine.rotateCube('down')).toBe(true);
    expect(engine.getSnapshot().activeFace).toBe('right');

    // Blocked while resolving a mismatch
    const snap = engine.getSnapshot();
    const first = snap.cards.find((c) => c.id === snap.focusedCardId)!;
    const mismatch = snap.cards.find(
      (c) => c.face === snap.activeFace && c.figureId !== first.figureId,
    )!;
    engine.openFocusedCard();
    engine.focusCardById(mismatch.id);
    engine.openFocusedCard();
    expect(engine.getSnapshot().phase).toBe('resolving_mismatch');
    expect(engine.rotateCube('left')).toBe(false);
  });

  it('prevents re-entrant timer leaks when a pair_mismatched listener pauses or restarts', () => {
    const scheduler = new ManualScheduler();
    const engine = new GameEngine({
      difficulty: 'easy',
      rng: createSeededRng(401),
      scheduler,
    });

    engine.subscribe((event) => {
      if (event.type === 'pair_mismatched') {
        engine.pause();
      }
    });

    const snap = engine.getSnapshot();
    const first = snap.cards.find((c) => c.id === snap.focusedCardId)!;
    const mismatch = snap.cards.find(
      (c) => c.face === snap.activeFace && c.figureId !== first.figureId,
    )!;

    engine.openFocusedCard();
    engine.focusCardById(mismatch.id);
    engine.openFocusedCard();

    expect(engine.getSnapshot().phase).toBe('paused');
    expect(scheduler.pendingCount).toBe(0);

    // Resuming and opening a new card must not be wiped by a leaked mismatch timer
    engine.resume();
    expect(engine.openFocusedCard()).toBe(true);
    scheduler.runAll();
    expect(engine.getSnapshot().cards.find((c) => c.id === mismatch.id)?.visibility).toBe('open');
  });

  it('isolates throwing listeners so multi-step transitions never brick or soft-lock the engine', () => {
    const scheduler = new ManualScheduler();
    const errors: unknown[] = [];
    const engine = new GameEngine({
      difficulty: 'easy',
      rng: createSeededRng(402),
      scheduler,
      onListenerError: (err) => errors.push(err),
    });

    const seen: string[] = [];
    engine.subscribe((event) => {
      if (event.type === 'card_opened' || event.type === 'pair_mismatched') {
        throw new Error(`boom:${event.type}`);
      }
    });
    engine.subscribe((event) => {
      seen.push(event.type);
    });

    const snap = engine.getSnapshot();
    const first = snap.cards.find((c) => c.id === snap.focusedCardId)!;
    const mismatch = snap.cards.find(
      (c) => c.face === snap.activeFace && c.figureId !== first.figureId,
    )!;

    expect(() => engine.openFocusedCard()).not.toThrow();
    engine.focusCardById(mismatch.id);
    expect(() => engine.openFocusedCard()).not.toThrow();

    expect(errors.length).toBeGreaterThanOrEqual(2);
    expect(seen).toContain('pair_mismatched');
    expect(engine.getSnapshot().phase).toBe('resolving_mismatch');
    expect(scheduler.pendingCount).toBe(1);

    scheduler.runAll();
    expect(engine.getSnapshot().phase).toBe('playing');
  });

  it('seals the engine after destroy(), freezes elapsed time, and prevents post-disposal timers', () => {
    const scheduler = new ManualScheduler();
    let clock = 1000;
    const engine = new GameEngine({
      difficulty: 'easy',
      rng: createSeededRng(403),
      now: () => clock,
      scheduler,
    });

    engine.openFocusedCard();
    clock += 2000;
    expect(engine.getElapsedMs()).toBe(2000);

    engine.destroy();
    clock += 5000;
    expect(engine.getElapsedMs()).toBe(2000);
    expect(engine.moveFocus('right')).toBe(false);
    expect(engine.rotateCube('right')).toBe(false);
    expect(engine.openFocusedCard()).toBe(false);
    expect(engine.openCardById('front-0-1')).toBe(false);
    engine.restart();
    expect(scheduler.pendingCount).toBe(0);
  });

  it('returns immutable snapshots/events and protects against invalid difficulty and backward clocks', () => {
    const scheduler = new ManualScheduler();
    let clock = 5000;
    const engine = new GameEngine({
      difficulty: 'easy',
      rng: createSeededRng(404),
      now: () => clock,
      scheduler,
    });

    // Mutating returned orientationMatrix must not mutate live engine state
    const snap = engine.getSnapshot();
    expect(Object.isFrozen(snap.orientationMatrix)).toBe(true);
    expect(() => {
      (snap.orientationMatrix as unknown as number[])[0] = 99;
    }).toThrow(TypeError);

    // Mutating pair_mismatched cardIds must not corrupt internal pendingMismatchIds
    let mismatchCardIds: readonly [string, string] | null = null;
    engine.subscribe((event) => {
      if (event.type === 'pair_mismatched') {
        mismatchCardIds = event.cardIds;
      }
    });

    const first = snap.cards.find((c) => c.id === snap.focusedCardId)!;
    const mismatch = snap.cards.find(
      (c) => c.face === snap.activeFace && c.figureId !== first.figureId,
    )!;

    expect(engine.openCardById('right-0-0')).toBe(false);
    expect(engine.openCardById(first.id)).toBe(true);
    clock += 2000;
    expect(engine.getElapsedMs()).toBe(2000);
    // Wall clock jumps backward -> elapsedMs must stay monotonic
    clock -= 1500;
    expect(engine.getElapsedMs()).toBe(2000);
    clock += 500;
    expect(engine.getElapsedMs()).toBe(2500);

    expect(engine.openCardById(mismatch.id)).toBe(true);
    expect(mismatchCardIds).not.toBeNull();
    expect(Object.isFrozen(mismatchCardIds)).toBe(true);

    // Invalid difficulty throws without cancelling active mismatch timer
    expect(() => engine.setDifficulty('bogus' as never)).toThrow(RangeError);
    expect(scheduler.pendingCount).toBe(1);
    scheduler.runAll();
    expect(engine.getSnapshot().phase).toBe('playing');
  });

  it('aborts pair resolution cleanly when a card_opened listener calls destroy() or pause() on the second card', () => {
    const scheduler1 = new ManualScheduler();
    const engine1 = new GameEngine({
      difficulty: 'easy',
      rng: createSeededRng(405),
      scheduler: scheduler1,
    });
    let openedCount1 = 0;
    engine1.subscribe((event) => {
      if (event.type === 'card_opened') {
        openedCount1 += 1;
        if (openedCount1 === 2) {
          engine1.destroy();
        }
      }
    });

    const snap1 = engine1.getSnapshot();
    const first1 = snap1.cards.find((c) => c.id === snap1.focusedCardId)!;
    const mismatch1 = snap1.cards.find(
      (c) => c.face === snap1.activeFace && c.figureId !== first1.figureId,
    )!;
    engine1.openCardById(first1.id);
    engine1.openCardById(mismatch1.id);
    expect(scheduler1.pendingCount).toBe(0);
    expect(engine1.getSnapshot().moves).toBe(0);

    const scheduler2 = new ManualScheduler();
    const engine2 = new GameEngine({
      difficulty: 'easy',
      rng: createSeededRng(405),
      scheduler: scheduler2,
    });
    let openedCount2 = 0;
    engine2.subscribe((event) => {
      if (event.type === 'card_opened') {
        openedCount2 += 1;
        if (openedCount2 === 2) {
          engine2.pause();
        }
      }
    });
    engine2.openCardById(first1.id);
    engine2.openCardById(mismatch1.id);
    expect(engine2.getSnapshot().phase).toBe('paused');
    expect(scheduler2.pendingCount).toBe(0);
    expect(engine2.getSnapshot().moves).toBe(0);
    engine2.destroy();
  });
});
