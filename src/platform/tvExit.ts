export interface TvExitEnvironment {
  readonly tizen?: {
    readonly application?: {
      getCurrentApplication?: () => { exit?: () => void };
    };
    readonly tvinputdevice?: {
      registerKey?: (keyName: string) => void;
    };
  };
  readonly webOSSystem?: {
    readonly close?: () => void;
    readonly platformBack?: () => void;
  };
  readonly close?: () => void;
}

export type TvExitResult = 'tizen' | 'webos' | 'window_close' | 'unsupported';

const TIZEN_EXTRA_KEYS = ['Exit'] as const;

/**
 * Registers non-default Smart TV remote keys required by Samsung Tizen
 * (arrows, Enter, and Return 10009 are delivered by default; Exit 10182 requires
 * explicit registration alongside the `tv.inputdevice` privilege).
 */
export function registerTvKeys(env?: TvExitEnvironment): void {
  const target: TvExitEnvironment | undefined =
    env ?? (typeof window !== 'undefined' ? window : undefined);
  const registerKey = target?.tizen?.tvinputdevice?.registerKey;
  if (typeof registerKey !== 'function') {
    return;
  }
  for (const keyName of TIZEN_EXTRA_KEYS) {
    try {
      registerKey(keyName);
    } catch {
      // Ignore platforms or emulators where a specific key is OS-reserved
    }
  }
}

/**
 * Attempts a clean platform-native application exit across Smart TV environments
 * (Samsung Tizen, LG webOS, Vewd/Opera TV) without throwing on restricted browsers.
 */
export function exitTvApp(env?: TvExitEnvironment): TvExitResult {
  const target: TvExitEnvironment | undefined =
    env ?? (typeof window !== 'undefined' ? window : undefined);
  if (!target) {
    return 'unsupported';
  }

  try {
    const tizenApp = target.tizen?.application?.getCurrentApplication?.();
    if (tizenApp && typeof tizenApp.exit === 'function') {
      tizenApp.exit();
      return 'tizen';
    }
  } catch {
    // Fall through to next platform hook
  }

  // LG webOS TV: official exit for custom confirmation dialogs is window.close(),
  // with webOSSystem.platformBack() (or legacy webOSSystem.close()) as fallback.
  if (target.webOSSystem) {
    try {
      if (typeof target.close === 'function') {
        target.close();
        return 'webos';
      }
      if (typeof target.webOSSystem.platformBack === 'function') {
        target.webOSSystem.platformBack();
        return 'webos';
      }
      if (typeof target.webOSSystem.close === 'function') {
        target.webOSSystem.close();
        return 'webos';
      }
    } catch {
      // Fall through to generic window.close
    }
  }

  try {
    if (typeof target.close === 'function') {
      target.close();
      return 'window_close';
    }
  } catch {
    return 'unsupported';
  }

  return 'unsupported';
}
