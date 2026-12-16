import { describe, expect, it, vi } from 'vitest';
import { SoundEngine, type AudioContextLike } from './soundEngine';

function createMockAudioContext(): {
  readonly ctx: AudioContextLike;
  readonly startedFreqs: number[];
  readonly resumeSpy: ReturnType<typeof vi.fn>;
  readonly closeSpy: ReturnType<typeof vi.fn>;
} {
  const startedFreqs: number[] = [];
  const resumeSpy = vi.fn();
  const closeSpy = vi.fn();

  const ctx: AudioContextLike = {
    currentTime: 1.0,
    state: 'suspended',
    destination: {},
    resume: resumeSpy,
    close: closeSpy,
    createOscillator: () => ({
      type: 'sine',
      frequency: {
        setValueAtTime: (val) => {
          startedFreqs.push(val);
        },
        exponentialRampToValueAtTime: () => undefined,
        linearRampToValueAtTime: () => undefined,
      },
      connect: () => undefined,
      start: () => undefined,
      stop: () => undefined,
    }),
    createGain: () => ({
      gain: {
        setValueAtTime: () => undefined,
        exponentialRampToValueAtTime: () => undefined,
        linearRampToValueAtTime: () => undefined,
      },
      connect: () => undefined,
    }),
  };

  return { ctx, startedFreqs, resumeSpy, closeSpy };
}

describe('SoundEngine', () => {
  it('synthesizes tones when enabled, raises match streak pitch, and respects mute', () => {
    const mock = createMockAudioContext();
    const sound = new SoundEngine({
      enabled: true,
      createContext: () => mock.ctx,
    });

    sound.unlock();
    expect(mock.resumeSpy).toHaveBeenCalledTimes(1);

    sound.playMove();
    sound.playRotate();
    sound.playFlip();
    expect(mock.startedFreqs).toHaveLength(3);

    // Consecutive matches increase chime pitch
    mock.startedFreqs.length = 0;
    sound.playMatch();
    const firstMatchRoot = mock.startedFreqs[0] ?? 0;

    mock.startedFreqs.length = 0;
    sound.playMatch();
    const secondMatchRoot = mock.startedFreqs[0] ?? 0;
    expect(secondMatchRoot).toBeGreaterThan(firstMatchRoot);

    // Mismatch resets streak back to base pitch
    sound.playMismatch();
    mock.startedFreqs.length = 0;
    sound.playMatch();
    expect(mock.startedFreqs[0]).toBeCloseTo(firstMatchRoot, 3);

    // Muted engine emits zero oscillators
    sound.setEnabled(false);
    mock.startedFreqs.length = 0;
    sound.playMove();
    sound.playWin();
    expect(mock.startedFreqs).toHaveLength(0);

    sound.destroy();
    expect(mock.closeSpy).toHaveBeenCalledTimes(1);
  });

  it('degrades silently when Web Audio API is unavailable', () => {
    const sound = new SoundEngine({
      enabled: true,
      createContext: () => null,
    });

    expect(() => {
      sound.unlock();
      sound.playMove();
      sound.playRotate();
      sound.playFlip();
      sound.playMatch();
      sound.playMismatch();
      sound.playWin();
      sound.playUiConfirm();
      sound.destroy();
    }).not.toThrow();
  });

  it('swallows rejected Promises from AudioContext.resume() and close()', async () => {
    const mock = createMockAudioContext();
    const rejectedCtx: AudioContextLike = {
      ...mock.ctx,
      resume: () => Promise.reject(new Error('Autoplay blocked')),
      close: () => Promise.reject(new Error('Close failed')),
    };

    const sound = new SoundEngine({
      enabled: true,
      createContext: () => rejectedCtx,
    });

    sound.unlock();
    sound.playMove();
    sound.destroy();

    // Flush microtask queue to ensure no unhandled rejection escapes
    await Promise.resolve();
    await Promise.resolve();
  });
});
