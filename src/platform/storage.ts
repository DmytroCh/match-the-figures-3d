import {
  DEFAULT_DIFFICULTY,
  DIFFICULTY_ORDER,
  type DifficultyId,
} from '../core/presets';
import type { BestRecord, PersistedSettings } from '../core/types';

export interface StorageBackend {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const SETTINGS_KEY = 'mtf3d_settings_v1';
const RECORD_KEY_PREFIX = 'mtf3d_record_v1_';

function isDifficultyId(value: unknown): value is DifficultyId {
  return typeof value === 'string' && DIFFICULTY_ORDER.includes(value as DifficultyId);
}

function resolveDefaultBackend(): StorageBackend | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Defensive persistence layer for Smart TV WebViews where localStorage
 * may throw SecurityError, QuotaExceededError, or be unavailable.
 */
export class SafeStorage {
  private readonly backend: StorageBackend | null;
  private readonly memoryFallback = new Map<string, string>();

  public constructor(backend?: StorageBackend | null) {
    this.backend = backend === undefined ? resolveDefaultBackend() : backend;
  }

  public loadSettings(): PersistedSettings {
    const raw = this.readRaw(SETTINGS_KEY);
    if (!raw) {
      return { difficulty: DEFAULT_DIFFICULTY, soundEnabled: true };
    }

    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const record = parsed as Record<string, unknown>;
        return {
          difficulty: isDifficultyId(record['difficulty'])
            ? record['difficulty']
            : DEFAULT_DIFFICULTY,
          soundEnabled:
            typeof record['soundEnabled'] === 'boolean'
              ? record['soundEnabled']
              : true,
        };
      }
    } catch {
      // Corrupted JSON degrades safely to defaults
    }

    return { difficulty: DEFAULT_DIFFICULTY, soundEnabled: true };
  }

  public saveSettings(settings: PersistedSettings): void {
    this.writeRaw(SETTINGS_KEY, JSON.stringify(settings));
  }

  public loadBestRecord(difficulty: DifficultyId): BestRecord | null {
    const raw = this.readRaw(`${RECORD_KEY_PREFIX}${difficulty}`);
    if (!raw) {
      return null;
    }

    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const record = parsed as Record<string, unknown>;
        const bestTimeMs = record['bestTimeMs'];
        const fewestMoves = record['fewestMoves'];
        if (
          typeof bestTimeMs === 'number' &&
          Number.isFinite(bestTimeMs) &&
          bestTimeMs >= 0 &&
          typeof fewestMoves === 'number' &&
          Number.isFinite(fewestMoves) &&
          fewestMoves > 0
        ) {
          return { bestTimeMs, fewestMoves };
        }
      }
    } catch {
      return null;
    }

    return null;
  }

  /**
   * Updates the best time and fewest moves independently for the given difficulty.
   * Returns true if either record improved.
   */
  public recordResult(
    difficulty: DifficultyId,
    elapsedMs: number,
    moves: number,
  ): { readonly record: BestRecord; readonly isNewBest: boolean } {
    const existing = this.loadBestRecord(difficulty);
    const safeElapsed = Math.max(0, Math.round(elapsedMs));
    const safeMoves = Math.max(1, Math.round(moves));

    if (!existing) {
      const next: BestRecord = { bestTimeMs: safeElapsed, fewestMoves: safeMoves };
      this.writeRaw(`${RECORD_KEY_PREFIX}${difficulty}`, JSON.stringify(next));
      return { record: next, isNewBest: true };
    }

    const improvedTime = safeElapsed < existing.bestTimeMs;
    const improvedMoves = safeMoves < existing.fewestMoves;

    const next: BestRecord = {
      bestTimeMs: improvedTime ? safeElapsed : existing.bestTimeMs,
      fewestMoves: improvedMoves ? safeMoves : existing.fewestMoves,
    };

    if (improvedTime || improvedMoves) {
      this.writeRaw(`${RECORD_KEY_PREFIX}${difficulty}`, JSON.stringify(next));
      return { record: next, isNewBest: true };
    }

    return { record: existing, isNewBest: false };
  }

  private readRaw(key: string): string | null {
    if (this.backend) {
      try {
        return this.backend.getItem(key);
      } catch {
        // Fall through to in-memory store
      }
    }
    return this.memoryFallback.get(key) ?? null;
  }

  private writeRaw(key: string, value: string): void {
    this.memoryFallback.set(key, value);
    if (this.backend) {
      try {
        this.backend.setItem(key, value);
      } catch {
        // Silently degrade to in-memory fallback
      }
    }
  }
}
