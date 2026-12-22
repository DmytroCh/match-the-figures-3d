import { describe, expect, it } from 'vitest';
import { GameEngine, type TimerScheduler } from './gameEngine';
import { DIFFICULTY_ORDER } from './presets';

class TrackingScheduler implements TimerScheduler {
  private nextId = 1;
  private readonly active = new Map<number, () => void>();

  public schedule(callback: () => void): number {
    const id = this.nextId;
    this.nextId += 1;
    this.active.set(id, callback);
    return id;
  }

  public cancel(handle: unknown): void {
    this.active.delete(handle as number);
  }

  public get activeTimerCount(): number {
    return this.active.size;
  }
}

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe('Restart & Memory Leak Stability', () => {
  it('maintains zero dangling timers and valid decks across 25 consecutive restarts and difficulty swaps', () => {
    const scheduler = new TrackingScheduler();
    const engine = new GameEngine({
      difficulty: 'easy',
      rng: createSeededRng(2026),
      scheduler,
    });

    let eventCount = 0;
    const unsub = engine.subscribe(() => {
      eventCount += 1;
    });

    for (let cycle = 0; cycle < 25; cycle += 1) {
      const diff = DIFFICULTY_ORDER[cycle % DIFFICULTY_ORDER.length] ?? 'easy';
      engine.setDifficulty(diff);

      // Trigger a mismatch mid-game to schedule a pending close timer
      const snap = engine.getSnapshot();
      const first = snap.cards.find((c) => c.id === snap.focusedCardId)!;
      const different = snap.cards.find(
        (c) => c.face === snap.activeFace && c.figureId !== first.figureId,
      )!;

      engine.openFocusedCard();
      engine.focusCardById(different.id);
      engine.openFocusedCard();
      expect(scheduler.activeTimerCount).toBe(1);

      // Restart mid-mismatch -> must cancel timer and reset cleanly
      engine.restart();
      expect(scheduler.activeTimerCount).toBe(0);

      const afterRestart = engine.getSnapshot();
      expect(afterRestart.phase).toBe('ready');
      expect(afterRestart.moves).toBe(0);
      expect(afterRestart.foundPairs).toBe(0);
      expect(afterRestart.cards.every((c) => c.visibility === 'closed')).toBe(true);
    }

    expect(eventCount).toBeGreaterThan(25);

    // Unsubscribe + destroy leaves zero timers and fires zero further events
    unsub();
    const countAfterUnsub = eventCount;
    engine.restart();
    expect(eventCount).toBe(countAfterUnsub);

    engine.destroy();
    expect(scheduler.activeTimerCount).toBe(0);
  });
});
