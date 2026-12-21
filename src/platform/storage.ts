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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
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
  private readonly failedWriteKeys = new Set<string>();
  private cachedSettings: PersistedSettings | null = null;
  private readonly cachedRecords = new Map<DifficultyId, BestRecord | null>();

  public constructor(backend?: StorageBackend | null) {
    this.backend = backend === undefined ? resolveDefaultBackend() : backend;
  }

  public loadSettings(): PersistedSettings {
    if (this.cachedSettings !== null) {
      return { ...this.cachedSettings };
    }

    const raw = this.readRaw(SETTINGS_KEY);
    if (!raw) {
      const defaults: PersistedSettings = {
        difficulty: DEFAULT_DIFFICULTY,
        soundEnabled: true,
      };
      this.cachedSettings = defaults;
      return { ...defaults };
    }

    try {
      const parsed: unknown = JSON.parse(raw);
      if (isPlainObject(parsed)) {
        const settings: PersistedSettings = {
          difficulty: isDifficultyId(parsed['difficulty'])
            ? parsed['difficulty']
            : DEFAULT_DIFFICULTY,
          soundEnabled:
            typeof parsed['soundEnabled'] === 'boolean' ? parsed['soundEnabled'] : true,
        };
        this.cachedSettings = settings;
        return { ...settings };
      }
    } catch {
      // Corrupted JSON degrades safely to defaults
    }

    const defaults: PersistedSettings = {
      difficulty: DEFAULT_DIFFICULTY,
      soundEnabled: true,
    };
    this.cachedSettings = defaults;
    return { ...defaults };
  }

  public saveSettings(settings: PersistedSettings): void {
    const normalized: PersistedSettings = {
      difficulty: isDifficultyId(settings.difficulty)
        ? settings.difficulty
        : DEFAULT_DIFFICULTY,
      soundEnabled: Boolean(settings.soundEnabled),
    };
    this.cachedSettings = normalized;
    this.writeRaw(SETTINGS_KEY, JSON.stringify(normalized));
  }

  public loadBestRecord(difficulty: DifficultyId): BestRecord | null {
    if (this.cachedRecords.has(difficulty)) {
      const cached = this.cachedRecords.get(difficulty) ?? null;
      return cached ? { ...cached } : null;
    }

    const raw = this.readRaw(`${RECORD_KEY_PREFIX}${difficulty}`);
    if (!raw) {
      this.cachedRecords.set(difficulty, null);
      return null;
    }

    try {
      const parsed: unknown = JSON.parse(raw);
      if (isPlainObject(parsed)) {
        const bestTimeMs = parsed['bestTimeMs'];
        const fewestMoves = parsed['fewestMoves'];
        if (
          typeof bestTimeMs === 'number' &&
          Number.isFinite(bestTimeMs) &&
          bestTimeMs >= 0 &&
          typeof fewestMoves === 'number' &&
          Number.isInteger(fewestMoves) &&
          fewestMoves > 0
        ) {
          const valid: BestRecord = { bestTimeMs, fewestMoves };
          this.cachedRecords.set(difficulty, valid);
          return { ...valid };
        }
      }
    } catch {
      this.cachedRecords.set(difficulty, null);
      return null;
    }

    this.cachedRecords.set(difficulty, null);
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
    if (
      !Number.isFinite(elapsedMs) ||
      !Number.isFinite(moves) ||
      elapsedMs < 0 ||
      moves < 1
    ) {
      return {
        record: existing ? { ...existing } : { bestTimeMs: 0, fewestMoves: 1 },
        isNewBest: false,
      };
    }

    const safeElapsed = Math.round(elapsedMs);
    const safeMoves = Math.max(1, Math.round(moves));

    if (!existing) {
      const next: BestRecord = { bestTimeMs: safeElapsed, fewestMoves: safeMoves };
      this.cachedRecords.set(difficulty, next);
      this.writeRaw(`${RECORD_KEY_PREFIX}${difficulty}`, JSON.stringify(next));
      return { record: { ...next }, isNewBest: true };
    }

    const improvedTime = safeElapsed < existing.bestTimeMs;
    const improvedMoves = safeMoves < existing.fewestMoves;

    const next: BestRecord = {
      bestTimeMs: improvedTime ? safeElapsed : existing.bestTimeMs,
      fewestMoves: improvedMoves ? safeMoves : existing.fewestMoves,
    };

    if (improvedTime || improvedMoves) {
      this.cachedRecords.set(difficulty, next);
      this.writeRaw(`${RECORD_KEY_PREFIX}${difficulty}`, JSON.stringify(next));
      return { record: { ...next }, isNewBest: true };
    }

    return { record: { ...existing }, isNewBest: false };
  }

  private readRaw(key: string): string | null {
    if (this.failedWriteKeys.has(key)) {
      return this.memoryFallback.get(key) ?? null;
    }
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
        this.failedWriteKeys.delete(key);
      } catch {
        // Mark key so subsequent reads serve in-memory fallback even when getItem succeeds
        this.failedWriteKeys.add(key);
      }
    }
  }
}
