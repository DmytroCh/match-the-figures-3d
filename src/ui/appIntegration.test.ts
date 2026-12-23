import { afterEach, describe, expect, it, vi } from 'vitest';
import { bootstrapGame } from '../main';
import { GameEngine } from '../core/gameEngine';
import { FocusManager } from '../input/focusManager';
import type { CrazyGamesSettings, CrazyGamesSettingsListener } from '../platform/crazygames';
import { createPlatformTargetConfig } from '../platform/targetConfig';
import {
  type FakeElement,
  findAll,
  installFakeBrowserEnv,
} from '../test-utils/fakeDom';
import { SUPPORT_BADGE_SRC, SUPPORT_QR_SRC } from './hud';
import { SUPPORT_EMAIL, TvModals } from './modals';

afterEach(() => {
  vi.useRealTimers();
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
    expect(emailEl?.tagName).toBe('SPAN');
    expect(emailEl?.textContent).toBe(SUPPORT_EMAIL);
    expect(emailEl?.getAttribute('href')).toBeNull();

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

    // Synthetic mouseover immediately after touch is ignored (prevents double hover+flip sound)
    const otherBottomCard = findAll(
      env.root,
      (el) => el.getAttribute('data-card-id') === 'bottom-1-1',
    )[0]!;
    env.startedOscillators.length = 0;
    otherBottomCard.trigger('mouseover');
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

  it('auto-pauses on document visibilitychange, injects zero third-party scripts, and cleans up all listeners/DOM on dispose()', () => {
    const env = installFakeBrowserEnv();
    const cleanup = bootstrapGame(env.root as unknown as HTMLElement, 'start');

    // Strictly offline: zero third-party scripts injected into document.head
    expect(env.doc.head.children).toHaveLength(0);

    // Start playing
    env.dispatchKeyDown({ key: 'Enter' });
    const scrim = findAll(env.root, (el) => el.classList.contains('modal-scrim'))[0]!;
    expect(scrim.getAttribute('aria-hidden')).toBe('true');

    // Switching tabs / backgrounding TV app auto-pauses into Game Menu
    env.doc.hidden = true;
    env.doc.dispatchEvent('visibilitychange');
    expect(scrim.classList.contains('is-visible')).toBe(true);
    expect(scrim.getAttribute('aria-hidden')).toBe('false');
    expect(scrim.getAttribute('aria-labelledby')).toBeTruthy();

    // Document-level Tab trap prevents focus from escaping while modal is open (even when activeElement is body/null)
    const tabPrevent = vi.fn();
    env.doc.dispatchEvent('keydown', { key: 'Tab', preventDefault: tabPrevent });
    expect(tabPrevent).toHaveBeenCalledTimes(1);

    // Closing Menu resumes; Tab is no longer trapped and bfcache pagehide does not throw
    env.doc.hidden = false;
    env.dispatchKeyDown({ key: 'Escape' });
    expect(scrim.getAttribute('aria-hidden')).toBe('true');
    const tabAfterClose = vi.fn();
    env.doc.dispatchEvent('keydown', { key: 'Tab', preventDefault: tabAfterClose });
    expect(tabAfterClose).not.toHaveBeenCalled();
    env.dispatchWindowEvent('pagehide', { persisted: true });

    // Sound badge is a semantic <button> with aria-pressed
    const soundBadge = findAll(env.root, (el) =>
      el.classList.contains('hud-badge--sound'),
    )[0]!;
    expect(soundBadge.tagName).toBe('BUTTON');
    expect(soundBadge.getAttribute('aria-pressed')).toBe('true');

    // Full teardown removes all listeners and clears mounted root shell
    cleanup();
    expect(env.getWindowListenerCount()).toBe(0);
    expect(env.doc.getListenerCount()).toBe(0);
    expect(env.root.children).toHaveLength(0);
    expect(env.root.classList.contains('is-touch-device')).toBe(false);
  });

  it('dismisses open HUD QR popover on outside click without flipping underlying card or getting blocked by rotate buttons', () => {
    const env = installFakeBrowserEnv({ innerWidth: 370, innerHeight: 620 });
    const cleanup = bootstrapGame(env.root as unknown as HTMLElement, 'start');
    env.dispatchKeyDown({ key: 'Enter' });

    const stageEl = findAll(env.root, (el) => el.classList.contains('cube-stage'))[0]!;
    stageEl.clientWidth = 370;
    stageEl.clientHeight = 620;
    env.dispatchResize(370, 620);

    const hudSupportBtn = findAll(env.root, (el) =>
      el.classList.contains('hud-support-btn'),
    )[0]!;
    const hudSupportPopover = findAll(env.root, (el) =>
      el.classList.contains('hud-support-popover'),
    )[0]!;
    const frontCard = findAll(
      env.root,
      (el) => el.getAttribute('data-card-id') === 'front-0-0',
    )[0]!;
    const rightBtn = findAll(
      env.root,
      (el) => el.getAttribute('data-rotate-dir') === 'right',
    )[0]!;

    // Open popover, then click underlying card -> closes popover WITHOUT flipping card
    hudSupportBtn.trigger('click');
    expect(hudSupportPopover.classList.contains('is-open')).toBe(true);
    frontCard.trigger('click');
    expect(hudSupportPopover.classList.contains('is-open')).toBe(false);
    expect(frontCard.classList.contains('is-open')).toBe(false);

    // Open popover, then click rotate button -> closes popover WITHOUT rotating cube
    hudSupportBtn.trigger('click');
    expect(hudSupportPopover.classList.contains('is-open')).toBe(true);
    rightBtn.trigger('click');
    expect(hudSupportPopover.classList.contains('is-open')).toBe(false);
    expect(
      findAll(env.root, (el) => el.classList.contains('is-active-face'))[0]?.getAttribute(
        'data-face',
      ),
    ).toBe('front');

    cleanup();
  });

  it('renders Contacts email as non-navigating text on Smart TVs and supports ?gallery=1 startup + zero hover audio blast', () => {
    const env = installFakeBrowserEnv({
      initialAudioState: 'suspended',
      userAgent: 'Mozilla/5.0 (SMART-TV; Linux; Tizen 5.0) AppleWebKit/537.36',
    });
    const cleanup = bootstrapGame(env.root as unknown as HTMLElement, 'gallery');

    // Launched directly in gallery mode; passive mouseover must not queue audio tones while suspended
    const galleryItems = findAll(env.root, (el) => el.classList.contains('gallery-item'));
    expect(galleryItems).toHaveLength(75);
    galleryItems[2]?.trigger('mouseover');
    expect(env.startedOscillators).toHaveLength(0);

    // Back from ?gallery=1 returns to Start Screen
    env.dispatchKeyDown({ key: 'Escape' });
    expect(findAll(env.root, (el) => el.classList.contains('modal-panel--start'))).toHaveLength(1);

    // Enter gameplay -> Menu -> Contacts -> email is a non-navigating <span> on Tizen Smart TV
    env.dispatchKeyDown({ key: 'Enter' });
    env.dispatchKeyDown({ key: 'Escape' });
    for (let i = 0; i < 5; i += 1) {
      env.dispatchKeyDown({ key: 'ArrowDown' });
    }
    env.dispatchKeyDown({ key: 'Enter' });
    const emailEl = findAll(env.root, (el) => el.classList.contains('contacts-email'))[0]!;
    expect(emailEl.tagName).toBe('SPAN');
    expect(emailEl.getAttribute('href')).toBeNull();
    expect(emailEl.textContent).toBe(SUPPORT_EMAIL);

    cleanup();
  });

  it('transitions Win -> Menu (Back to Summary) -> Win cleanly', () => {
    installFakeBrowserEnv();
    const engine = new GameEngine({ difficulty: 'easy', rng: () => 0.1 });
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

    // Solve all 12 pairs to reach won phase
    while (engine.getPhase() !== 'won') {
      const snap = engine.getSnapshot();
      const first = snap.cards.find((c) => c.visibility === 'closed')!;
      const second = snap.cards.find(
        (c) => c.id !== first.id && c.figureId === first.figureId,
      )!;
      const rotateTo = (targetFace: string): void => {
        const dirs = ['right', 'right', 'right', 'up', 'down', 'down'] as const;
        for (const d of dirs) {
          if (engine.getSnapshot().activeFace === targetFace) {
            return;
          }
          engine.rotateCube(d);
        }
      };
      rotateTo(first.face);
      engine.openCardById(first.id);
      rotateTo(second.face);
      engine.openCardById(second.id);
    }

    focus.showWin();
    // Open Menu from Victory summary -> Resume button relabels to "Back to Summary"
    focus.handleAction('back');
    expect(focus.getState().mode).toBe('menu');
    modals.render({
      ui: focus.getState(),
      snapshot: engine.getSnapshot(),
      getBestRecord: () => null,
      isNewBest: false,
      exitStatusMessage: '',
    });
    const menuText = findAll(
      modals.scrimEl as unknown as FakeElement,
      (el) => el.classList.contains('modal-btn'),
    )[0]?.children[0]?.textContent;
    expect(menuText).toBe('Back to Summary');

    // Pressing Back from Menu returns to Victory summary ('won')
    focus.handleAction('back');
    expect(focus.getState().mode).toBe('won');

    modals.destroy();
    focus.destroy();
    engine.destroy();
  });

  it('configures CrazyGames Basic Launch mode without Buy Me a Coffee or Exit, guards iframe input, and wires SDK v3 lifecycle & muteAudio', async () => {
    const env = installFakeBrowserEnv();
    const settingsListeners = new Set<CrazyGamesSettingsListener>();
    const sdkSpies = {
      init: vi.fn(() => Promise.resolve()),
      loadingStart: vi.fn(),
      loadingStop: vi.fn(),
      gameplayStart: vi.fn(),
      gameplayStop: vi.fn(),
      happytime: vi.fn(),
      addSettingsChangeListener: vi.fn((listener: CrazyGamesSettingsListener) => {
        settingsListeners.add(listener);
      }),
      removeSettingsChangeListener: vi.fn((listener: CrazyGamesSettingsListener) => {
        settingsListeners.delete(listener);
      }),
    };
    env.win['CrazyGames'] = {
      SDK: {
        environment: 'local',
        init: sdkSpies.init,
        game: {
          settings: { muteAudio: false },
          systemInfo: { device: { type: 'desktop' } },
          loadingStart: sdkSpies.loadingStart,
          loadingStop: sdkSpies.loadingStop,
          gameplayStart: sdkSpies.gameplayStart,
          gameplayStop: sdkSpies.gameplayStop,
          happytime: sdkSpies.happytime,
          addSettingsChangeListener: sdkSpies.addSettingsChangeListener,
          removeSettingsChangeListener: sdkSpies.removeSettingsChangeListener,
        },
      },
    };

    const cleanup = bootstrapGame(
      env.root as unknown as HTMLElement,
      'start',
      createPlatformTargetConfig('crazygames'),
    );

    // Flush async SDK.init()
    await Promise.resolve();
    await Promise.resolve();

    expect(env.root.classList.contains('is-crazygames')).toBe(true);
    expect(sdkSpies.init).toHaveBeenCalledTimes(1);
    expect(sdkSpies.loadingStart).toHaveBeenCalledTimes(1);
    expect(sdkSpies.loadingStop).toHaveBeenCalledTimes(1);
    expect(sdkSpies.gameplayStart).not.toHaveBeenCalled();

    // Zero Buy Me a Coffee elements or <img> tags mounted in CrazyGames mode
    expect(findAll(env.root, (el) => el.classList.contains('support-qr-card'))).toHaveLength(0);
    expect(findAll(env.root, (el) => el.classList.contains('hud-support-btn'))).toHaveLength(0);
    expect(findAll(env.root, (el) => el.tagName === 'IMG')).toHaveLength(0);

    // Web controls legend on Start Screen omits Exit
    const startLegendText = findAll(env.root, (el) => el.classList.contains('legend-item'))
      .map((el) => el.children.map((c) => c.textContent).join(' '))
      .join(' | ');
    expect(startLegendText).toContain('Click / Enter');
    expect(startLegendText).not.toContain('Exit');

    // Escape on Start Screen does NOT open Confirm Exit
    env.dispatchKeyDown({ key: 'Escape' });
    expect(findAll(env.root, (el) => el.classList.contains('modal-panel--start'))).toHaveLength(1);

    // Start playing -> gameplayStart fired + web playing legend shown
    env.dispatchKeyDown({ key: 'Enter' });
    expect(sdkSpies.gameplayStart).toHaveBeenCalledTimes(1);
    const playLegendText = findAll(env.root, (el) => el.classList.contains('legend-item'))
      .map((el) => el.children.map((c) => c.textContent).join(' '))
      .join(' | ');
    expect(playLegendText).toContain('Drag / Arrows');

    // Context menu prevented; wheel prevented on cube stage
    const ctxPrevent = vi.fn();
    env.dispatchWindowEvent('contextmenu', { preventDefault: ctxPrevent });
    expect(ctxPrevent).toHaveBeenCalledTimes(1);

    const stageEl = findAll(env.root, (el) => el.classList.contains('cube-stage'))[0]!;
    const stageWheelPrevent = vi.fn();
    env.dispatchWindowEvent('wheel', { target: stageEl, preventDefault: stageWheelPrevent });
    expect(stageWheelPrevent).toHaveBeenCalledTimes(1);

    // Open Game Menu -> gameplayStop fired, 6 menu items (no Exit App)
    env.dispatchKeyDown({ key: 'Escape' });
    expect(sdkSpies.gameplayStop).toHaveBeenCalledTimes(1);
    const menuBtns = findAll(env.root, (el) => el.classList.contains('modal-btn'));
    expect(menuBtns).toHaveLength(6);
    expect(menuBtns.some((b) => b.textContent.includes('Exit'))).toBe(false);

    // Open Figures Gallery -> wheel inside .gallery-scroll is NOT prevented
    menuBtns[4]?.trigger('click'); // Figures Gallery
    const galleryScroll = findAll(env.root, (el) => el.classList.contains('gallery-scroll'))[0]!;
    const galleryWheelPrevent = vi.fn();
    env.dispatchWindowEvent('wheel', { target: galleryScroll, preventDefault: galleryWheelPrevent });
    expect(galleryWheelPrevent).not.toHaveBeenCalled();

    // Return to menu -> Contacts shows plain non-navigating email text
    env.dispatchKeyDown({ key: 'Escape' });
    const menuBtnsAgain = findAll(env.root, (el) => el.classList.contains('modal-btn'));
    menuBtnsAgain[5]?.trigger('click'); // Contacts
    const emailEl = findAll(env.root, (el) => el.classList.contains('contacts-email'))[0]!;
    expect(emailEl.tagName).toBe('SPAN');
    expect(emailEl.getAttribute('href')).toBeNull();
    expect(emailEl.textContent).toBe(SUPPORT_EMAIL);

    // Platform muteAudio overrides local sound badge and suppresses audio
    env.dispatchKeyDown({ key: 'Escape' }); // back to menu
    env.dispatchKeyDown({ key: 'Escape' }); // resume gameplay
    expect(sdkSpies.gameplayStart).toHaveBeenCalledTimes(2);

    const soundBadge = findAll(env.root, (el) => el.classList.contains('hud-badge--sound'))[0]!;
    const emitPlatformSettings = (next: CrazyGamesSettings): void => {
      for (const listener of settingsListeners) {
        listener(next);
      }
    };
    emitPlatformSettings({ muteAudio: true });
    expect(soundBadge.textContent).toBe('SFX: Muted');
    expect(soundBadge.getAttribute('aria-disabled')).toBe('true');

    // Clicking local SFX badge while platform-muted must not unmute or emit audio
    env.startedOscillators.length = 0;
    soundBadge.trigger('click');
    env.dispatchKeyDown({ key: 'ArrowRight' });
    expect(soundBadge.textContent).toBe('SFX: Muted');
    expect(env.startedOscillators).toHaveLength(0);

    // Platform unmute restores SFX
    emitPlatformSettings({ muteAudio: false });
    expect(soundBadge.textContent).toBe('SFX: On');
    expect(soundBadge.getAttribute('aria-disabled')).toBeNull();
    env.dispatchKeyDown({ key: 'ArrowLeft' });
    expect(env.startedOscillators.length).toBeGreaterThan(0);

    // Full teardown removes all listeners, CrazyGames class, and SDK listener
    cleanup();
    expect(env.getWindowListenerCount()).toBe(0);
    expect(env.doc.getListenerCount()).toBe(0);
    expect(env.root.classList.contains('is-crazygames')).toBe(false);
    expect(sdkSpies.removeSettingsChangeListener).toHaveBeenCalledTimes(1);
    expect(sdkSpies.gameplayStop).toHaveBeenCalledTimes(2);
  });
});
