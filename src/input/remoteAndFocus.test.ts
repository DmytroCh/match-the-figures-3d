import { describe, expect, it, vi } from 'vitest';
import { GameEngine } from '../core/gameEngine';
import { FocusManager } from './focusManager';
import {
  RemoteController,
  normalizeKeyEvent,
  type RemoteAction,
} from './remoteController';

describe('normalizeKeyEvent & RemoteController', () => {
  it('normalizes standard arrow/Enter/Escape keys and Smart TV legacy keyCodes', () => {
    expect(normalizeKeyEvent({ key: 'ArrowLeft' })).toBe('move_left');
    expect(normalizeKeyEvent({ key: 'ArrowUp' })).toBe('move_up');
    expect(normalizeKeyEvent({ key: 'ArrowRight' })).toBe('move_right');
    expect(normalizeKeyEvent({ key: 'ArrowDown' })).toBe('move_down');
    expect(normalizeKeyEvent({ key: 'Enter' })).toBe('confirm');
    expect(normalizeKeyEvent({ key: ' ' })).toBe('confirm');
    expect(normalizeKeyEvent({ key: 'Escape' })).toBe('back');
    expect(normalizeKeyEvent({ key: 'BrowserBack' })).toBe('back');

    // Legacy TV keyCodes without modern event.key
    expect(normalizeKeyEvent({ keyCode: 37 })).toBe('move_left');
    expect(normalizeKeyEvent({ keyCode: 38 })).toBe('move_up');
    expect(normalizeKeyEvent({ keyCode: 39 })).toBe('move_right');
    expect(normalizeKeyEvent({ keyCode: 40 })).toBe('move_down');
    expect(normalizeKeyEvent({ keyCode: 13 })).toBe('confirm');
    expect(normalizeKeyEvent({ keyCode: 8 })).toBe('back');
    expect(normalizeKeyEvent({ keyCode: 461 })).toBe('back'); // Vewd / webOS
    expect(normalizeKeyEvent({ keyCode: 10009 })).toBe('back'); // Samsung Tizen
    expect(normalizeKeyEvent({ keyCode: 10182 })).toBe('exit'); // Samsung Tizen Exit
    expect(normalizeKeyEvent({ key: 'Exit' })).toBe('exit');
    // Android TV / Fire TV / HbbTV variants
    expect(normalizeKeyEvent({ key: 'Select' })).toBe('confirm');
    expect(normalizeKeyEvent({ key: 'OK' })).toBe('confirm');
    expect(normalizeKeyEvent({ key: 'Back' })).toBe('back');
    expect(normalizeKeyEvent({ key: 'Return' })).toBe('back');
    expect(normalizeKeyEvent({ keyCode: 23 })).toBe('confirm');
    expect(normalizeKeyEvent({ keyCode: 4 })).toBe('back');
    expect(normalizeKeyEvent({ keyCode: 166 })).toBe('back');
    expect(normalizeKeyEvent({ key: 'KeyA', keyCode: 65 })).toBeNull();
  });

  it('ignores modified browser shortcuts like Alt+ArrowLeft and Ctrl+Enter', () => {
    const received: RemoteAction[] = [];
    const controller = new RemoteController({
      target: {
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      },
    });
    controller.subscribe((a) => received.push(a));

    const preventDefault = vi.fn();
    expect(
      controller.dispatchKeyEvent({ key: 'ArrowLeft', altKey: true, preventDefault }),
    ).toBeNull();
    expect(
      controller.dispatchKeyEvent({ key: 'Enter', ctrlKey: true, preventDefault }),
    ).toBeNull();
    expect(
      controller.dispatchKeyEvent({ key: 'ArrowRight', metaKey: true, preventDefault }),
    ).toBeNull();
    expect(preventDefault).not.toHaveBeenCalled();
    expect(received).toEqual([]);
    controller.destroy();
  });

  it('throttles held directional repeats and ignores repeat on confirm/back', () => {
    let clock = 1000;
    const received: RemoteAction[] = [];
    const controller = new RemoteController({
      target: {
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      },
      now: () => clock,
      directionalRepeatMs: 150,
    });
    controller.subscribe((action) => received.push(action));

    const preventDefault = vi.fn();
    controller.dispatchKeyEvent({ key: 'ArrowRight', repeat: false, preventDefault });
    expect(preventDefault).toHaveBeenCalledTimes(1);

    // Too soon (50ms < 150ms) -> throttled
    clock += 50;
    controller.dispatchKeyEvent({ key: 'ArrowRight', repeat: true });

    // After cooldown -> accepted
    clock += 120;
    controller.dispatchKeyEvent({ key: 'ArrowRight', repeat: true });

    // Repeat on Confirm / Back ignored
    controller.dispatchKeyEvent({ key: 'Enter', repeat: true });
    controller.dispatchKeyEvent({ keyCode: 461, repeat: true });

    expect(received).toEqual(['move_right', 'move_right']);
    controller.destroy();
  });
});

describe('FocusManager', () => {
  it('routes TV remote actions across Playing, Menu, Difficulty, Sound, and Exit Confirmation', () => {
    const engine = new GameEngine({ difficulty: 'easy' });
    const onDifficultyChange = vi.fn();
    const onSoundToggle = vi.fn();
    const onExitConfirmed = vi.fn();

    const focus = new FocusManager({
      engine,
      initialSoundEnabled: true,
      callbacks: { onDifficultyChange, onSoundToggle, onExitConfirmed },
    });

    const modesSeen: string[] = [];
    focus.subscribe((s) => modesSeen.push(s.mode));

    // In-game arrow moves cube focus
    focus.handleAction('move_right');
    expect(engine.getSnapshot().focusScreenCol).toBe(1);

    // Back opens Menu and pauses engine
    focus.handleAction('back');
    expect(focus.getState().mode).toBe('menu');
    expect(focus.getState().focusedMenuItem).toBe('resume');
    expect(engine.getSnapshot().phase).toBe('paused');

    // Navigate to Difficulty (resume -> restart -> difficulty) and cycle with Right
    focus.handleAction('move_down');
    expect(focus.getState().focusedMenuItem).toBe('restart');
    focus.handleAction('move_down');
    expect(focus.getState().focusedMenuItem).toBe('difficulty');

    modesSeen.length = 0;
    focus.handleAction('move_right');
    expect(focus.getState().difficulty).toBe('medium');
    expect(focus.getState().mode).toBe('menu');
    expect(onDifficultyChange).toHaveBeenCalledWith('medium');
    // Must not flicker back to 'playing' while cycling difficulty inside menu
    expect(modesSeen).toEqual(['menu']);

    // Navigate to Sound and toggle
    focus.handleAction('move_down');
    expect(focus.getState().focusedMenuItem).toBe('sound');
    focus.handleAction('confirm');
    expect(focus.getState().soundEnabled).toBe(false);
    expect(onSoundToggle).toHaveBeenCalledWith(false);

    // Navigate to Figures Gallery, browse via D-pad (6-column grid), and return via Back
    focus.handleAction('move_down');
    expect(focus.getState().focusedMenuItem).toBe('figures');
    focus.handleAction('confirm');
    expect(focus.getState().mode).toBe('gallery');
    expect(focus.getState().focusedGalleryIndex).toBe(0);

    focus.handleAction('move_right');
    expect(focus.getState().focusedGalleryIndex).toBe(1);
    focus.handleAction('move_down');
    expect(focus.getState().focusedGalleryIndex).toBe(7); // +6 columns
    focus.handleAction('move_up');
    expect(focus.getState().focusedGalleryIndex).toBe(1);
    focus.handleAction('move_left');
    expect(focus.getState().focusedGalleryIndex).toBe(0);

    // Pressing Up from top row focuses the Gallery Back button; Down returns to grid
    focus.handleAction('move_up');
    expect(focus.getState().galleryFocusOnBack).toBe(true);
    focus.handleAction('move_down');
    expect(focus.getState().galleryFocusOnBack).toBe(false);
    expect(focus.getState().focusedGalleryIndex).toBe(0);

    // Focus Back button and press Confirm (OK) -> returns to Menu
    focus.handleAction('move_up');
    expect(focus.getState().galleryFocusOnBack).toBe(true);
    focus.handleAction('confirm');
    expect(focus.getState().mode).toBe('menu');

    // Navigate to Contacts -> opens Contacts modal, Back/Confirm returns to Menu
    focus.handleAction('move_down');
    expect(focus.getState().focusedMenuItem).toBe('contacts');
    focus.handleAction('confirm');
    expect(focus.getState().mode).toBe('contacts');
    focus.handleAction('confirm');
    expect(focus.getState().mode).toBe('menu');

    // Navigate to Exit -> opens Confirm Exit defaulting to Cancel
    focus.handleAction('move_down');
    expect(focus.getState().focusedMenuItem).toBe('exit');
    focus.handleAction('confirm');
    expect(focus.getState().mode).toBe('confirm_exit');
    expect(focus.getState().focusedExitItem).toBe('cancel');

    // Back returns safely to Menu
    focus.handleAction('back');
    expect(focus.getState().mode).toBe('menu');

    // Open Confirm Exit again -> move right to Confirm -> fires callback
    focus.handleAction('confirm');
    focus.handleAction('move_right');
    expect(focus.getState().focusedExitItem).toBe('confirm');
    focus.handleAction('confirm');
    expect(onExitConfirmed).toHaveBeenCalledTimes(1);

    // Close menu via Back -> returns to playing (ready since difficulty reset board)
    focus.handleAction('back'); // confirm_exit -> menu
    focus.handleAction('back'); // menu -> playing
    expect(focus.getState().mode).toBe('playing');
    expect(engine.getSnapshot().phase).toBe('ready');

    focus.destroy();
  });

  it('supports Start screen difficulty selection (including Expert 5x5), Exit confirmation, and UI sound cues', () => {
    const engine = new GameEngine({ difficulty: 'easy' });
    const onDifficultyChange = vi.fn();
    const onExitConfirmed = vi.fn();
    const onUiSound = vi.fn();
    const focus = new FocusManager({
      engine,
      initialMode: 'start',
      callbacks: { onDifficultyChange, onExitConfirmed, onUiSound },
    });

    expect(focus.getState().mode).toBe('start');
    expect(focus.getState().focusedStartDifficulty).toBe('easy');

    // Back on Start Screen opens Confirm Exit (defaulting to Cancel); Back/Cancel returns to Start
    focus.handleAction('back');
    expect(focus.getState().mode).toBe('confirm_exit');
    expect(focus.getState().focusedExitItem).toBe('cancel');
    focus.handleAction('back');
    expect(focus.getState().mode).toBe('start');

    // Confirming Exit from Start Screen invokes onExitConfirmed
    focus.handleAction('back');
    focus.handleAction('move_right');
    focus.handleAction('confirm');
    expect(onExitConfirmed).toHaveBeenCalledTimes(1);
    focus.handleAction('back');
    expect(focus.getState().mode).toBe('start');

    // Dedicated TV Exit key invokes app close directly without playing move sound
    onUiSound.mockClear();
    focus.handleAction('exit');
    expect(onExitConfirmed).toHaveBeenCalledTimes(2);
    expect(onUiSound).not.toHaveBeenCalled();

    // Navigate down across all 4 difficulties to Expert (5x5) and confirm to start game
    focus.handleAction('move_down');
    expect(focus.getState().focusedStartDifficulty).toBe('medium');
    focus.handleAction('move_down');
    expect(focus.getState().focusedStartDifficulty).toBe('hard');
    focus.handleAction('move_down');
    expect(focus.getState().focusedStartDifficulty).toBe('expert');
    focus.handleAction('confirm');

    expect(focus.getState().mode).toBe('playing');
    expect(engine.getSnapshot().difficulty).toBe('expert');
    expect(engine.getSnapshot().totalPairs).toBe(75);
    expect(onDifficultyChange).toHaveBeenCalledWith('expert');
    expect(onUiSound).toHaveBeenLastCalledWith('confirm');

    focus.destroy();
  });

  it('supports responsive gallery column stride, stages Menu difficulty on active progress, and preserves exitReturnMode', () => {
    const engine = new GameEngine({ difficulty: 'easy', rng: () => 0.1 });
    const onDifficultyChange = vi.fn();
    const focus = new FocusManager({
      engine,
      initialMode: 'playing',
      callbacks: { onDifficultyChange },
    });

    // Dynamic 4-column and 3-column gallery navigation
    focus.openGallery('menu');
    focus.setGalleryColumns(4);
    focus.handleAction('move_down');
    expect(focus.getState().focusedGalleryIndex).toBe(4);
    focus.handleAction('move_up');
    expect(focus.getState().focusedGalleryIndex).toBe(0);
    focus.setGalleryColumns(3);
    focus.handleAction('move_down');
    expect(focus.getState().focusedGalleryIndex).toBe(3);
    // From index 3 (row 2 in 3-col layout), move_up returns to index 0, NOT Back button
    focus.handleAction('move_up');
    expect(focus.getState().galleryFocusOnBack).toBe(false);
    expect(focus.getState().focusedGalleryIndex).toBe(0);

    // Exit confirmation opened from gallery returns to gallery on Cancel/Back
    focus.openConfirmExit();
    expect(focus.getState().mode).toBe('confirm_exit');
    focus.handleAction('back');
    expect(focus.getState().mode).toBe('gallery');

    // Close gallery -> menu -> playing; make real progress (open a pair so moves > 0)
    focus.closeGallery();
    focus.closeMenu();
    expect(focus.getState().mode).toBe('playing');
    engine.openCardById('front-0-0');
    engine.openCardById('front-0-1');
    expect(engine.getSnapshot().moves).toBe(1);

    // Exit confirmation opened from playing pauses engine and resumes playing on Cancel
    focus.openConfirmExit();
    expect(engine.getSnapshot().phase).toBe('paused');
    focus.handleAction('back');
    expect(focus.getState().mode).toBe('playing');
    expect(engine.getSnapshot().phase).toBe('playing');

    // Cycling difficulty in Menu with active progress STAGES the change until OK confirms
    focus.openMenu();
    focus.handleAction('move_down'); // restart
    focus.handleAction('move_down'); // difficulty
    focus.handleAction('move_right');
    expect(focus.getState().difficulty).toBe('easy');
    expect(focus.getState().pendingMenuDifficulty).toBe('medium');
    expect(onDifficultyChange).not.toHaveBeenCalled();

    // Closing Menu discards staged difficulty and preserves active game progress
    focus.handleAction('back');
    expect(focus.getState().mode).toBe('playing');
    expect(engine.getSnapshot().difficulty).toBe('easy');
    expect(engine.getSnapshot().moves).toBe(1);

    // Re-open Menu, stage medium, press OK -> applies difficulty & resets board
    focus.openMenu();
    focus.handleAction('move_down');
    focus.handleAction('move_down');
    focus.handleAction('move_right');
    expect(focus.getState().pendingMenuDifficulty).toBe('medium');
    focus.handleAction('confirm');
    expect(focus.getState().difficulty).toBe('medium');
    expect(focus.getState().pendingMenuDifficulty).toBeNull();
    expect(onDifficultyChange).toHaveBeenCalledWith('medium');

    // Exit confirmation from Victory modal returns to Victory modal on Back
    focus.showWin();
    focus.openConfirmExit();
    focus.handleAction('back');
    expect(focus.getState().mode).toBe('won');

    focus.destroy();
    engine.destroy();
  });

  it('hides Exit, ignores Back/Exit on Start, and locks sound toggle when platformMuted is active', () => {
    const engine = new GameEngine({ difficulty: 'easy' });
    const onSoundToggle = vi.fn();
    const onExitConfirmed = vi.fn();
    const focus = new FocusManager({
      engine,
      initialMode: 'start',
      initialSoundEnabled: true,
      allowExit: false,
      callbacks: { onSoundToggle, onExitConfirmed },
    });

    expect(focus.getMenuItems()).not.toContain('exit');
    expect(focus.getMenuItems()).toHaveLength(6);

    // Back and Exit on Start Screen do nothing when allowExit is false
    focus.handleAction('back');
    expect(focus.getState().mode).toBe('start');
    focus.handleAction('exit');
    expect(onExitConfirmed).not.toHaveBeenCalled();

    // Open confirm exit programmatically is also blocked
    focus.openConfirmExit('start');
    expect(focus.getState().mode).toBe('start');

    // Platform mute locks local sound toggle without firing onSoundToggle
    focus.setPlatformMuted(true);
    expect(focus.getState().platformMuted).toBe(true);
    focus.toggleSound();
    expect(onSoundToggle).not.toHaveBeenCalled();
    expect(focus.getState().soundEnabled).toBe(true);

    // Clearing platform mute restores local sound toggling
    focus.setPlatformMuted(false);
    focus.toggleSound();
    expect(onSoundToggle).toHaveBeenCalledWith(false);
    expect(focus.getState().soundEnabled).toBe(false);

    focus.destroy();
    engine.destroy();
  });
});
