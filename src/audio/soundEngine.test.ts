import { describe, expect, it, vi } from 'vitest';
import { SoundEngine, type AudioContextLike } from './soundEngine';

function createMockAudioContext(initialState: string = 'suspended'): {
  readonly ctx: AudioContextLike;
  readonly startedFreqs: number[];
  readonly resumeSpy: ReturnType<typeof vi.fn>;
  readonly closeSpy: ReturnType<typeof vi.fn>;
  readonly disconnectSpy: ReturnType<typeof vi.fn>;
  readonly triggerAllEnded: () => void;
  setState: (state: string) => void;
} {
  const startedFreqs: number[] = [];
  const endedCallbacks: Array<() => void> = [];
  let state = initialState;
  const resumeSpy = vi.fn(() => {
    state = 'running';
    return Promise.resolve();
  });
  const closeSpy = vi.fn(() => {
    state = 'closed';
    return Promise.resolve();
  });
  const disconnectSpy = vi.fn();

  const ctx: AudioContextLike = {
    currentTime: 1.0,
    get state(): string {
      return state;
    },
    destination: {},
    resume: resumeSpy,
    close: closeSpy,
    createOscillator: () => {
      const osc = {
        type: 'sine' as OscillatorType,
        onended: null as (() => void) | null,
        frequency: {
          setValueAtTime: (val: number) => {
            startedFreqs.push(val);
          },
          exponentialRampToValueAtTime: () => undefined,
          linearRampToValueAtTime: () => undefined,
        },
        connect: () => undefined,
        disconnect: disconnectSpy,
        start: () => undefined,
        stop: () => {
          endedCallbacks.push(() => osc.onended?.());
        },
      };
      return osc;
    },
    createGain: () => ({
      gain: {
        setValueAtTime: () => undefined,
        exponentialRampToValueAtTime: () => undefined,
        linearRampToValueAtTime: () => undefined,
      },
      connect: () => undefined,
      disconnect: disconnectSpy,
    }),
  };

  return {
    ctx,
    startedFreqs,
    resumeSpy,
    closeSpy,
    disconnectSpy,
    triggerAllEnded: () => {
      const copy = endedCallbacks.splice(0);
      for (const cb of copy) {
        cb();
      }
    },
    setState: (next: string) => {
      state = next;
    },
  };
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

  it('does not queue oscillators while suspended, recovers iOS interrupted state, memoizes null context, and disconnects nodes onended', () => {
    const suspendedMock = createMockAudioContext('suspended');
    // Override resume to stay suspended (simulating blocked autoplay before user gesture)
    const blockedCtx: AudioContextLike = {
      ...suspendedMock.ctx,
      get state(): string {
        return 'suspended';
      },
      resume: () => Promise.resolve(),
    };
    const blockedSound = new SoundEngine({
      enabled: true,
      createContext: () => blockedCtx,
    });
    blockedSound.playMove();
    blockedSound.playFlip();
    expect(suspendedMock.startedFreqs).toHaveLength(0);
    blockedSound.destroy();

    // iOS 'interrupted' state must be resumed on unlock() and nodes disconnected onended
    const iosMock = createMockAudioContext('interrupted');
    const iosSound = new SoundEngine({
      enabled: true,
      createContext: () => iosMock.ctx,
    });
    iosSound.unlock();
    expect(iosMock.resumeSpy).toHaveBeenCalledTimes(1);
    iosSound.playFlip();
    expect(iosMock.startedFreqs).toHaveLength(1);
    iosMock.triggerAllEnded();
    expect(iosMock.disconnectSpy).toHaveBeenCalledTimes(2);
    iosSound.destroy();

    // Permanent unavailability is memoized (no repeated constructor calls)
    const nullFactory = vi.fn(() => null);
    const unavailableSound = new SoundEngine({ enabled: true, createContext: nullFactory });
    unavailableSound.unlock();
    unavailableSound.playMove();
    unavailableSound.playFlip();
    expect(nullFactory).toHaveBeenCalledTimes(1);
  });

  it('gives platform mute priority over local sound setting and restores audio once cleared', () => {
    const mock = createMockAudioContext('suspended');
    const sound = new SoundEngine({
      enabled: true,
      createContext: () => mock.ctx,
    });

    sound.setPlatformMuted(true);
    expect(sound.isEffectivelyEnabled()).toBe(false);
    sound.unlock();
    expect(mock.resumeSpy).not.toHaveBeenCalled();

    sound.setEnabled(true);
    sound.playMove();
    sound.playUiConfirm();
    expect(mock.startedFreqs).toHaveLength(0);

    sound.setPlatformMuted(false);
    expect(sound.isEffectivelyEnabled()).toBe(true);
    sound.unlock();
    expect(mock.resumeSpy).toHaveBeenCalledTimes(1);
    sound.playFlip();
    expect(mock.startedFreqs).toHaveLength(1);

    sound.destroy();
  });
});
