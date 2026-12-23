export type CrazyGamesEnvironment = 'crazygames' | 'local' | 'disabled';
export type CrazyGamesDeviceType = 'desktop' | 'tablet' | 'mobile';

export interface CrazyGamesSettings {
  readonly muteAudio?: boolean;
  readonly disableChat?: boolean;
}

export type CrazyGamesSettingsListener = (settings: CrazyGamesSettings) => void;

export interface CrazyGamesSystemInfo {
  readonly device?: {
    readonly type?: string;
  };
}

export interface CrazyGamesGameModule {
  readonly settings?: CrazyGamesSettings;
  readonly systemInfo?: CrazyGamesSystemInfo;
  loadingStart?: () => void;
  loadingStop?: () => void;
  gameplayStart?: () => void;
  gameplayStop?: () => void;
  happytime?: () => Promise<void> | void;
  addSettingsChangeListener?: (listener: CrazyGamesSettingsListener) => void;
  removeSettingsChangeListener?: (listener: CrazyGamesSettingsListener) => void;
}

export interface CrazyGamesSdkLike {
  readonly environment?: string;
  init?: () => Promise<void> | void;
  readonly game?: CrazyGamesGameModule;
}

export interface CrazyGamesWindowLike {
  readonly CrazyGames?: {
    readonly SDK?: CrazyGamesSdkLike;
  };
}

export interface CrazyGamesBridgeOptions {
  readonly win?: CrazyGamesWindowLike | undefined;
  readonly onPlatformMuteChange?: ((muted: boolean) => void) | undefined;
  readonly onDeviceType?: ((deviceType: CrazyGamesDeviceType) => void) | undefined;
}

function swallowPromise(result: unknown): void {
  if (
    result !== null &&
    typeof result === 'object' &&
    'catch' in result &&
    typeof (result as { catch?: unknown }).catch === 'function'
  ) {
    (result as Promise<unknown>).catch(() => undefined);
  }
}

function safeCall(fn: (() => unknown) | undefined): void {
  if (typeof fn !== 'function') {
    return;
  }
  try {
    swallowPromise(fn());
  } catch {
    // Never let third-party portal SDK errors interrupt gameplay
  }
}

function normalizeDeviceType(raw: string | undefined): CrazyGamesDeviceType | null {
  if (raw === 'desktop' || raw === 'tablet' || raw === 'mobile') {
    return raw;
  }
  return null;
}

/**
 * Lightweight, non-ad CrazyGames HTML5 SDK v3 bridge for Basic Launch.
 * Handles asynchronous initialization, loading/gameplay lifecycle hooks,
 * platform muteAudio sync (taking priority over local audio toggles),
 * and celebratory happytime() calls — with zero ad requests and safe no-op
 * degradation whenever the SDK is absent or in the `disabled` environment.
 */
export class CrazyGamesBridge {
  private readonly win: CrazyGamesWindowLike | undefined;
  private readonly onPlatformMuteChange: ((muted: boolean) => void) | undefined;
  private readonly onDeviceType: ((deviceType: CrazyGamesDeviceType) => void) | undefined;

  private sdk: CrazyGamesSdkLike | null = null;
  private initialized = false;
  private destroyed = false;
  private loadingCompleted = false;
  private loadingReportedComplete = false;
  private desiredGameplayActive = false;
  private reportedGameplayActive = false;
  private pendingHappytime = false;
  private lastReportedMute: boolean | null = null;
  private settingsListener: CrazyGamesSettingsListener | null = null;

  public constructor(options: CrazyGamesBridgeOptions = {}) {
    this.win =
      options.win !== undefined
        ? options.win
        : typeof window !== 'undefined'
          ? (window as unknown as CrazyGamesWindowLike)
          : undefined;
    this.onPlatformMuteChange = options.onPlatformMuteChange;
    this.onDeviceType = options.onDeviceType;
  }

  public start(): Promise<boolean> {
    if (this.destroyed) {
      return Promise.resolve(false);
    }
    return this.initialize();
  }

  public isActive(): boolean {
    return this.initialized && !this.destroyed && this.sdk !== null;
  }

  public markLoadingComplete(): void {
    this.loadingCompleted = true;
    if (this.isActive() && !this.loadingReportedComplete) {
      this.loadingReportedComplete = true;
      safeCall(() => this.sdk?.game?.loadingStop?.());
    }
  }

  public setGameplayActive(active: boolean): void {
    this.desiredGameplayActive = active;
    if (!this.isActive()) {
      return;
    }
    this.flushGameplayState();
  }

  public triggerHappytime(): void {
    if (this.destroyed) {
      return;
    }
    if (!this.isActive()) {
      this.pendingHappytime = true;
      return;
    }
    safeCall(() => this.sdk?.game?.happytime?.());
  }

  public destroy(): void {
    if (this.destroyed) {
      return;
    }
    if (this.isActive()) {
      if (this.reportedGameplayActive) {
        this.reportedGameplayActive = false;
        safeCall(() => this.sdk?.game?.gameplayStop?.());
      }
      if (this.settingsListener) {
        const listener = this.settingsListener;
        this.settingsListener = null;
        safeCall(() => this.sdk?.game?.removeSettingsChangeListener?.(listener));
      }
    }
    this.destroyed = true;
    this.initialized = false;
    this.sdk = null;
    this.pendingHappytime = false;
  }

  private async initialize(): Promise<boolean> {
    const candidate = this.win?.CrazyGames?.SDK;
    if (!candidate) {
      return false;
    }
    if (candidate.environment === 'disabled') {
      return false;
    }

    try {
      if (typeof candidate.init === 'function') {
        await candidate.init();
      }
    } catch {
      return false;
    }

    if (this.destroyed || candidate.environment === 'disabled') {
      return false;
    }

    this.sdk = candidate;
    this.initialized = true;

    const game = candidate.game;
    if (game) {
      this.applyMuteSetting(game.settings?.muteAudio);

      const deviceType = normalizeDeviceType(game.systemInfo?.device?.type);
      if (deviceType) {
        this.onDeviceType?.(deviceType);
      }

      if (typeof game.addSettingsChangeListener === 'function') {
        const listener: CrazyGamesSettingsListener = (nextSettings) => {
          if (this.destroyed) {
            return;
          }
          this.applyMuteSetting(nextSettings.muteAudio);
        };
        this.settingsListener = listener;
        safeCall(() => game.addSettingsChangeListener?.(listener));
      }

      safeCall(() => game.loadingStart?.());
      if (this.loadingCompleted && !this.loadingReportedComplete) {
        this.loadingReportedComplete = true;
        safeCall(() => game.loadingStop?.());
      }
    }

    this.flushGameplayState();

    if (this.pendingHappytime) {
      this.pendingHappytime = false;
      safeCall(() => this.sdk?.game?.happytime?.());
    }

    return true;
  }

  private applyMuteSetting(muteAudio: boolean | undefined): void {
    if (typeof muteAudio !== 'boolean') {
      return;
    }
    if (this.lastReportedMute === muteAudio) {
      return;
    }
    this.lastReportedMute = muteAudio;
    this.onPlatformMuteChange?.(muteAudio);
  }

  private flushGameplayState(): void {
    if (!this.isActive() || this.desiredGameplayActive === this.reportedGameplayActive) {
      return;
    }
    this.reportedGameplayActive = this.desiredGameplayActive;
    if (this.reportedGameplayActive) {
      safeCall(() => this.sdk?.game?.gameplayStart?.());
    } else {
      safeCall(() => this.sdk?.game?.gameplayStop?.());
    }
  }
}
