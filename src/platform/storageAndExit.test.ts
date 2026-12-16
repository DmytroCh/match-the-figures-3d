import { describe, expect, it, vi } from 'vitest';
import { SafeStorage, type StorageBackend } from './storage';
import { exitTvApp } from './tvExit';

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
});

describe('exitTvApp', () => {
  it('invokes Tizen, webOS, or window.close in priority order', () => {
    const tizenExit = vi.fn();
    expect(
      exitTvApp({
        tizen: { application: { getCurrentApplication: () => ({ exit: tizenExit }) } },
      }),
    ).toBe('tizen');
    expect(tizenExit).toHaveBeenCalledTimes(1);

    const webosClose = vi.fn();
    expect(exitTvApp({ webOSSystem: { close: webosClose } })).toBe('webos');
    expect(webosClose).toHaveBeenCalledTimes(1);

    const winClose = vi.fn();
    expect(exitTvApp({ close: winClose })).toBe('window_close');
    expect(winClose).toHaveBeenCalledTimes(1);

    expect(exitTvApp({})).toBe('unsupported');
  });
});
