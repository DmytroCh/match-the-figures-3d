import { afterEach, describe, expect, it, vi } from 'vitest';
import { bootstrapGame } from '../main';
import { GameEngine } from '../core/gameEngine';
import { FocusManager } from '../input/focusManager';
import { SUPPORT_BADGE_SRC, SUPPORT_QR_SRC } from './hud';
import { SUPPORT_EMAIL, TvModals } from './modals';

class FakeClassList {
  private readonly classes = new Set<string>();

  public setFromString(value: string): void {
    this.classes.clear();
    for (const token of value.split(/\s+/)) {
      if (token) {
        this.classes.add(token);
      }
    }
  }

  public toString(): string {
    return Array.from(this.classes).join(' ');
  }

  public add(...tokens: string[]): void {
    for (const token of tokens) {
      this.classes.add(token);
    }
  }

  public remove(...tokens: string[]): void {
    for (const token of tokens) {
      this.classes.delete(token);
    }
  }

  public toggle(token: string, force?: boolean): boolean {
    if (force === true) {
      this.classes.add(token);
      return true;
    }
    if (force === false) {
      this.classes.delete(token);
      return false;
    }
    if (this.classes.has(token)) {
      this.classes.delete(token);
      return false;
    }
    this.classes.add(token);
    return true;
  }

  public contains(token: string): boolean {
    return this.classes.has(token);
  }
}

class FakeElement {
  public readonly tagName: string;
  public readonly classList = new FakeClassList();
  public readonly style: Record<string, string> = {};
  public readonly children: FakeElement[] = [];
  public parentElement: FakeElement | null = null;
  public textContent = '';
  public type = '';
  public offsetWidth = 100;
  public offsetTop = 0;
  public offsetHeight = 100;
  public clientWidth = 1280;
  public clientHeight = 720;
  public scrollTop = 0;

  private readonly attrs = new Map<string, string>();
  private readonly listeners = new Map<string, Array<(event?: unknown) => void>>();
  private rawHtml = '';

  public constructor(tagName: string) {
    this.tagName = tagName.toUpperCase();
  }

  public get className(): string {
    return this.classList.toString();
  }

  public set className(value: string) {
    this.classList.setFromString(value);
  }

  public get innerHTML(): string {
    return this.rawHtml;
  }

  public set innerHTML(value: string) {
    this.rawHtml = value;
    this.children.length = 0;
  }

  public appendChild(child: FakeElement): FakeElement {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  public setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
  }

  public getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
  }

  public addEventListener(event: string, listener: (event?: unknown) => void): void {
    const list = this.listeners.get(event) ?? [];
    list.push(listener);
    this.listeners.set(event, list);
  }

  public removeEventListener(event: string, listener: (event?: unknown) => void): void {
    const list = this.listeners.get(event);
    if (!list) {
      return;
    }
    const idx = list.indexOf(listener);
    if (idx !== -1) {
      list.splice(idx, 1);
    }
  }

  public trigger(event: string, payload?: unknown): void {
    const list = this.listeners.get(event);
    if (!list) {
      return;
    }
    for (const listener of [...list]) {
      listener(payload);
    }
  }
}

function findAll(
  root: FakeElement,
  predicate: (el: FakeElement) => boolean,
): FakeElement[] {
  const results: FakeElement[] = [];
  const visit = (node: FakeElement): void => {
    if (predicate(node)) {
      results.push(node);
    }
    for (const child of node.children) {
      visit(child);
    }
  };
  visit(root);
  return results;
}

interface TestDomEnv {
  readonly root: FakeElement;
  readonly startedOscillators: number[];
  readonly dispatchKeyDown: (event: { key?: string; keyCode?: number }) => void;
  readonly dispatchResize: () => void;
}

function installFakeBrowserEnv(): TestDomEnv {
  const keyListeners = new Set<(event: KeyboardEvent) => void>();
  const resizeListeners = new Set<() => void>();
  const storageMap = new Map<string, string>();
  const startedOscillators: number[] = [];

  class FakeAudioContext {
    public readonly currentTime = 0;
    public readonly state = 'running';
    public readonly destination = {};

    public createOscillator(): {
      type: string;
      frequency: {
        setValueAtTime: (val: number) => void;
        exponentialRampToValueAtTime: () => void;
        linearRampToValueAtTime: () => void;
      };
      connect: () => void;
      start: () => void;
      stop: () => void;
    } {
      return {
        type: 'sine',
        frequency: {
          setValueAtTime: (val: number) => {
            startedOscillators.push(val);
          },
          exponentialRampToValueAtTime: () => undefined,
          linearRampToValueAtTime: () => undefined,
        },
        connect: () => undefined,
        start: () => undefined,
        stop: () => undefined,
      };
    }

    public createGain(): {
      gain: {
        setValueAtTime: () => void;
        exponentialRampToValueAtTime: () => void;
        linearRampToValueAtTime: () => void;
      };
      connect: () => void;
    } {
      return {
        gain: {
          setValueAtTime: () => undefined,
          exponentialRampToValueAtTime: () => undefined,
          linearRampToValueAtTime: () => undefined,
        },
        connect: () => undefined,
      };
    }

    public resume(): Promise<void> {
      return Promise.resolve();
    }

    public close(): Promise<void> {
      return Promise.resolve();
    }
  }

  const fakeDocument = {
    createElement: (tag: string): FakeElement => new FakeElement(tag),
    getElementById: (): null => null,
  };

  const fakeWindow = {
    location: { search: '' },
    localStorage: {
      getItem: (key: string): string | null => storageMap.get(key) ?? null,
      setItem: (key: string, value: string): void => {
        storageMap.set(key, value);
      },
    },
    AudioContext: FakeAudioContext,
    addEventListener: (type: string, listener: (event: KeyboardEvent) => void): void => {
      if (type === 'keydown') {
        keyListeners.add(listener);
      } else if (type === 'resize') {
        resizeListeners.add(listener as unknown as () => void);
      }
    },
    removeEventListener: (
      type: string,
      listener: (event: KeyboardEvent) => void,
    ): void => {
      if (type === 'keydown') {
        keyListeners.delete(listener);
      } else if (type === 'resize') {
        resizeListeners.delete(listener as unknown as () => void);
      }
    },
    setInterval: (): number => 1,
    clearInterval: (): void => undefined,
    requestAnimationFrame: (): number => 1,
    cancelAnimationFrame: (): void => undefined,
    close: vi.fn(),
  };

  vi.stubGlobal('document', fakeDocument);
  vi.stubGlobal('window', fakeWindow);

  const root = new FakeElement('div');
  return {
    root,
    startedOscillators,
    dispatchKeyDown: (event) => {
      for (const listener of keyListeners) {
        listener(event as unknown as KeyboardEvent);
      }
    },
    dispatchResize: () => {
      for (const listener of resizeListeners) {
        listener();
      }
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('App DOM & Wiring Integration', () => {
  it('ignores clicks on non-active side-wall cards instead of flipping the focused front card', () => {
    const env = installFakeBrowserEnv();
    const cleanup = bootstrapGame(env.root as unknown as HTMLElement, 'start');

    // Confirm default Easy difficulty to enter playing mode
    env.dispatchKeyDown({ key: 'Enter' });

    const sideCard = findAll(
      env.root,
      (el) => el.getAttribute('data-card-id') === 'right-0-0',
    )[0];
    const frontCard = findAll(
      env.root,
      (el) => el.getAttribute('data-card-id') === 'front-0-0',
    )[0];

    expect(sideCard).toBeDefined();
    expect(frontCard).toBeDefined();
    expect(frontCard?.classList.contains('is-open')).toBe(false);

    // Clicking a card on the side wall must NOT open the focused front card
    sideCard?.trigger('click');
    expect(frontCard?.classList.contains('is-open')).toBe(false);
    expect(sideCard?.classList.contains('is-open')).toBe(false);

    // Clicking the active front card DOES open it
    frontCard?.trigger('click');
    expect(frontCard?.classList.contains('is-open')).toBe(true);

    cleanup();
  });

  it('shows exit fallback message on Start screen Back -> Confirm Exit and keeps buttons mounted across arrow moves', () => {
    const env = installFakeBrowserEnv();
    const cleanup = bootstrapGame(env.root as unknown as HTMLElement, 'start');

    const startButtonsBefore = findAll(env.root, (el) =>
      el.classList.contains('modal-btn--preset'),
    );
    expect(startButtonsBefore).toHaveLength(4);
    expect(startButtonsBefore[0]?.classList.contains('is-focused')).toBe(true);

    // Arrow move keeps the exact same button DOM elements mounted (preserving CSS transitions)
    env.dispatchKeyDown({ key: 'ArrowDown' });
    const startButtonsAfter = findAll(env.root, (el) =>
      el.classList.contains('modal-btn--preset'),
    );
    expect(startButtonsAfter[0]).toBe(startButtonsBefore[0]);
    expect(startButtonsAfter[1]).toBe(startButtonsBefore[1]);
    expect(startButtonsAfter[1]?.classList.contains('is-focused')).toBe(true);

    // Back opens Confirm Exit; confirming Exit displays browser-close fallback note
    env.dispatchKeyDown({ key: 'Escape' });
    env.dispatchKeyDown({ key: 'ArrowRight' });
    env.dispatchKeyDown({ key: 'Enter' });

    const noteEl = findAll(env.root, (el) => el.classList.contains('modal-note'))[0];
    expect(noteEl?.textContent).toContain('close this tab safely');
    expect(noteEl?.style['display']).toBe('');

    // Pressing Back from Confirm Exit returns cleanly to Start Screen
    env.dispatchKeyDown({ key: 'Escape' });
    const startButtonsReturned = findAll(env.root, (el) =>
      el.classList.contains('modal-btn--preset'),
    );
    expect(startButtonsReturned).toHaveLength(4);

    cleanup();
  });

  it('plays one sound when unmuting and zero sounds on no-op menu keys', () => {
    const env = installFakeBrowserEnv();
    const cleanup = bootstrapGame(env.root as unknown as HTMLElement, 'start');

    // Start game -> open menu
    env.dispatchKeyDown({ key: 'Enter' });
    env.dispatchKeyDown({ key: 'Escape' });

    // On 'Resume' item, Left/Right are no-ops and must emit zero oscillators
    env.startedOscillators.length = 0;
    env.dispatchKeyDown({ key: 'ArrowLeft' });
    env.dispatchKeyDown({ key: 'ArrowRight' });
    expect(env.startedOscillators).toHaveLength(0);

    // Navigate down to Sound (resume -> restart -> difficulty -> sound)
    env.dispatchKeyDown({ key: 'ArrowDown' });
    env.dispatchKeyDown({ key: 'ArrowDown' });
    env.dispatchKeyDown({ key: 'ArrowDown' });

    // Mute -> silent
    env.startedOscillators.length = 0;
    env.dispatchKeyDown({ key: 'Enter' });
    expect(env.startedOscillators).toHaveLength(0);

    // Unmute -> exactly ONE confirm tone (not double-fired)
    env.startedOscillators.length = 0;
    env.dispatchKeyDown({ key: 'Enter' });
    expect(env.startedOscillators).toHaveLength(1);

    cleanup();
  });

  it('renders Best Moves alongside Best Time on the Victory modal and updates focus in place', () => {
    installFakeBrowserEnv();
    const engine = new GameEngine({ difficulty: 'easy' });
    const focus = new FocusManager({ engine, initialMode: 'playing' });
    const modals = new TvModals({
      onSelectStartDifficulty: () => undefined,
      onStartGame: () => undefined,
      onSelectMenuItem: () => undefined,
      onActivateMenuItem: () => undefined,
      onSelectGalleryIndex: () => undefined,
      onFocusGalleryBack: () => undefined,
      onCloseGallery: () => undefined,
      onCloseContacts: () => undefined,
      onSelectExitItem: () => undefined,
      onActivateExitItem: () => undefined,
      onSelectWinItem: () => undefined,
      onActivateWinItem: () => undefined,
    });

    focus.showWin();
    const renderWin = (): void => {
      modals.render({
        ui: focus.getState(),
        snapshot: engine.getSnapshot(),
        getBestRecord: () => ({ bestTimeMs: 42_000, fewestMoves: 14 }),
        isNewBest: true,
        exitStatusMessage: '',
      });
    };

    renderWin();
    const scrim = modals.scrimEl as unknown as FakeElement;
    const statLabels = findAll(scrim, (el) =>
      el.classList.contains('win-stat-label'),
    ).map((el) => el.textContent);
    const statValues = findAll(scrim, (el) =>
      el.classList.contains('win-stat-value'),
    ).map((el) => el.textContent);

    expect(statLabels).toEqual(['Final Time', 'Total Moves', 'Best Time', 'Best Moves']);
    expect(statValues[2]).toBe('00:42');
    expect(statValues[3]).toBe('14');

    const buttonsBefore = findAll(scrim, (el) => el.tagName === 'BUTTON');
    focus.handleAction('move_right');
    renderWin();
    const buttonsAfter = findAll(scrim, (el) => el.tagName === 'BUTTON');

    expect(buttonsAfter[0]).toBe(buttonsBefore[0]);
    expect(buttonsAfter[1]).toBe(buttonsBefore[1]);
    expect(buttonsAfter[1]?.classList.contains('is-focused')).toBe(true);

    modals.destroy();
    focus.destroy();
    engine.destroy();
  });

  it('opens Contacts from the Game Menu, displays the support email, and returns to Menu', () => {
    const env = installFakeBrowserEnv();
    const cleanup = bootstrapGame(env.root as unknown as HTMLElement, 'start');

    // Start game -> open Game Menu -> navigate to Contacts (index 5)
    env.dispatchKeyDown({ key: 'Enter' });
    env.dispatchKeyDown({ key: 'Escape' });
    for (let i = 0; i < 5; i += 1) {
      env.dispatchKeyDown({ key: 'ArrowDown' });
    }
    env.dispatchKeyDown({ key: 'Enter' });

    const emailEl = findAll(env.root, (el) => el.classList.contains('contacts-email'))[0];
    expect(emailEl?.textContent).toBe(SUPPORT_EMAIL);
    expect(emailEl?.getAttribute('href')).toBe(`mailto:${SUPPORT_EMAIL}`);

    // Pressing Enter on the focused Back button returns to Game Menu
    env.dispatchKeyDown({ key: 'Enter' });
    const menuPanel = findAll(env.root, (el) =>
      el.classList.contains('modal-panel--menu'),
    )[0];
    expect(menuPanel).toBeDefined();

    cleanup();
  });

  it('shows the Buy Me a Coffee support QR card on the left side during gameplay only', () => {
    const env = installFakeBrowserEnv();
    const cleanup = bootstrapGame(env.root as unknown as HTMLElement, 'start');

    const supportCard = findAll(env.root, (el) =>
      el.classList.contains('support-qr-card'),
    )[0];
    const badgeImg = findAll(env.root, (el) =>
      el.classList.contains('support-qr-badge'),
    )[0];
    const qrImg = findAll(env.root, (el) => el.classList.contains('support-qr-img'))[0];

    expect(supportCard).toBeDefined();
    expect(badgeImg?.getAttribute('src')).toBe(SUPPORT_BADGE_SRC);
    expect(qrImg?.getAttribute('src')).toBe(SUPPORT_QR_SRC);

    // Hidden on Start screen
    expect(supportCard?.classList.contains('is-visible')).toBe(false);

    // Visible during gameplay
    env.dispatchKeyDown({ key: 'Enter' });
    expect(supportCard?.classList.contains('is-visible')).toBe(true);

    // Hidden on Game Menu
    env.dispatchKeyDown({ key: 'Escape' });
    expect(supportCard?.classList.contains('is-visible')).toBe(false);

    // Visible again after resuming gameplay
    env.dispatchKeyDown({ key: 'Escape' });
    expect(supportCard?.classList.contains('is-visible')).toBe(true);

    cleanup();
  });

  it('rotates the cube via on-screen rotation arrows and touch/mouse swipes without flipping cards during a drag', () => {
    const env = installFakeBrowserEnv();
    const cleanup = bootstrapGame(env.root as unknown as HTMLElement, 'start');

    const stage = findAll(env.root, (el) => el.classList.contains('cube-stage'))[0]!;
    const rotateBtns = findAll(env.root, (el) =>
      el.classList.contains('cube-rotate-btn'),
    );
    expect(rotateBtns).toHaveLength(4);

    // Not interactive on Start screen
    expect(stage.classList.contains('is-playing')).toBe(false);
    const rightBtn = rotateBtns.find(
      (el) => el.getAttribute('data-rotate-dir') === 'right',
    )!;
    rightBtn.trigger('click', { stopPropagation: () => undefined });
    const activeFaceOnStart = findAll(env.root, (el) =>
      el.classList.contains('is-active-face'),
    )[0];
    expect(activeFaceOnStart?.getAttribute('data-face')).toBe('front');

    // Start game -> arrows become active and rotate the cube directly
    env.dispatchKeyDown({ key: 'Enter' });
    expect(stage.classList.contains('is-playing')).toBe(true);

    rightBtn.trigger('click', { stopPropagation: () => undefined });
    expect(
      findAll(env.root, (el) => el.classList.contains('is-active-face'))[0]?.getAttribute(
        'data-face',
      ),
    ).toBe('right');

    // Mouse drag right rolls left back to front wall and suppresses trailing card click
    stage.trigger('mousedown', { button: 0, clientX: 100, clientY: 200 });
    stage.trigger('mouseup', { clientX: 200, clientY: 205 });
    expect(
      findAll(env.root, (el) => el.classList.contains('is-active-face'))[0]?.getAttribute(
        'data-face',
      ),
    ).toBe('front');

    const frontCard = findAll(
      env.root,
      (el) => el.getAttribute('data-card-id') === 'front-0-0',
    )[0]!;
    frontCard.trigger('click');
    expect(frontCard.classList.contains('is-open')).toBe(false);

    // Touch swipe up rolls bottom face into view and suppresses trailing synthetic click
    stage.trigger('touchstart', { touches: [{ clientX: 200, clientY: 300 }] });
    stage.trigger('touchend', { changedTouches: [{ clientX: 205, clientY: 180 }] });
    expect(
      findAll(env.root, (el) => el.classList.contains('is-active-face'))[0]?.getAttribute(
        'data-face',
      ),
    ).toBe('bottom');

    const bottomCard = findAll(
      env.root,
      (el) => el.getAttribute('data-card-id') === 'bottom-0-0',
    )[0]!;
    bottomCard.trigger('click');
    expect(bottomCard.classList.contains('is-open')).toBe(false);

    // Synthetic mouseenter immediately after touch is ignored (prevents double hover+flip sound)
    const otherBottomCard = findAll(
      env.root,
      (el) => el.getAttribute('data-card-id') === 'bottom-1-1',
    )[0]!;
    env.startedOscillators.length = 0;
    otherBottomCard.trigger('mouseenter');
    expect(env.startedOscillators).toHaveLength(0);

    cleanup();
  });

  it('opens Game Menu and toggles SFX directly from clickable HUD controls on desktop and mobile', () => {
    const env = installFakeBrowserEnv();
    const cleanup = bootstrapGame(env.root as unknown as HTMLElement, 'start');

    const menuBtn = findAll(env.root, (el) => el.classList.contains('hud-menu-btn'))[0];
    const soundBadge = findAll(env.root, (el) =>
      el.classList.contains('hud-badge--sound'),
    )[0];

    expect(menuBtn).toBeDefined();
    expect(soundBadge).toBeDefined();
    // Menu button hidden on Start screen, visible during gameplay
    expect(menuBtn?.classList.contains('is-visible')).toBe(false);

    env.dispatchKeyDown({ key: 'Enter' });
    expect(menuBtn?.classList.contains('is-visible')).toBe(true);

    // Clicking SFX badge mutes and unmutes sound
    expect(soundBadge?.textContent).toBe('SFX: On');
    soundBadge?.trigger('click');
    expect(soundBadge?.textContent).toBe('SFX: Off');
    soundBadge?.trigger('click');
    expect(soundBadge?.textContent).toBe('SFX: On');

    // Clicking Menu button opens the Game Menu modal
    menuBtn?.trigger('click');
    const menuPanel = findAll(env.root, (el) =>
      el.classList.contains('modal-panel--menu'),
    )[0];
    expect(menuPanel).toBeDefined();

    // Clicking modal scrim backdrop closes the Game Menu and returns to playing
    const scrim = findAll(env.root, (el) => el.classList.contains('modal-scrim'))[0]!;
    scrim.trigger('click', { target: scrim });
    expect(scrim.classList.contains('is-visible')).toBe(false);

    cleanup();
  });

  it('moves Buy Me a Coffee into the top HUD as an expandable QR toggle when side space is too small and renders SVG rotation icons', () => {
    const env = installFakeBrowserEnv();
    const cleanup = bootstrapGame(env.root as unknown as HTMLElement, 'start');

    // Start playing
    env.dispatchKeyDown({ key: 'Enter' });

    // Rotation arrows render crisp curved SVG icons (not flat text triangles)
    const rotateBtns = findAll(env.root, (el) =>
      el.classList.contains('cube-rotate-btn'),
    );
    expect(rotateBtns).toHaveLength(4);
    for (const btn of rotateBtns) {
      expect(btn.innerHTML).toContain('<svg');
    }

    // Shrink stage to narrow mobile/pane width and trigger window resize
    const stageEl = findAll(env.root, (el) => el.classList.contains('cube-stage'))[0]!;
    stageEl.clientWidth = 370;
    stageEl.clientHeight = 620;
    const supportCard = findAll(env.root, (el) =>
      el.classList.contains('support-qr-card'),
    )[0]!;
    const hudBrand = findAll(env.root, (el) => el.classList.contains('hud-brand'))[0]!;
    const hudSupportBtn = findAll(env.root, (el) =>
      el.classList.contains('hud-support-btn'),
    )[0]!;
    const hudSupportPopover = findAll(env.root, (el) =>
      el.classList.contains('hud-support-popover'),
    )[0]!;

    expect(hudSupportBtn).toBeDefined();
    expect(hudSupportPopover).toBeDefined();
    // Popover is anchored directly to .hud-bar so its left edge stays flush with the header menu
    expect(hudSupportPopover.parentElement?.classList.contains('hud-bar')).toBe(true);

    // Simulate resize event on fake window
    env.dispatchResize();

    // Side card hidden, brand swapped for Buy Me a Coffee button
    expect(supportCard.classList.contains('is-visible')).toBe(false);
    expect(hudBrand.classList.contains('is-replaced')).toBe(true);
    expect(hudSupportBtn.classList.contains('is-visible')).toBe(true);
    expect(hudSupportPopover.classList.contains('is-open')).toBe(false);

    // Click Buy Me a Coffee button -> expands QR popover; click again -> collapses
    hudSupportBtn.trigger('click', { stopPropagation: () => undefined });
    expect(hudSupportPopover.classList.contains('is-open')).toBe(true);

    hudSupportBtn.trigger('click', { stopPropagation: () => undefined });
    expect(hudSupportPopover.classList.contains('is-open')).toBe(false);

    // Opening Game Menu collapses an expanded QR popover automatically
    hudSupportBtn.trigger('click', { stopPropagation: () => undefined });
    expect(hudSupportPopover.classList.contains('is-open')).toBe(true);
    env.dispatchKeyDown({ key: 'Escape' });
    expect(hudSupportPopover.classList.contains('is-open')).toBe(false);

    cleanup();
  });
});
