import './styles/tokens.css';
import './styles/base.css';
import './styles/cube.css';
import './styles/ui.css';

import { SoundEngine } from './audio/soundEngine';
import { GameEngine } from './core/gameEngine';
import type { GameSnapshot } from './core/types';
import { FocusManager } from './input/focusManager';
import { RemoteController } from './input/remoteController';
import { SafeStorage } from './platform/storage';
import { exitTvApp } from './platform/tvExit';
import { Css3DRenderer } from './renderer/css3dRenderer';
import type { GameRenderer } from './renderer/gameRenderer';
import { createStageBackdrop } from './ui/backgroundBackdrop';
import { TvHud } from './ui/hud';
import { TvModals } from './ui/modals';

function isGalleryMode(): boolean {
  try {
    return /(?:^|[?&])gallery=1(?:&|$)/.test(window.location.search);
  } catch {
    return false;
  }
}

export function bootstrapGame(
  root: HTMLElement,
  initialMode: 'start' | 'gallery' = 'start',
): () => void {
  const storage = new SafeStorage();
  const savedSettings = storage.loadSettings();

  const engine = new GameEngine({ difficulty: savedSettings.difficulty });
  const renderer: GameRenderer = new Css3DRenderer();
  const remote = new RemoteController();
  const sound = new SoundEngine({ enabled: savedSettings.soundEnabled });
  const hud = new TvHud();

  let exitStatusMessage = '';
  let lastWinWasNewBest = false;

  const focusManager = new FocusManager({
    engine,
    initialMode,
    initialSoundEnabled: savedSettings.soundEnabled,
    callbacks: {
      onDifficultyChange: (difficulty) => {
        storage.saveSettings({
          difficulty,
          soundEnabled: focusManager.getState().soundEnabled,
        });
      },
      onSoundToggle: (soundEnabled) => {
        sound.setEnabled(soundEnabled);
        if (soundEnabled) {
          sound.unlock();
          sound.playUiConfirm();
        }
        storage.saveSettings({
          difficulty: focusManager.getState().difficulty,
          soundEnabled,
        });
      },
      onExitConfirmed: () => {
        const result = exitTvApp();
        if (result === 'unsupported' || result === 'window_close') {
          exitStatusMessage =
            'If the browser prevented closing, you may close this tab safely.';
          if (focusManager.getState().mode !== 'confirm_exit') {
            focusManager.openConfirmExit();
          } else {
            syncModals();
          }
        }
      },
      onUiSound: (cue) => {
        sound.unlock();
        if (cue === 'confirm') {
          sound.playUiConfirm();
        } else {
          sound.playMove();
        }
      },
    },
  });

  const modals = new TvModals({
    onSelectStartDifficulty: (difficulty) => {
      focusManager.selectStartDifficulty(difficulty);
    },
    onStartGame: (difficulty) => {
      focusManager.startGame(difficulty);
    },
    onSelectMenuItem: (item) => {
      focusManager.selectMenuItem(item);
    },
    onActivateMenuItem: (item) => {
      focusManager.activateMenuItem(item);
    },
    onSelectGalleryIndex: (index) => {
      focusManager.selectGalleryIndex(index);
    },
    onFocusGalleryBack: () => {
      focusManager.focusGalleryBack();
    },
    onCloseGallery: () => {
      focusManager.closeGallery();
    },
    onCloseContacts: () => {
      focusManager.closeContacts();
    },
    onSelectExitItem: (item) => {
      focusManager.selectExitItem(item);
    },
    onActivateExitItem: (item) => {
      focusManager.activateExitItem(item);
    },
    onSelectWinItem: (item) => {
      focusManager.selectWinItem(item);
    },
    onActivateWinItem: (item) => {
      focusManager.activateWinItem(item);
    },
  });

  // --- Mount TV Layout ---
  root.innerHTML = '';

  const backdrop = createStageBackdrop();
  const stageEl = document.createElement('main');
  stageEl.className = 'cube-stage';

  root.appendChild(backdrop);
  root.appendChild(hud.headerEl);
  root.appendChild(stageEl);
  root.appendChild(hud.legendEl);
  root.appendChild(modals.scrimEl);

  function syncModals(): void {
    const ui = focusManager.getState();
    if (ui.mode !== 'confirm_exit') {
      exitStatusMessage = '';
    }
    modals.render({
      ui,
      snapshot: engine.getSnapshot(),
      getBestRecord: (difficulty) => storage.loadBestRecord(difficulty),
      isNewBest: lastWinWasNewBest,
      exitStatusMessage,
    });
  }

  function syncHud(snapshot: GameSnapshot = engine.getSnapshot()): void {
    hud.updateGame(snapshot, storage.loadBestRecord(snapshot.difficulty));
    hud.updateUi(focusManager.getState());
  }

  const initialSnapshot = engine.getSnapshot();
  renderer.mount(stageEl, initialSnapshot, {
    onCardHover: (cardId) => {
      if (focusManager.getState().mode === 'playing') {
        engine.focusCardById(cardId);
      }
    },
    onCardActivate: (cardId) => {
      sound.unlock();
      if (focusManager.getState().mode === 'playing') {
        engine.focusCardById(cardId);
        if (engine.getFocusedCardId() === cardId) {
          engine.openFocusedCard();
        }
      }
    },
  });

  syncHud(initialSnapshot);
  syncModals();

  const unsubscribeEngine = engine.subscribe((event) => {
    renderer.onEvent(event);
    switch (event.type) {
      case 'board_reset':
        lastWinWasNewBest = false;
        sound.resetStreak();
        break;
      case 'focus_moved':
        sound.playMove();
        break;
      case 'cube_rotated':
        sound.playRotate();
        break;
      case 'card_opened':
        sound.playFlip();
        break;
      case 'pair_matched':
        sound.playMatch();
        break;
      case 'pair_mismatched':
        sound.playMismatch();
        break;
      case 'game_won': {
        sound.playWin();
        const outcome = storage.recordResult(
          event.snapshot.difficulty,
          event.snapshot.elapsedMs,
          event.snapshot.moves,
        );
        lastWinWasNewBest = outcome.isNewBest;
        focusManager.showWin();
        return;
      }
      case 'cards_closed':
      case 'paused':
      case 'resumed':
        break;
    }
    syncHud(event.snapshot);
  });

  const unsubscribeFocus = focusManager.subscribe(() => {
    syncHud();
    syncModals();
  });

  const unsubscribeRemote = remote.subscribe((action) => {
    sound.unlock();
    focusManager.handleAction(action);
  });
  remote.attach();

  const timerInterval = window.setInterval(() => {
    const phase = engine.getPhase();
    if (phase === 'playing' || phase === 'resolving_mismatch') {
      hud.updateTimer(engine.getElapsedMs());
    }
  }, 250);

  const handleResize = (): void => {
    renderer.resize(stageEl.clientWidth, stageEl.clientHeight);
  };
  window.addEventListener('resize', handleResize);
  handleResize();

  return () => {
    window.clearInterval(timerInterval);
    window.removeEventListener('resize', handleResize);
    unsubscribeEngine();
    unsubscribeFocus();
    unsubscribeRemote();
    remote.destroy();
    focusManager.destroy();
    renderer.destroy();
    sound.destroy();
    hud.destroy();
    modals.destroy();
    engine.destroy();
  };
}

if (typeof document !== 'undefined') {
  const appRoot = document.getElementById('app');
  if (appRoot) {
    bootstrapGame(appRoot, isGalleryMode() ? 'gallery' : 'start');
  }
}
