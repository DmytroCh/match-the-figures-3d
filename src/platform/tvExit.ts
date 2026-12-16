export interface TvExitEnvironment {
  readonly tizen?: {
    readonly application?: {
      getCurrentApplication?: () => { exit?: () => void };
    };
  };
  readonly webOSSystem?: {
    readonly close?: () => void;
  };
  readonly close?: () => void;
}

export type TvExitResult = 'tizen' | 'webos' | 'window_close' | 'unsupported';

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

  try {
    if (target.webOSSystem && typeof target.webOSSystem.close === 'function') {
      target.webOSSystem.close();
      return 'webos';
    }
  } catch {
    // Fall through to window.close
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
