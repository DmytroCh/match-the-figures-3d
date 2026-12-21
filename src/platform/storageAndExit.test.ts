import { describe, expect, it, vi } from 'vitest';
import { SafeStorage, type StorageBackend } from './storage';
import { exitTvApp, registerTvKeys } from './tvExit';

class MemoryStorageBackend implements StorageBackend {
  private readonly store = new Map<string, string>();
  public getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  public setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
}

describe('SafeStorage', () => {
  it('persists settings and independently tracks best time and fewest moves', () => {
    const backend = new MemoryStorageBackend();
    const storage = new SafeStorage(backend);

    expect(storage.loadSettings()).toEqual({ difficulty: 'easy', soundEnabled: true });

    storage.saveSettings({ difficulty: 'hard', soundEnabled: false });
    expect(storage.loadSettings()).toEqual({ difficulty: 'hard', soundEnabled: false });

    expect(storage.loadBestRecord('easy')).toBeNull();

    const first = storage.recordResult('easy', 30000, 18);
    expect(first.isNewBest).toBe(true);
    expect(first.record).toEqual({ bestTimeMs: 30000, fewestMoves: 18 });

    // Better time, worse moves -> updates bestTimeMs only
    const second = storage.recordResult('easy', 25000, 22);
    expect(second.isNewBest).toBe(true);
    expect(second.record).toEqual({ bestTimeMs: 25000, fewestMoves: 18 });

    // Worse time and moves -> no change
    const third = storage.recordResult('easy', 28000, 20);
    expect(third.isNewBest).toBe(false);
    expect(third.record).toEqual({ bestTimeMs: 25000, fewestMoves: 18 });
  });

  it('degrades silently when storage throws or contains corrupted data', () => {
    const throwingBackend: StorageBackend = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };

    const storage = new SafeStorage(throwingBackend);
    storage.saveSettings({ difficulty: 'medium', soundEnabled: false });
    expect(storage.loadSettings()).toEqual({ difficulty: 'medium', soundEnabled: false });

    const corruptedBackend = new MemoryStorageBackend();
    corruptedBackend.setItem('mtf3d_settings_v1', '{not-valid-json');
    corruptedBackend.setItem('mtf3d_record_v1_easy', '{"bestTimeMs":"bad"}');
    const corruptedStorage = new SafeStorage(corruptedBackend);

    expect(corruptedStorage.loadSettings()).toEqual({
      difficulty: 'easy',
      soundEnabled: true,
    });
    expect(corruptedStorage.loadBestRecord('easy')).toBeNull();
  });

  it('serves in-memory fallback when getItem succeeds but setItem throws QuotaExceededError', () => {
    const store = new Map<string, string>();
    const quotaBackend: StorageBackend = {
      getItem: (key) => store.get(key) ?? null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };

    const storage = new SafeStorage(quotaBackend);
    storage.saveSettings({ difficulty: 'hard', soundEnabled: false });
    expect(storage.loadSettings()).toEqual({ difficulty: 'hard', soundEnabled: false });

    const outcome = storage.recordResult('hard', 45_000, 52);
    expect(outcome.isNewBest).toBe(true);
    expect(storage.loadBestRecord('hard')).toEqual({ bestTimeMs: 45_000, fewestMoves: 52 });
  });

  it('caches parsed records across repeated reads and guards non-finite or malformed values', () => {
    const getItemSpy = vi.fn((key: string): string | null => {
      if (key === 'mtf3d_record_v1_medium') {
        return '[]';
      }
      if (key === 'mtf3d_record_v1_hard') {
        return '{"bestTimeMs":1000,"fewestMoves":1.5}';
      }
      return null;
    });
    const setItemSpy = vi.fn();
    const storage = new SafeStorage({ getItem: getItemSpy, setItem: setItemSpy });

    expect(storage.loadBestRecord('medium')).toBeNull();
    expect(storage.loadBestRecord('hard')).toBeNull();

    // Non-finite recordResult inputs must NOT create or overwrite a valid personal best
    const invalidFirst = storage.recordResult('easy', Number.NaN, Number.POSITIVE_INFINITY);
    expect(invalidFirst.isNewBest).toBe(false);
    expect(storage.loadBestRecord('easy')).toBeNull();

    const validOutcome = storage.recordResult('easy', 45_000, 18);
    expect(validOutcome.isNewBest).toBe(true);

    const invalidOverwrite = storage.recordResult('easy', Number.NaN, Number.POSITIVE_INFINITY);
    expect(invalidOverwrite.isNewBest).toBe(false);
    expect(invalidOverwrite.record).toEqual({ bestTimeMs: 45_000, fewestMoves: 18 });
    expect(storage.loadBestRecord('easy')).toEqual({ bestTimeMs: 45_000, fewestMoves: 18 });

    // Repeated reads hit cache rather than re-reading backend
    getItemSpy.mockClear();
    expect(storage.loadBestRecord('easy')).toEqual(validOutcome.record);
    expect(storage.loadBestRecord('easy')).toEqual(validOutcome.record);
    expect(getItemSpy).not.toHaveBeenCalled();
  });
});

describe('exitTvApp & registerTvKeys', () => {
  it('invokes Tizen, webOS, or window.close in priority order and registers Tizen Exit key', () => {
    const tizenExit = vi.fn();
    expect(
      exitTvApp({
        tizen: { application: { getCurrentApplication: () => ({ exit: tizenExit }) } },
      }),
    ).toBe('tizen');
    expect(tizenExit).toHaveBeenCalledTimes(1);

    // LG webOS official exit via window.close() when webOSSystem is present
    const webosWinClose = vi.fn();
    expect(exitTvApp({ webOSSystem: {}, close: webosWinClose })).toBe('webos');
    expect(webosWinClose).toHaveBeenCalledTimes(1);

    // LG webOS fallback via webOSSystem.platformBack()
    const platformBack = vi.fn();
    expect(exitTvApp({ webOSSystem: { platformBack } })).toBe('webos');
    expect(platformBack).toHaveBeenCalledTimes(1);

    const winClose = vi.fn();
    expect(exitTvApp({ close: winClose })).toBe('window_close');
    expect(winClose).toHaveBeenCalledTimes(1);

    expect(exitTvApp({})).toBe('unsupported');

    // Tizen remote key registration
    const registerKey = vi.fn();
    registerTvKeys({ tizen: { tvinputdevice: { registerKey } } });
    expect(registerKey).toHaveBeenCalledWith('Exit');
  });
});
