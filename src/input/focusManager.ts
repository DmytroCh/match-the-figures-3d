import type { GameEngine } from '../core/gameEngine';
import {
  DIFFICULTY_ORDER,
  TOTAL_UNIQUE_FIGURES,
  type DifficultyId,
} from '../core/presets';
import type { Direction } from '../core/types';
import type { RemoteAction } from './remoteController';

export type UiMode =
  | 'start'
  | 'playing'
  | 'menu'
  | 'gallery'
  | 'contacts'
  | 'confirm_exit'
  | 'won';
export type UiSoundCue = 'move' | 'confirm';

export type MenuItemId =
  | 'resume'
  | 'restart'
  | 'difficulty'
  | 'sound'
  | 'figures'
  | 'contacts'
  | 'exit';
export type ConfirmExitItemId = 'cancel' | 'confirm';
export type WinModalItemId = 'play_again' | 'menu';

export const MENU_ITEMS: readonly MenuItemId[] = [
  'resume',
  'restart',
  'difficulty',
  'sound',
  'figures',
  'contacts',
  'exit',
];

export const CONFIRM_EXIT_ITEMS: readonly ConfirmExitItemId[] = ['cancel', 'confirm'];
export const WIN_MODAL_ITEMS: readonly WinModalItemId[] = ['play_again', 'menu'];
export const GALLERY_COLUMNS = 6 as const;

export interface UiStateSnapshot {
  readonly mode: UiMode;
  readonly focusedStartDifficulty: DifficultyId;
  readonly focusedMenuItem: MenuItemId;
  readonly pendingMenuDifficulty: DifficultyId | null;
  readonly focusedGalleryIndex: number;
  readonly galleryFocusOnBack: boolean;
  readonly focusedExitItem: ConfirmExitItemId;
  readonly focusedWinItem: WinModalItemId;
  readonly difficulty: DifficultyId;
  readonly soundEnabled: boolean;
  readonly platformMuted: boolean;
}

export type UiStateListener = (state: UiStateSnapshot) => void;

export interface FocusManagerCallbacks {
  readonly onDifficultyChange?: (difficulty: DifficultyId) => void;
  readonly onSoundToggle?: (soundEnabled: boolean) => void;
  readonly onExitConfirmed?: () => void;
  readonly onUiSound?: (cue: UiSoundCue) => void;
}

export interface FocusManagerOptions {
  readonly engine: GameEngine;
  readonly initialMode?: 'start' | 'playing' | 'gallery';
  readonly initialSoundEnabled?: boolean;
  readonly initialPlatformMuted?: boolean;
  readonly allowExit?: boolean;
  readonly callbacks?: FocusManagerCallbacks;
}

function wrapIndex(index: number, delta: number, length: number): number {
  return (index + delta + length) % length;
}

function actionToDirection(action: RemoteAction): Direction | null {
  switch (action) {
    case 'move_left':
      return 'left';
    case 'move_up':
      return 'up';
    case 'move_right':
      return 'right';
    case 'move_down':
      return 'down';
    default:
      return null;
  }
}

export class FocusManager {
  private readonly engine: GameEngine;
  private readonly callbacks: FocusManagerCallbacks;
  private readonly allowExit: boolean;
  private readonly menuItems: readonly MenuItemId[];
  private readonly listeners = new Set<UiStateListener>();

  private mode: UiMode;
  private galleryReturnMode: 'start' | 'menu' = 'menu';
  private exitReturnMode: Exclude<UiMode, 'confirm_exit'> = 'menu';
  private galleryColumns: number = GALLERY_COLUMNS;
  private pendingMenuDifficulty: DifficultyId | null = null;
  private startDifficultyIndex: number;
  private menuIndex = 0;
  private galleryIndex = 0;
  private galleryFocusOnBack = false;
  private exitIndex = 0;
  private winIndex = 0;
  private soundEnabled: boolean;
  private platformMuted: boolean;

  public constructor(options: FocusManagerOptions) {
    this.engine = options.engine;
    this.callbacks = options.callbacks ?? {};
    this.allowExit = options.allowExit ?? true;
    this.menuItems = this.allowExit
      ? MENU_ITEMS
      : MENU_ITEMS.filter((item) => item !== 'exit');
    this.soundEnabled = options.initialSoundEnabled ?? true;
    this.platformMuted = options.initialPlatformMuted ?? false;
    this.mode = options.initialMode ?? 'playing';
    if (this.mode === 'gallery') {
      this.galleryReturnMode = 'start';
    }

    const idx = DIFFICULTY_ORDER.indexOf(this.engine.getDifficulty());
    this.startDifficultyIndex = idx === -1 ? 0 : idx;
  }

  public getMenuItems(): readonly MenuItemId[] {
    return this.menuItems;
  }

  public getState(): UiStateSnapshot {
    return {
      mode: this.mode,
      focusedStartDifficulty: DIFFICULTY_ORDER[this.startDifficultyIndex] ?? 'easy',
      focusedMenuItem: this.menuItems[this.menuIndex] ?? 'resume',
      pendingMenuDifficulty: this.pendingMenuDifficulty,
      focusedGalleryIndex: this.galleryIndex,
      galleryFocusOnBack: this.galleryFocusOnBack,
      focusedExitItem: CONFIRM_EXIT_ITEMS[this.exitIndex] ?? 'cancel',
      focusedWinItem: WIN_MODAL_ITEMS[this.winIndex] ?? 'play_again',
      difficulty: this.engine.getDifficulty(),
      soundEnabled: this.soundEnabled,
      platformMuted: this.platformMuted,
    };
  }

  public setPlatformMuted(muted: boolean): void {
    if (this.platformMuted === muted) {
      return;
    }
    this.platformMuted = muted;
    this.emit();
  }

  public setGalleryColumns(columns: number): void {
    if (!Number.isFinite(columns)) {
      return;
    }
    this.galleryColumns = Math.max(1, Math.floor(columns));
  }

  public subscribe(listener: UiStateListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public handleAction(action: RemoteAction): void {
    // Dedicated TV remote Exit button attempts to close the app directly when allowed
    if (action === 'exit') {
      if (this.allowExit) {
        this.callbacks.onExitConfirmed?.();
      }
      return;
    }

    switch (this.mode) {
      case 'start':
        this.handleStartAction(action);
        break;
      case 'playing':
        this.handlePlayingAction(action);
        break;
      case 'menu':
        this.handleMenuAction(action);
        break;
      case 'gallery':
        this.handleGalleryAction(action);
        break;
      case 'contacts':
        this.handleContactsAction(action);
        break;
      case 'confirm_exit':
        this.handleConfirmExitAction(action);
        break;
      case 'won':
        this.handleWonAction(action);
        break;
    }
  }

  public showWin(): void {
    this.pendingMenuDifficulty = null;
    this.mode = 'won';
    this.winIndex = 0;
    this.emit();
  }

  public selectStartDifficulty(difficulty: DifficultyId): void {
    if (this.mode !== 'start') {
      return;
    }
    const idx = DIFFICULTY_ORDER.indexOf(difficulty);
    if (idx !== -1 && idx !== this.startDifficultyIndex) {
      this.startDifficultyIndex = idx;
      this.callbacks.onUiSound?.('move');
      this.emit();
    }
  }

  public startGame(difficulty?: DifficultyId): void {
    const chosen: DifficultyId =
      difficulty ?? DIFFICULTY_ORDER[this.startDifficultyIndex] ?? 'easy';
    const idx = DIFFICULTY_ORDER.indexOf(chosen);
    if (idx !== -1) {
      this.startDifficultyIndex = idx;
    }

    const current = this.engine.getDifficulty();
    this.pendingMenuDifficulty = null;
    this.mode = 'playing';

    if (chosen !== current) {
      this.callbacks.onDifficultyChange?.(chosen);
      this.engine.setDifficulty(chosen);
    } else {
      this.engine.restart();
    }
    this.callbacks.onUiSound?.('confirm');
    this.emit();
  }

  public openMenu(): void {
    if (this.mode === 'menu') {
      return;
    }
    this.engine.pause();
    this.pendingMenuDifficulty = null;
    this.mode = 'menu';
    this.menuIndex = 0;
    this.emit();
  }

  public closeMenu(): void {
    if (
      this.mode !== 'menu' &&
      this.mode !== 'confirm_exit' &&
      this.mode !== 'gallery' &&
      this.mode !== 'contacts'
    ) {
      return;
    }
    this.pendingMenuDifficulty = null;
    if (this.engine.getPhase() === 'won') {
      this.mode = 'won';
    } else {
      this.mode = 'playing';
      this.engine.resume();
    }
    this.emit();
  }

  public openGallery(returnTo: 'start' | 'menu' = 'menu'): void {
    this.galleryReturnMode = returnTo;
    this.mode = 'gallery';
    this.galleryIndex = 0;
    this.galleryFocusOnBack = false;
    this.emit();
  }

  public closeGallery(): void {
    if (this.mode !== 'gallery') {
      return;
    }
    this.galleryFocusOnBack = false;
    this.mode = this.galleryReturnMode;
    this.emit();
  }

  public openContacts(): void {
    this.mode = 'contacts';
    this.emit();
  }

  public closeContacts(): void {
    if (this.mode !== 'contacts') {
      return;
    }
    this.mode = 'menu';
    this.emit();
  }

  public openConfirmExit(returnTo?: Exclude<UiMode, 'confirm_exit'>): void {
    if (!this.allowExit) {
      return;
    }
    const prevMode = this.mode;
    if (prevMode === 'playing') {
      this.engine.pause();
    }
    if (returnTo !== undefined) {
      this.exitReturnMode = returnTo;
    } else if (prevMode !== 'confirm_exit') {
      this.exitReturnMode = prevMode;
    }
    this.mode = 'confirm_exit';
    this.exitIndex = 0; // Default to Cancel for safety
    this.emit();
  }

  public selectGalleryIndex(index: number): void {
    if (this.mode !== 'gallery') {
      return;
    }
    if (
      index >= 0 &&
      index < TOTAL_UNIQUE_FIGURES &&
      (index !== this.galleryIndex || this.galleryFocusOnBack)
    ) {
      this.galleryIndex = index;
      this.galleryFocusOnBack = false;
      this.callbacks.onUiSound?.('move');
      this.emit();
    }
  }

  public focusGalleryBack(): void {
    if (this.mode !== 'gallery' || this.galleryFocusOnBack) {
      return;
    }
    this.galleryFocusOnBack = true;
    this.callbacks.onUiSound?.('move');
    this.emit();
  }

  public selectMenuItem(item: MenuItemId): void {
    if (this.mode !== 'menu') {
      return;
    }
    const idx = this.menuItems.indexOf(item);
    if (idx !== -1 && idx !== this.menuIndex) {
      this.menuIndex = idx;
      this.callbacks.onUiSound?.('move');
      this.emit();
    }
  }

  public activateMenuItem(item: MenuItemId): void {
    if (this.mode !== 'menu') {
      return;
    }
    const idx = this.menuItems.indexOf(item);
    if (idx !== -1) {
      this.menuIndex = idx;
      this.executeFocusedMenuItem();
    }
  }

  public selectExitItem(item: ConfirmExitItemId): void {
    if (this.mode !== 'confirm_exit') {
      return;
    }
    const idx = CONFIRM_EXIT_ITEMS.indexOf(item);
    if (idx !== -1 && idx !== this.exitIndex) {
      this.exitIndex = idx;
      this.callbacks.onUiSound?.('move');
      this.emit();
    }
  }

  public activateExitItem(item: ConfirmExitItemId): void {
    if (this.mode !== 'confirm_exit') {
      return;
    }
    const idx = CONFIRM_EXIT_ITEMS.indexOf(item);
    if (idx !== -1) {
      this.exitIndex = idx;
      this.executeFocusedExitItem();
    }
  }

  public selectWinItem(item: WinModalItemId): void {
    if (this.mode !== 'won') {
      return;
    }
    const idx = WIN_MODAL_ITEMS.indexOf(item);
    if (idx !== -1 && idx !== this.winIndex) {
      this.winIndex = idx;
      this.callbacks.onUiSound?.('move');
      this.emit();
    }
  }

  public activateWinItem(item: WinModalItemId): void {
    if (this.mode !== 'won') {
      return;
    }
    const idx = WIN_MODAL_ITEMS.indexOf(item);
    if (idx !== -1) {
      this.winIndex = idx;
      this.executeFocusedWinItem();
    }
  }

  public destroy(): void {
    this.listeners.clear();
  }

  private handleStartAction(action: RemoteAction): void {
    switch (action) {
      case 'move_up':
      case 'move_left':
        this.startDifficultyIndex = wrapIndex(
          this.startDifficultyIndex,
          -1,
          DIFFICULTY_ORDER.length,
        );
        this.callbacks.onUiSound?.('move');
        this.emit();
        break;
      case 'move_down':
      case 'move_right':
        this.startDifficultyIndex = wrapIndex(
          this.startDifficultyIndex,
          1,
          DIFFICULTY_ORDER.length,
        );
        this.callbacks.onUiSound?.('move');
        this.emit();
        break;
      case 'confirm':
        this.startGame();
        break;
      case 'back':
        if (this.allowExit) {
          this.openConfirmExit('start');
        }
        break;
    }
  }

  private handlePlayingAction(action: RemoteAction): void {
    if (action === 'back') {
      this.openMenu();
      return;
    }

    if (action === 'confirm') {
      this.engine.openFocusedCard();
      return;
    }

    const direction = actionToDirection(action);
    if (direction) {
      this.engine.moveFocus(direction);
    }
  }

  private handleMenuAction(action: RemoteAction): void {
    const focused = this.menuItems[this.menuIndex] ?? 'resume';

    switch (action) {
      case 'back':
        this.closeMenu();
        break;
      case 'move_up':
        this.menuIndex = wrapIndex(this.menuIndex, -1, this.menuItems.length);
        this.callbacks.onUiSound?.('move');
        this.emit();
        break;
      case 'move_down':
        this.menuIndex = wrapIndex(this.menuIndex, 1, this.menuItems.length);
        this.callbacks.onUiSound?.('move');
        this.emit();
        break;
      case 'move_left':
        if (focused === 'difficulty') {
          this.cycleDifficulty(-1);
        } else if (focused === 'sound') {
          this.toggleSound();
        }
        break;
      case 'move_right':
        if (focused === 'difficulty') {
          this.cycleDifficulty(1);
        } else if (focused === 'sound') {
          this.toggleSound();
        }
        break;
      case 'confirm':
        this.executeFocusedMenuItem();
        break;
    }
  }

  private executeFocusedMenuItem(): void {
    const focused = this.menuItems[this.menuIndex] ?? 'resume';
    switch (focused) {
      case 'resume':
        this.callbacks.onUiSound?.('confirm');
        this.closeMenu();
        break;
      case 'restart':
        this.pendingMenuDifficulty = null;
        this.mode = 'playing';
        this.engine.restart();
        this.callbacks.onUiSound?.('confirm');
        this.emit();
        break;
      case 'difficulty':
        if (this.pendingMenuDifficulty !== null) {
          this.applyMenuDifficulty(this.pendingMenuDifficulty);
        } else {
          this.cycleDifficulty(1);
        }
        break;
      case 'sound':
        this.toggleSound();
        break;
      case 'figures':
        this.callbacks.onUiSound?.('confirm');
        this.openGallery('menu');
        break;
      case 'contacts':
        this.callbacks.onUiSound?.('confirm');
        this.openContacts();
        break;
      case 'exit':
        this.callbacks.onUiSound?.('confirm');
        this.openConfirmExit('menu');
        break;
    }
  }

  private handleGalleryAction(action: RemoteAction): void {
    if (action === 'back') {
      this.closeGallery();
      return;
    }

    if (this.galleryFocusOnBack) {
      if (action === 'confirm') {
        this.callbacks.onUiSound?.('confirm');
        this.closeGallery();
      } else if (action === 'move_down') {
        this.galleryFocusOnBack = false;
        this.callbacks.onUiSound?.('move');
        this.emit();
      }
      return;
    }

    const lastIndex = TOTAL_UNIQUE_FIGURES - 1;
    const cols = this.galleryColumns;
    let next = this.galleryIndex;

    switch (action) {
      case 'move_left':
        next = Math.max(0, this.galleryIndex - 1);
        break;
      case 'move_right':
        next = Math.min(lastIndex, this.galleryIndex + 1);
        break;
      case 'move_up':
        if (this.galleryIndex < cols) {
          this.galleryFocusOnBack = true;
          this.callbacks.onUiSound?.('move');
          this.emit();
          return;
        }
        next = this.galleryIndex - cols;
        break;
      case 'move_down':
        next = Math.min(lastIndex, this.galleryIndex + cols);
        break;
      case 'confirm':
        return;
    }

    if (next !== this.galleryIndex) {
      this.galleryIndex = next;
      this.callbacks.onUiSound?.('move');
      this.emit();
    }
  }

  private handleContactsAction(action: RemoteAction): void {
    if (action === 'back') {
      this.closeContacts();
    } else if (action === 'confirm') {
      this.callbacks.onUiSound?.('confirm');
      this.closeContacts();
    }
  }

  private cancelConfirmExit(): void {
    this.mode = this.exitReturnMode;
    if (this.mode === 'playing') {
      this.engine.resume();
    }
    this.emit();
  }

  private handleConfirmExitAction(action: RemoteAction): void {
    switch (action) {
      case 'back':
        this.cancelConfirmExit();
        break;
      case 'move_left':
      case 'move_up':
        this.exitIndex = wrapIndex(this.exitIndex, -1, CONFIRM_EXIT_ITEMS.length);
        this.callbacks.onUiSound?.('move');
        this.emit();
        break;
      case 'move_right':
      case 'move_down':
        this.exitIndex = wrapIndex(this.exitIndex, 1, CONFIRM_EXIT_ITEMS.length);
        this.callbacks.onUiSound?.('move');
        this.emit();
        break;
      case 'confirm':
        this.executeFocusedExitItem();
        break;
    }
  }

  private executeFocusedExitItem(): void {
    const focused = CONFIRM_EXIT_ITEMS[this.exitIndex] ?? 'cancel';
    this.callbacks.onUiSound?.('confirm');
    if (focused === 'cancel') {
      this.cancelConfirmExit();
    } else {
      this.callbacks.onExitConfirmed?.();
    }
  }

  private handleWonAction(action: RemoteAction): void {
    switch (action) {
      case 'back':
        this.pendingMenuDifficulty = null;
        this.mode = 'menu';
        this.menuIndex = 0;
        this.emit();
        break;
      case 'move_left':
      case 'move_up':
        this.winIndex = wrapIndex(this.winIndex, -1, WIN_MODAL_ITEMS.length);
        this.callbacks.onUiSound?.('move');
        this.emit();
        break;
      case 'move_right':
      case 'move_down':
        this.winIndex = wrapIndex(this.winIndex, 1, WIN_MODAL_ITEMS.length);
        this.callbacks.onUiSound?.('move');
        this.emit();
        break;
      case 'confirm':
        this.executeFocusedWinItem();
        break;
    }
  }

  private executeFocusedWinItem(): void {
    const focused = WIN_MODAL_ITEMS[this.winIndex] ?? 'play_again';
    this.callbacks.onUiSound?.('confirm');
    if (focused === 'play_again') {
      this.pendingMenuDifficulty = null;
      this.mode = 'playing';
      this.engine.restart();
      this.emit();
    } else {
      this.pendingMenuDifficulty = null;
      this.mode = 'menu';
      this.menuIndex = 0;
      this.emit();
    }
  }

  private hasActiveRoundProgress(): boolean {
    const snap = this.engine.getSnapshot();
    if (snap.phase === 'won') {
      return false;
    }
    return (
      snap.moves > 0 ||
      snap.foundPairs > 0 ||
      snap.cards.some((card) => card.visibility !== 'closed')
    );
  }

  private applyMenuDifficulty(nextDifficulty: DifficultyId): void {
    const nextIdx = DIFFICULTY_ORDER.indexOf(nextDifficulty);
    if (nextIdx !== -1) {
      this.startDifficultyIndex = nextIdx;
    }
    this.pendingMenuDifficulty = null;
    this.engine.setDifficulty(nextDifficulty);
    // Stay inside menu so user can inspect the newly selected difficulty or press Resume/Back
    this.engine.pause();
    this.mode = 'menu';
    this.callbacks.onDifficultyChange?.(nextDifficulty);
    this.callbacks.onUiSound?.('confirm');
    this.emit();
  }

  private cycleDifficulty(delta: number): void {
    const current = this.engine.getDifficulty();
    const base = this.pendingMenuDifficulty ?? current;
    const baseIdx = DIFFICULTY_ORDER.indexOf(base);
    const nextIdx = wrapIndex(baseIdx === -1 ? 0 : baseIdx, delta, DIFFICULTY_ORDER.length);
    const nextDifficulty = DIFFICULTY_ORDER[nextIdx] ?? 'easy';

    // Protect an in-progress round from accidental destruction by staging until OK confirms
    if (this.hasActiveRoundProgress()) {
      this.pendingMenuDifficulty = nextDifficulty === current ? null : nextDifficulty;
      this.callbacks.onUiSound?.('move');
      this.emit();
      return;
    }

    this.applyMenuDifficulty(nextDifficulty);
  }

  public toggleSound(): void {
    if (this.platformMuted) {
      return;
    }
    this.soundEnabled = !this.soundEnabled;
    this.callbacks.onSoundToggle?.(this.soundEnabled);
    this.emit();
  }

  private emit(): void {
    const state = this.getState();
    for (const listener of Array.from(this.listeners)) {
      listener(state);
    }
  }
}
