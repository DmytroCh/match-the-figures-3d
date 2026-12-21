import './styles/tokens.css';
import './styles/base.css';
import './styles/cube.css';
import './styles/ui.css';

import { SoundEngine } from './audio/soundEngine';
import { GameEngine } from './core/gameEngine';
import type { GameSnapshot } from './core/types';
import { FocusManager, type UiStateSnapshot } from './input/focusManager';
import { RemoteController } from './input/remoteController';
import {
  GameAnalytics,
  detectTvPlatform,
  isTouchMobilePlatform,
  type TvPlatform,
} from './platform/analytics';
import { SafeStorage } from './platform/storage';
import { exitTvApp, registerTvKeys } from './platform/tvExit';
import { Css3DRenderer } from './renderer/css3dRenderer';
import type { GameRenderer } from './renderer/gameRenderer';
import {
  computeCubeLayout,
  computeGalleryColumns,
  computeSupportLayout,
} from './renderer/stageLayout';
import { createStageBackdrop } from './ui/backgroundBackdrop';
import { TvHud } from './ui/hud';
import { TvModals } from './ui/modals';

const EXIT_FALLBACK_MESSAGE =
  'If the browser prevented closing, you may close this tab safely.';
const TV_EXIT_NOTICE_DELAY_MS = 200;

function isGalleryMode(): boolean {
  try {
    return /(?:^|[?&])gallery=1(?:&|$)/.test(window.location.search);
  } catch {
    return false;
  }
}

function isSmartTvPlatform(platform: TvPlatform): boolean {
  return (
    platform === 'tizen' ||
    platform === 'webos' ||
    platform === 'vewd' ||
    platform === 'android_tv' ||
    platform === 'smart_tv'
  );
}

export function bootstrapGame(
  root: HTMLElement,
  initialMode: 'start' | 'gallery' = 'start',
): () => void {
  const storage = new SafeStorage();
  const savedSettings = storage.loadSettings();
  const analytics = new GameAnalytics();
  analytics.init();
  registerTvKeys();

  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const rawUa = nav?.userAgent ?? '';
  const tvPlatform = detectTvPlatform(rawUa);
  const isTvPlatform = isSmartTvPlatform(tvPlatform);
  const isTouchMobile = isTouchMobilePlatform(
    rawUa,
    typeof nav?.maxTouchPoints === 'number' ? nav.maxTouchPoints : 0,
  );

  const engine = new GameEngine({ difficulty: savedSettings.difficulty });
  const renderer: GameRenderer = new Css3DRenderer();
  const remote = new RemoteController();
  const sound = new SoundEngine({ enabled: savedSettings.soundEnabled });

  let exitStatusMessage = '';
  let exitNoticeTimer: ReturnType<typeof setTimeout> | null = null;
  let lastWinWasNewBest = false;
  let roundActive = false;
  let lastActiveSnapshot: GameSnapshot | null = null;
  let lastSupportPlacement: 'side' | 'hud' | null = null;
  let resizeRafHandle: number | null = null;

  const clearExitNoticeTimer = (): void => {
    if (exitNoticeTimer !== null) {
      clearTimeout(exitNoticeTimer);
      exitNoticeTimer = null;
    }
  };

  const showExitFallbackNotice = (): void => {
    exitStatusMessage = EXIT_FALLBACK_MESSAGE;
    if (focusManager.getState().mode !== 'confirm_exit') {
      focusManager.openConfirmExit();
    } else {
      syncModals();
    }
  };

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
        clearExitNoticeTimer();
        const result = exitTvApp();
        if (result === 'unsupported') {
          showExitFallbackNotice();
        } else if (result === 'window_close') {
          if (isTvPlatform) {
            exitNoticeTimer = setTimeout(() => {
              exitNoticeTimer = null;
              showExitFallbackNotice();
            }, TV_EXIT_NOTICE_DELAY_MS);
          } else {
            showExitFallbackNotice();
          }
        }
      },
      onUiSound: (cue) => {
        if (cue === 'confirm') {
          sound.unlock();
          sound.playUiConfirm();
        } else {
          // Never call sound.unlock() on passive hover moves; playMove safely no-ops if suspended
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

  const modals = new TvModals(
    {
      onSelectStartDifficulty: (difficulty) => {
        focusManager.selectStartDifficulty(difficulty);
      },
      onStartGame: (difficulty) => {
        sound.unlock();
        focusManager.startGame(difficulty);
      },
      onSelectMenuItem: (item) => {
        focusManager.selectMenuItem(item);
      },
      onActivateMenuItem: (item) => {
        sound.unlock();
        focusManager.activateMenuItem(item);
      },
      onSelectGalleryIndex: (index) => {
        focusManager.selectGalleryIndex(index);
      },
      onFocusGalleryBack: () => {
        focusManager.focusGalleryBack();
      },
      onCloseGallery: () => {
        sound.unlock();
        focusManager.closeGallery();
      },
      onCloseContacts: () => {
        sound.unlock();
        focusManager.closeContacts();
      },
      onSelectExitItem: (item) => {
        focusManager.selectExitItem(item);
      },
      onActivateExitItem: (item) => {
        sound.unlock();
        focusManager.activateExitItem(item);
      },
      onSelectWinItem: (item) => {
        focusManager.selectWinItem(item);
      },
      onActivateWinItem: (item) => {
        sound.unlock();
        focusManager.activateWinItem(item);
      },
      onBackdropClose: () => {
        sound.unlock();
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
    },
    { isTvPlatform },
  );

  // --- Mount TV Layout ---
  root.innerHTML = '';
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

  function syncModals(
    ui: UiStateSnapshot = focusManager.getState(),
    snapshot: GameSnapshot = engine.getSnapshot(),
  ): void {
    if (ui.mode !== 'confirm_exit') {
      exitStatusMessage = '';
      clearExitNoticeTimer();
    }
    modals.render({
      ui,
      snapshot,
      getBestRecord: (difficulty) => storage.loadBestRecord(difficulty),
      isNewBest: lastWinWasNewBest,
      exitStatusMessage,
    });
  }

  function syncHudUi(ui: UiStateSnapshot = focusManager.getState()): void {
    hud.updateUi(ui);
    stageEl.classList.toggle('is-playing', ui.mode === 'playing');
  }

  function syncHudGame(snapshot: GameSnapshot = engine.getSnapshot()): void {
    hud.updateGame(snapshot, storage.loadBestRecord(snapshot.difficulty));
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
        engine.openCardById(cardId);
      }
    },
    onCubeRotate: (direction) => {
      sound.unlock();
      if (focusManager.getState().mode === 'playing') {
        engine.rotateCube(direction);
      }
    },
  });

  const initialUi = focusManager.getState();
  syncHudGame(initialSnapshot);
  syncHudUi(initialUi);
  syncModals(initialUi, initialSnapshot);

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
        syncHudGame(event.snapshot);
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
        syncHudGame(event.snapshot);
        break;
      case 'pair_matched':
        if (roundActive) {
          lastActiveSnapshot = event.snapshot;
        }
        // Suppress match chime on final pair so it does not clash with playWin()
        if (event.snapshot.phase !== 'won') {
          sound.playMatch();
        }
        syncHudGame(event.snapshot);
        break;
      case 'pair_mismatched':
        if (roundActive) {
          lastActiveSnapshot = event.snapshot;
        }
        sound.playMismatch();
        syncHudGame(event.snapshot);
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
        syncHudGame(event.snapshot);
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
        syncHudGame(event.snapshot);
        break;
      case 'resumed':
        syncHudGame(event.snapshot);
        break;
    }
  });

  const unsubscribeFocus = focusManager.subscribe((ui) => {
    syncHudUi(ui);
    syncModals(ui);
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

  const performResize = (): void => {
    const viewportW =
      typeof window.innerWidth === 'number' && window.innerWidth > 0
        ? window.innerWidth
        : stageEl.clientWidth || 1280;
    focusManager.setGalleryColumns(computeGalleryColumns(viewportW));

    const stageW = stageEl.clientWidth || 1280;
    let stageH = stageEl.clientHeight || 720;
    const cubeLayout = computeCubeLayout(stageW, stageH);
    const supportLayout = computeSupportLayout(
      stageW,
      stageH,
      cubeLayout.cubeSizePx,
      cubeLayout.arrowOffsetPx,
    );
    hud.setSupportLayout(supportLayout);

    // If toggling HUD brand <-> support button altered header height, re-measure stage height
    if (supportLayout.placement !== lastSupportPlacement) {
      lastSupportPlacement = supportLayout.placement;
      stageH = stageEl.clientHeight || stageH;
    }
    renderer.resize(stageW, stageH);
  };

  const handleResize = (): void => {
    if (typeof window.requestAnimationFrame === 'function') {
      if (resizeRafHandle !== null) {
        return;
      }
      resizeRafHandle = window.requestAnimationFrame(() => {
        resizeRafHandle = null;
        performResize();
      });
    } else {
      performResize();
    }
  };

  const handleVisibilityChange = (): void => {
    if (
      typeof document !== 'undefined' &&
      document.hidden &&
      focusManager.getState().mode === 'playing'
    ) {
      focusManager.openMenu();
    }
  };

  const handlePageHide = (event?: PageTransitionEvent): void => {
    clearExitNoticeTimer();
    // Preserve roundActive across bfcache freeze/restore
    if (event && event.persisted) {
      return;
    }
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
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }
  const visualViewport = window.visualViewport;
  if (visualViewport && typeof visualViewport.addEventListener === 'function') {
    visualViewport.addEventListener('resize', handleResize);
  }
  performResize();

  return () => {
    clearExitNoticeTimer();
    if (
      resizeRafHandle !== null &&
      typeof window.cancelAnimationFrame === 'function'
    ) {
      window.cancelAnimationFrame(resizeRafHandle);
      resizeRafHandle = null;
    }
    window.clearInterval(timerInterval);
    window.removeEventListener('resize', handleResize);
    window.removeEventListener('orientationchange', handleResize);
    window.removeEventListener('pagehide', handlePageHide);
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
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
    root.classList.remove('is-touch-device');
    root.innerHTML = '';
  };
}

if (typeof document !== 'undefined') {
  const appRoot = document.getElementById('app');
  if (appRoot) {
    bootstrapGame(appRoot, isGalleryMode() ? 'gallery' : 'start');
  }
}
