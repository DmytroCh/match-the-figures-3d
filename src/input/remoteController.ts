export type RemoteAction =
  | 'move_left'
  | 'move_up'
  | 'move_right'
  | 'move_down'
  | 'confirm'
  | 'back'
  | 'exit';

export interface KeyEventLike {
  readonly key?: string;
  readonly keyCode?: number;
  readonly which?: number;
  readonly repeat?: boolean;
  readonly ctrlKey?: boolean;
  readonly altKey?: boolean;
  readonly metaKey?: boolean;
  preventDefault?: () => void;
}

export type RemoteActionListener = (action: RemoteAction) => void;

export interface RemoteControllerOptions {
  readonly target?: {
    addEventListener(type: 'keydown', listener: (event: KeyboardEvent) => void): void;
    removeEventListener(type: 'keydown', listener: (event: KeyboardEvent) => void): void;
  };
  readonly now?: () => number;
  /** Minimum interval (ms) between repeated directional actions when holding an arrow key. */
  readonly directionalRepeatMs?: number;
  /** Optional predicate returning true when an anchor link currently holds DOM focus. */
  readonly isLinkFocused?: () => boolean;
}

const DEFAULT_DIRECTIONAL_REPEAT_MS = 140;

const DIRECTIONAL_ACTIONS = new Set<RemoteAction>([
  'move_left',
  'move_up',
  'move_right',
  'move_down',
]);

/**
 * Normalizes modern `event.key` and legacy Smart TV `keyCode` / `which` values
 * into canonical RemoteActions (Vewd/webOS 461, Tizen 10009, Android TV/Fire TV,
 * standard arrows/Enter/Back).
 */
export function normalizeKeyEvent(event: KeyEventLike): RemoteAction | null {
  const key = event.key;
  if (key) {
    switch (key) {
      case 'ArrowLeft':
      case 'Left':
        return 'move_left';
      case 'ArrowUp':
      case 'Up':
        return 'move_up';
      case 'ArrowRight':
      case 'Right':
        return 'move_right';
      case 'ArrowDown':
      case 'Down':
        return 'move_down';
      case 'Enter':
      case ' ':
      case 'Spacebar':
      case 'Select':
      case 'Accept':
      case 'OK':
        return 'confirm';
      case 'Escape':
      case 'Backspace':
      case 'BrowserBack':
      case 'GoBack':
      case 'XF86Back':
      case 'Back':
      case 'Return':
        return 'back';
      case 'Exit':
        return 'exit';
      default:
        break;
    }
  }

  const code = event.keyCode ?? event.which;
  switch (code) {
    case 37:
      return 'move_left';
    case 38:
      return 'move_up';
    case 39:
      return 'move_right';
    case 40:
      return 'move_down';
    case 13:
    case 23: // Android TV / Fire TV DPAD_CENTER
    case 32:
      return 'confirm';
    case 4: // Android TV KEYCODE_BACK
    case 8:
    case 27:
    case 166: // BrowserBack
    case 461: // Vewd / Opera TV / LG webOS Back
    case 10009: // Samsung Tizen Return
      return 'back';
    case 10182: // Samsung Tizen Exit
      return 'exit';
    default:
      return null;
  }
}

function monotonicNow(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function defaultIsLinkFocused(): boolean {
  return (
    typeof document !== 'undefined' &&
    Boolean(document.activeElement) &&
    document.activeElement?.tagName === 'A'
  );
}

export class RemoteController {
  private readonly target: NonNullable<RemoteControllerOptions['target']>;
  private readonly now: () => number;
  private readonly directionalRepeatMs: number;
  private readonly isLinkFocused: () => boolean;
  private readonly listeners = new Set<RemoteActionListener>();
  private readonly boundHandleKeyDown: (event: KeyboardEvent) => void;

  private lastDirectionalTimestamp = -Infinity;
  private attached = false;

  public constructor(options: RemoteControllerOptions = {}) {
    this.target = options.target ?? window;
    this.now = options.now ?? monotonicNow;
    this.directionalRepeatMs =
      options.directionalRepeatMs ?? DEFAULT_DIRECTIONAL_REPEAT_MS;
    this.isLinkFocused = options.isLinkFocused ?? defaultIsLinkFocused;
    this.boundHandleKeyDown = (event: KeyboardEvent) => {
      this.handleKeyDown(event);
    };
  }

  public attach(): void {
    if (this.attached) {
      return;
    }
    this.target.addEventListener('keydown', this.boundHandleKeyDown);
    this.attached = true;
  }

  public detach(): void {
    if (!this.attached) {
      return;
    }
    this.target.removeEventListener('keydown', this.boundHandleKeyDown);
    this.attached = false;
  }

  public subscribe(listener: RemoteActionListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public dispatchKeyEvent(event: KeyEventLike): RemoteAction | null {
    return this.handleKeyDown(event);
  }

  public destroy(): void {
    this.detach();
    this.listeners.clear();
  }

  private handleKeyDown(event: KeyEventLike): RemoteAction | null {
    // Never hijack standard desktop browser shortcuts (Alt+ArrowLeft, Ctrl+Enter, Cmd+R, etc.)
    if (event.ctrlKey || event.altKey || event.metaKey) {
      return null;
    }

    const action = normalizeKeyEvent(event);
    if (!action) {
      return null;
    }

    // Defer Enter (not Space) when a desktop user explicitly focused a real <a> link
    const isEnterKey =
      event.key === 'Enter' || (event.keyCode ?? event.which) === 13;
    if (action === 'confirm' && isEnterKey && this.isLinkFocused()) {
      return null;
    }

    if (typeof event.preventDefault === 'function') {
      event.preventDefault();
    }

    // Ignore OS key-repeat for Confirm and Back to prevent accidental double-actions
    if (event.repeat && !DIRECTIONAL_ACTIONS.has(action)) {
      return null;
    }

    // Throttle held directional keys so the 3D cube rotates smoothly
    if (DIRECTIONAL_ACTIONS.has(action)) {
      const currentTime = this.now();
      if (
        event.repeat &&
        currentTime - this.lastDirectionalTimestamp < this.directionalRepeatMs
      ) {
        return null;
      }
      this.lastDirectionalTimestamp = currentTime;
    }

    for (const listener of Array.from(this.listeners)) {
      listener(action);
    }
    return action;
  }
}
