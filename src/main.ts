import './styles/tokens.css';
import './styles/base.css';
import './styles/cube.css';
import './styles/ui.css';

import { SoundEngine } from './audio/soundEngine';
import { GameEngine } from './core/gameEngine';
import type { GameSnapshot } from './core/types';
import { FocusManager } from './input/focusManager';
import { RemoteController } from './input/remoteController';
import { GameAnalytics, isTouchMobilePlatform } from './platform/analytics';
import { SafeStorage } from './platform/storage';
import { exitTvApp } from './platform/tvExit';
import {
  Css3DRenderer,
  computeCubeLayout,
  computeSupportLayout,
} from './renderer/css3dRenderer';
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
  const analytics = new GameAnalytics();
  analytics.init();

  const engine = new GameEngine({ difficulty: savedSettings.difficulty });
  const renderer: GameRenderer = new Css3DRenderer();
  const remote = new RemoteController();
  const sound = new SoundEngine({ enabled: savedSettings.soundEnabled });

  let exitStatusMessage = '';
  let lastWinWasNewBest = false;
  let roundActive = false;
  let lastActiveSnapshot: GameSnapshot | null = null;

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

  const hud = new TvHud({
    onOpenMenu: () => {
      sound.unlock();
      if (focusManager.getState().mode === 'playing') {
        sound.playUiConfirm();
        focusManager.openMenu();
      }
    },
    onToggleSound: () => {
      focusManager.toggleSound();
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
    onBackdropClose: () => {
      const mode = focusManager.getState().mode;
      if (
        mode === 'menu' ||
        mode === 'gallery' ||
        mode === 'contacts' ||
        mode === 'confirm_exit'
      ) {
        focusManager.handleAction('back');
      }
    },
  });

  // --- Mount TV Layout ---
  root.innerHTML = '';
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const isTouchMobile = isTouchMobilePlatform(
    nav?.userAgent ?? '',
    typeof nav?.maxTouchPoints === 'number' ? nav.maxTouchPoints : 0,
  );
  root.classList.toggle('is-touch-device', isTouchMobile);

  const backdrop = createStageBackdrop();
  const stageShellEl = document.createElement('div');
  stageShellEl.className = 'game-stage-shell';

  const stageEl = document.createElement('main');
  stageEl.className = 'cube-stage';

  stageShellEl.appendChild(hud.supportEl);
  stageShellEl.appendChild(stageEl);

  root.appendChild(backdrop);
  root.appendChild(hud.headerEl);
  root.appendChild(stageShellEl);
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
    const ui = focusManager.getState();
    hud.updateGame(snapshot, storage.loadBestRecord(snapshot.difficulty));
    hud.updateUi(ui);
    stageEl.classList.toggle('is-playing', ui.mode === 'playing');
  }

  const initialSnapshot = engine.getSnapshot();
  renderer.mount(stageEl, initialSnapshot, {
    onPointerInteract: () => {
      sound.unlock();
    },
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
    onCubeRotate: (direction) => {
      sound.unlock();
      if (focusManager.getState().mode === 'playing') {
        engine.rotateCube(direction);
      }
    },
  });

  syncHud(initialSnapshot);
  syncModals();

  const unsubscribeEngine = engine.subscribe((event) => {
    renderer.onEvent(event);
    switch (event.type) {
      case 'board_reset':
        if (roundActive && lastActiveSnapshot) {
          analytics.trackGameAbandon({
            difficulty: lastActiveSnapshot.difficulty,
            gridSize: lastActiveSnapshot.gridSize,
            elapsedMs: lastActiveSnapshot.elapsedMs,
            foundPairs: lastActiveSnapshot.foundPairs,
            totalPairs: lastActiveSnapshot.totalPairs,
            moves: lastActiveSnapshot.moves,
          });
        }
        roundActive = false;
        lastActiveSnapshot = null;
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
        if (!roundActive) {
          roundActive = true;
          analytics.trackGameStart({
            difficulty: event.snapshot.difficulty,
            gridSize: event.snapshot.gridSize,
          });
        }
        lastActiveSnapshot = event.snapshot;
        sound.playFlip();
        break;
      case 'pair_matched':
        if (roundActive) {
          lastActiveSnapshot = event.snapshot;
        }
        sound.playMatch();
        break;
      case 'pair_mismatched':
        if (roundActive) {
          lastActiveSnapshot = event.snapshot;
        }
        sound.playMismatch();
        break;
      case 'game_won': {
        roundActive = false;
        lastActiveSnapshot = null;
        sound.playWin();
        const outcome = storage.recordResult(
          event.snapshot.difficulty,
          event.snapshot.elapsedMs,
          event.snapshot.moves,
        );
        lastWinWasNewBest = outcome.isNewBest;
        analytics.trackGameComplete({
          difficulty: event.snapshot.difficulty,
          gridSize: event.snapshot.gridSize,
          elapsedMs: event.snapshot.elapsedMs,
          moves: event.snapshot.moves,
          isNewBest: outcome.isNewBest,
        });
        focusManager.showWin();
        return;
      }
      case 'cards_closed':
      case 'paused':
        if (roundActive) {
          lastActiveSnapshot = event.snapshot;
        }
        break;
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
    const stageW = stageEl.clientWidth || 1280;
    const stageH = stageEl.clientHeight || 720;
    renderer.resize(stageW, stageH);
    const cubeLayout = computeCubeLayout(stageW, stageH);
    hud.setSupportLayout(
      computeSupportLayout(stageW, cubeLayout.cubeSizePx, cubeLayout.arrowOffsetPx),
    );
  };
  const handlePageHide = (): void => {
    if (!roundActive) {
      return;
    }
    const snap = engine.getSnapshot();
    roundActive = false;
    lastActiveSnapshot = null;
    analytics.trackGameAbandon({
      difficulty: snap.difficulty,
      gridSize: snap.gridSize,
      elapsedMs: snap.elapsedMs,
      foundPairs: snap.foundPairs,
      totalPairs: snap.totalPairs,
      moves: snap.moves,
      useBeacon: true,
    });
  };
  window.addEventListener('resize', handleResize);
  window.addEventListener('orientationchange', handleResize);
  window.addEventListener('pagehide', handlePageHide);
  const visualViewport = window.visualViewport;
  if (visualViewport && typeof visualViewport.addEventListener === 'function') {
    visualViewport.addEventListener('resize', handleResize);
  }
  handleResize();

  return () => {
    window.clearInterval(timerInterval);
    window.removeEventListener('resize', handleResize);
    window.removeEventListener('orientationchange', handleResize);
    window.removeEventListener('pagehide', handlePageHide);
    if (visualViewport && typeof visualViewport.removeEventListener === 'function') {
      visualViewport.removeEventListener('resize', handleResize);
    }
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
