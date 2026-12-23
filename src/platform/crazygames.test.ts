import { describe, expect, it, vi } from 'vitest';
import {
  CrazyGamesBridge,
  type CrazyGamesSettings,
  type CrazyGamesSettingsListener,
  type CrazyGamesWindowLike,
} from './crazygames';
import { createPlatformTargetConfig } from './targetConfig';

function createMockSdkWindow(options: {
  environment?: string;
  initialMute?: boolean;
  deviceType?: string;
  initReject?: boolean;
  deferInit?: boolean;
} = {}): {
  readonly win: CrazyGamesWindowLike;
  readonly spies: {
    readonly init: ReturnType<typeof vi.fn>;
    readonly loadingStart: ReturnType<typeof vi.fn>;
    readonly loadingStop: ReturnType<typeof vi.fn>;
    readonly gameplayStart: ReturnType<typeof vi.fn>;
    readonly gameplayStop: ReturnType<typeof vi.fn>;
    readonly happytime: ReturnType<typeof vi.fn>;
    readonly addSettingsChangeListener: ReturnType<typeof vi.fn>;
    readonly removeSettingsChangeListener: ReturnType<typeof vi.fn>;
  };
  readonly emitSettings: (next: CrazyGamesSettings) => void;
  readonly resolveInit: () => void;
} {
  let resolveInitFn: (() => void) | null = null;
  const listeners = new Set<CrazyGamesSettingsListener>();

  const init = vi.fn(() => {
    if (options.initReject) {
      return Promise.reject(new Error('SDK unavailable'));
    }
    if (options.deferInit) {
      return new Promise<void>((resolve) => {
        resolveInitFn = resolve;
      });
    }
    return Promise.resolve();
  });

  const loadingStart = vi.fn();
  const loadingStop = vi.fn();
  const gameplayStart = vi.fn();
  const gameplayStop = vi.fn();
  const happytime = vi.fn();
  const addSettingsChangeListener = vi.fn((listener: CrazyGamesSettingsListener) => {
    listeners.add(listener);
  });
  const removeSettingsChangeListener = vi.fn((listener: CrazyGamesSettingsListener) => {
    listeners.delete(listener);
  });

  const win: CrazyGamesWindowLike = {
    CrazyGames: {
      SDK: {
        environment: options.environment ?? 'local',
        init,
        game: {
          settings:
            options.initialMute !== undefined
              ? { muteAudio: options.initialMute }
              : { muteAudio: false },
          systemInfo: {
            device: { type: options.deviceType ?? 'desktop' },
          },
          loadingStart,
          loadingStop,
          gameplayStart,
          gameplayStop,
          happytime,
          addSettingsChangeListener,
          removeSettingsChangeListener,
        },
      },
    },
  };

  return {
    win,
    spies: {
      init,
      loadingStart,
      loadingStop,
      gameplayStart,
      gameplayStop,
      happytime,
      addSettingsChangeListener,
      removeSettingsChangeListener,
    },
    emitSettings: (next: CrazyGamesSettings) => {
      for (const listener of Array.from(listeners)) {
        listener(next);
      }
    },
    resolveInit: () => {
      resolveInitFn?.();
    },
  };
}

describe('PlatformTargetConfig', () => {
  it('enables TV/support/exit features in standard mode and disables them in crazygames mode', () => {
    const standard = createPlatformTargetConfig('standard');
    expect(standard.target).toBe('standard');
    expect(standard.enableSupportWidget).toBe(true);
    expect(standard.allowExit).toBe(true);
    expect(standard.enableCrazyGamesSdk).toBe(false);
    expect(standard.useWebControlsCopy).toBe(false);
    expect(standard.enableIframeInputGuards).toBe(false);

    const crazy = createPlatformTargetConfig('crazygames');
    expect(crazy.target).toBe('crazygames');
    expect(crazy.enableSupportWidget).toBe(false);
    expect(crazy.allowExit).toBe(false);
    expect(crazy.enableCrazyGamesSdk).toBe(true);
    expect(crazy.useWebControlsCopy).toBe(true);
    expect(crazy.enableIframeInputGuards).toBe(true);
  });
});

describe('CrazyGamesBridge', () => {
  it('initializes SDK v3, reports loading/gameplay lifecycle idempotently, syncs muteAudio, and cleans up on destroy', async () => {
    const mock = createMockSdkWindow({
      environment: 'crazygames',
      initialMute: true,
      deviceType: 'mobile',
    });
    const muteUpdates: boolean[] = [];
    const deviceTypes: string[] = [];

    const bridge = new CrazyGamesBridge({
      win: mock.win,
      onPlatformMuteChange: (muted) => muteUpdates.push(muted),
      onDeviceType: (type) => deviceTypes.push(type),
    });

    const active = await bridge.start();
    expect(active).toBe(true);
    expect(bridge.isActive()).toBe(true);
    expect(mock.spies.init).toHaveBeenCalledTimes(1);
    expect(mock.spies.loadingStart).toHaveBeenCalledTimes(1);
    expect(mock.spies.loadingStop).not.toHaveBeenCalled();
    expect(muteUpdates).toEqual([true]);
    expect(deviceTypes).toEqual(['mobile']);

    bridge.markLoadingComplete();
    bridge.markLoadingComplete();
    expect(mock.spies.loadingStop).toHaveBeenCalledTimes(1);

    // Idempotent gameplayStart / gameplayStop
    bridge.setGameplayActive(true);
    bridge.setGameplayActive(true);
    expect(mock.spies.gameplayStart).toHaveBeenCalledTimes(1);
    expect(mock.spies.gameplayStop).toHaveBeenCalledTimes(0);

    bridge.triggerHappytime();
    expect(mock.spies.happytime).toHaveBeenCalledTimes(1);

    // Dynamic platform settings listener
    mock.emitSettings({ muteAudio: false });
    mock.emitSettings({ muteAudio: false });
    mock.emitSettings({ muteAudio: true });
    expect(muteUpdates).toEqual([true, false, true]);

    // Destroy stops active gameplay and detaches listener
    bridge.destroy();
    expect(mock.spies.gameplayStop).toHaveBeenCalledTimes(1);
    expect(mock.spies.removeSettingsChangeListener).toHaveBeenCalledTimes(1);

    // Subsequent settings events are ignored after destroy
    mock.emitSettings({ muteAudio: false });
    expect(muteUpdates).toEqual([true, false, true]);
  });

  it('queues loadingStop, gameplayStart, and happytime until asynchronous SDK.init() finishes', async () => {
    const mock = createMockSdkWindow({ deferInit: true });
    const bridge = new CrazyGamesBridge({ win: mock.win });

    const startPromise = bridge.start();
    bridge.markLoadingComplete();
    bridge.setGameplayActive(true);
    bridge.triggerHappytime();

    expect(mock.spies.loadingStart).not.toHaveBeenCalled();
    expect(mock.spies.gameplayStart).not.toHaveBeenCalled();
    expect(mock.spies.happytime).not.toHaveBeenCalled();

    mock.resolveInit();
    expect(await startPromise).toBe(true);

    expect(mock.spies.loadingStart).toHaveBeenCalledTimes(1);
    expect(mock.spies.loadingStop).toHaveBeenCalledTimes(1);
    expect(mock.spies.gameplayStart).toHaveBeenCalledTimes(1);
    expect(mock.spies.happytime).toHaveBeenCalledTimes(1);

    bridge.destroy();
  });

  it('safely no-ops when SDK is missing, disabled, or init() rejects', async () => {
    const missingBridge = new CrazyGamesBridge({ win: {} });
    expect(await missingBridge.start()).toBe(false);
    expect(missingBridge.isActive()).toBe(false);
    missingBridge.setGameplayActive(true);
    missingBridge.triggerHappytime();
    missingBridge.destroy();

    const disabledMock = createMockSdkWindow({ environment: 'disabled' });
    const disabledBridge = new CrazyGamesBridge({ win: disabledMock.win });
    expect(await disabledBridge.start()).toBe(false);
    expect(disabledMock.spies.init).not.toHaveBeenCalled();
    expect(disabledMock.spies.loadingStart).not.toHaveBeenCalled();
    disabledBridge.setGameplayActive(true);
    expect(disabledMock.spies.gameplayStart).not.toHaveBeenCalled();
    disabledBridge.destroy();

    const failingMock = createMockSdkWindow({ initReject: true });
    const failingBridge = new CrazyGamesBridge({ win: failingMock.win });
    expect(await failingBridge.start()).toBe(false);
    expect(failingBridge.isActive()).toBe(false);
    failingBridge.destroy();
  });
});
