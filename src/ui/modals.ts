import { FIGURE_CATALOG, getFigureById } from '../assets/figureCatalog';
import {
  DIFFICULTY_ORDER,
  getDifficultyPreset,
  type DifficultyId,
} from '../core/presets';
import type { BestRecord, GameSnapshot } from '../core/types';
import {
  CONFIRM_EXIT_ITEMS,
  MENU_ITEMS,
  WIN_MODAL_ITEMS,
  type ConfirmExitItemId,
  type MenuItemId,
  type UiStateSnapshot,
  type WinModalItemId,
} from '../input/focusManager';
import { formatElapsedTime } from './formatTime';

export const SUPPORT_EMAIL = 'figuresmatch@gmail.com';
const MODAL_TITLE_ID = 'mtf3d-modal-title';

export interface ModalRenderContext {
  readonly ui: UiStateSnapshot;
  readonly snapshot: GameSnapshot;
  readonly getBestRecord: (difficulty: DifficultyId) => BestRecord | null;
  readonly isNewBest: boolean;
  readonly exitStatusMessage: string;
}

export interface TvModalsCallbacks {
  readonly onSelectStartDifficulty: (difficulty: DifficultyId) => void;
  readonly onStartGame: (difficulty: DifficultyId) => void;
  readonly onSelectMenuItem: (item: MenuItemId) => void;
  readonly onActivateMenuItem: (item: MenuItemId) => void;
  readonly onSelectGalleryIndex: (index: number) => void;
  readonly onFocusGalleryBack: () => void;
  readonly onCloseGallery: () => void;
  readonly onCloseContacts: () => void;
  readonly onSelectExitItem: (item: ConfirmExitItemId) => void;
  readonly onActivateExitItem: (item: ConfirmExitItemId) => void;
  readonly onSelectWinItem: (item: WinModalItemId) => void;
  readonly onActivateWinItem: (item: WinModalItemId) => void;
  readonly onBackdropClose?: () => void;
}

export interface TvModalsOptions {
  readonly isTvPlatform?: boolean;
  readonly menuItems?: readonly MenuItemId[];
  readonly useWebControlsCopy?: boolean;
}

interface MountedGalleryRefs {
  readonly scrollEl: HTMLDivElement;
  readonly activeLabelEl: HTMLDivElement;
  readonly backBtnEl: HTMLButtonElement;
  readonly cardEls: readonly HTMLDivElement[];
  focusedIndex: number;
  focusOnBack: boolean;
}

type MountedPanel =
  | {
      readonly kind: 'start';
      readonly buttons: Map<DifficultyId, HTMLButtonElement>;
    }
  | {
      readonly kind: 'menu';
      readonly subtitleEl: HTMLParagraphElement;
      readonly resumeLabelEl: HTMLSpanElement;
      readonly difficultyValueEl: HTMLSpanElement;
      readonly soundValueEl: HTMLSpanElement;
      readonly buttons: Map<MenuItemId, HTMLButtonElement>;
    }
  | {
      readonly kind: 'gallery';
      readonly refs: MountedGalleryRefs;
    }
  | {
      readonly kind: 'contacts';
    }
  | {
      readonly kind: 'confirm_exit';
      readonly buttons: Map<ConfirmExitItemId, HTMLButtonElement>;
      readonly noteEl: HTMLDivElement;
    }
  | {
      readonly kind: 'won';
      readonly buttons: Map<WinModalItemId, HTMLButtonElement>;
    };

function blurStaleActiveElement(focusedEl: HTMLElement | null): void {
  if (typeof document === 'undefined') {
    return;
  }
  const active = document.activeElement as { blur?: () => void } | null;
  if (active && active !== focusedEl && typeof active.blur === 'function') {
    active.blur();
  }
}

function syncFocusedButton<K>(
  buttons: Map<K, HTMLButtonElement>,
  focusedKey: K,
): void {
  let focusedEl: HTMLButtonElement | null = null;
  for (const [key, btn] of buttons.entries()) {
    const isFocused = key === focusedKey;
    btn.classList.toggle('is-focused', isFocused);
    if (isFocused) {
      focusedEl = btn;
    }
  }
  blurStaleActiveElement(focusedEl);
}

function findGalleryIndexFromTarget(target: EventTarget | null): number | null {
  const el = target as {
    closest?: (selector: string) => { getAttribute?: (name: string) => string | null } | null;
  } | null;
  if (!el || typeof el.closest !== 'function') {
    return null;
  }
  const item = el.closest('.gallery-item');
  const raw = item && typeof item.getAttribute === 'function'
    ? item.getAttribute('data-figure-id')
    : null;
  if (raw === null) {
    return null;
  }
  const parsed = Number(raw);
  return Number.isInteger(parsed) ? parsed : null;
}

/**
 * 10-Foot Smart TV Modal Layer:
 * Start Screen, In-Game Pause/Menu, Figures Gallery, Exit Confirmation, and Victory Summary.
 * Keeps the active panel DOM mounted across D-pad moves so CSS focus transitions stay smooth.
 */
export class TvModals {
  public readonly scrimEl: HTMLDivElement;
  private readonly callbacks: TvModalsCallbacks;
  private readonly menuItems: readonly MenuItemId[];
  private readonly useWebControlsCopy: boolean;
  private readonly handleScrimClick: (event: MouseEvent) => void;
  private readonly handleScrimKeyDown: (event: KeyboardEvent) => void;
  private mounted: MountedPanel | null = null;
  private suppressNextGalleryAutoScroll = false;

  public constructor(callbacks: TvModalsCallbacks, options: TvModalsOptions = {}) {
    this.callbacks = callbacks;
    this.menuItems = options.menuItems ?? MENU_ITEMS;
    this.useWebControlsCopy = Boolean(options.useWebControlsCopy);

    const scrim = document.createElement('div');
    scrim.className = 'modal-scrim';
    scrim.setAttribute('role', 'dialog');
    scrim.setAttribute('aria-modal', 'true');
    scrim.setAttribute('aria-hidden', 'true');

    this.handleScrimClick = (event: MouseEvent) => {
      if (event && event.target === scrim) {
        this.callbacks.onBackdropClose?.();
      }
    };
    this.handleScrimKeyDown = (event: KeyboardEvent) => {
      if (
        this.mounted !== null &&
        event &&
        event.key === 'Tab' &&
        typeof event.preventDefault === 'function'
      ) {
        // Keep focus trapped inside modal while open (D-pad / Arrow keys drive navigation)
        event.preventDefault();
      }
    };
    scrim.addEventListener('click', this.handleScrimClick);
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('keydown', this.handleScrimKeyDown);
    }
    this.scrimEl = scrim;
  }

  public render(ctx: ModalRenderContext): void {
    const { ui } = ctx;

    if (ui.mode === 'playing') {
      this.mounted = null;
      this.scrimEl.classList.remove('is-visible');
      this.scrimEl.setAttribute('aria-hidden', 'true');
      this.scrimEl.removeAttribute('aria-labelledby');
      this.scrimEl.innerHTML = '';
      return;
    }

    this.scrimEl.classList.add('is-visible');
    this.scrimEl.setAttribute('aria-hidden', 'false');
    this.scrimEl.setAttribute('aria-labelledby', MODAL_TITLE_ID);

    // Update the already-mounted panel in place so button transitions animate cleanly
    if (this.mounted && this.mounted.kind === ui.mode) {
      this.updateMountedPanel(this.mounted, ctx);
      return;
    }

    this.mounted = null;

    let panel: HTMLDivElement;
    switch (ui.mode) {
      case 'start':
        panel = this.buildStartPanel(ctx);
        break;
      case 'menu':
        panel = this.buildMenuPanel();
        break;
      case 'gallery':
        panel = this.buildGalleryPanel();
        break;
      case 'contacts':
        panel = this.buildContactsPanel();
        break;
      case 'confirm_exit':
        panel = this.buildConfirmExitPanel(ctx);
        break;
      case 'won':
        panel = this.buildWinPanel(ctx);
        break;
    }

    this.scrimEl.innerHTML = '';
    this.scrimEl.appendChild(panel);

    if (this.mounted) {
      this.updateMountedPanel(this.mounted, ctx);
    }
  }

  public destroy(): void {
    this.scrimEl.removeEventListener('click', this.handleScrimClick);
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('keydown', this.handleScrimKeyDown);
    }
    this.mounted = null;
    this.scrimEl.innerHTML = '';
  }

  private updateMountedPanel(mounted: MountedPanel, ctx: ModalRenderContext): void {
    const { ui } = ctx;
    switch (mounted.kind) {
      case 'start':
        syncFocusedButton(mounted.buttons, ui.focusedStartDifficulty);
        break;
      case 'menu': {
        mounted.subtitleEl.textContent =
          ctx.snapshot.phase === 'won'
            ? `Completed · ${String(ctx.snapshot.foundPairs)} / ${String(ctx.snapshot.totalPairs)} pairs found`
            : `Paused · ${String(ctx.snapshot.foundPairs)} / ${String(ctx.snapshot.totalPairs)} pairs found`;
        mounted.resumeLabelEl.textContent =
          ctx.snapshot.phase === 'won' ? 'Back to Summary' : 'Resume';
        if (ui.pendingMenuDifficulty !== null) {
          const confirmHint = this.useWebControlsCopy ? 'Enter' : 'OK';
          mounted.difficultyValueEl.textContent = `◀ ${getDifficultyPreset(ui.pendingMenuDifficulty).label} ▶ · ${confirmHint}`;
        } else {
          mounted.difficultyValueEl.textContent = `◀ ${getDifficultyPreset(ui.difficulty).label} ▶`;
        }
        mounted.soundValueEl.textContent = ui.platformMuted
          ? 'Muted'
          : ui.soundEnabled
            ? 'On'
            : 'Off';
        syncFocusedButton(mounted.buttons, ui.focusedMenuItem);
        break;
      }
      case 'gallery':
        this.updateGalleryFocus(
          mounted.refs,
          ui.focusedGalleryIndex,
          ui.galleryFocusOnBack,
        );
        break;
      case 'contacts':
        break;
      case 'confirm_exit':
        syncFocusedButton(mounted.buttons, ui.focusedExitItem);
        mounted.noteEl.textContent = ctx.exitStatusMessage;
        mounted.noteEl.style.display = ctx.exitStatusMessage ? '' : 'none';
        break;
      case 'won':
        syncFocusedButton(mounted.buttons, ui.focusedWinItem);
        break;
    }
  }

  private buildStartPanel(ctx: ModalRenderContext): HTMLDivElement {
    const panel = document.createElement('div');
    panel.className = 'modal-panel modal-panel--wide modal-panel--start';

    const eyebrow = document.createElement('div');
    eyebrow.className = 'modal-eyebrow';
    eyebrow.textContent = '3D MEMORY GAME';

    const title = document.createElement('h1');
    title.id = MODAL_TITLE_ID;
    title.className = 'modal-title modal-title--hero';
    title.textContent = 'Match the Figures 3D';

    const subtitle = document.createElement('p');
    subtitle.className = 'modal-subtitle';
    subtitle.textContent =
      'Find matching geometric pairs hidden across all 6 walls of the rotating cube.';

    const actions = document.createElement('div');
    actions.className = 'modal-actions';
    const buttons = new Map<DifficultyId, HTMLButtonElement>();

    for (const diffId of DIFFICULTY_ORDER) {
      const preset = getDifficultyPreset(diffId);
      const best = ctx.getBestRecord(diffId);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'modal-btn modal-btn--preset';

      const left = document.createElement('div');
      left.className = 'preset-left';

      const nameEl = document.createElement('span');
      nameEl.className = 'preset-name';
      nameEl.textContent = preset.label;

      const metaEl = document.createElement('span');
      metaEl.className = 'preset-meta';
      metaEl.textContent = `${String(preset.totalPairs)} pairs · ${String(preset.totalCards)} cards`;

      left.appendChild(nameEl);
      left.appendChild(metaEl);

      const right = document.createElement('div');
      right.className = 'preset-right';
      right.textContent = best
        ? `Best: ${formatElapsedTime(best.bestTimeMs)} · ${String(best.fewestMoves)} moves`
        : 'Start →';

      btn.appendChild(left);
      btn.appendChild(right);

      btn.addEventListener('mouseenter', () => {
        this.callbacks.onSelectStartDifficulty(diffId);
      });
      btn.addEventListener('click', () => {
        this.callbacks.onStartGame(diffId);
      });

      buttons.set(diffId, btn);
      actions.appendChild(btn);
    }

    panel.appendChild(eyebrow);
    panel.appendChild(title);
    panel.appendChild(subtitle);
    panel.appendChild(actions);

    this.mounted = { kind: 'start', buttons };
    return panel;
  }

  private buildMenuPanel(): HTMLDivElement {
    const panel = document.createElement('div');
    panel.className = 'modal-panel modal-panel--menu';

    const title = document.createElement('h2');
    title.id = MODAL_TITLE_ID;
    title.className = 'modal-title';
    title.textContent = 'Game Menu';
    panel.appendChild(title);

    const subtitle = document.createElement('p');
    subtitle.className = 'modal-subtitle';
    panel.appendChild(subtitle);

    const actions = document.createElement('div');
    actions.className = 'modal-actions';
    const buttons = new Map<MenuItemId, HTMLButtonElement>();

    const resumeLabelEl = document.createElement('span');
    const difficultyValueEl = document.createElement('span');
    difficultyValueEl.className = 'modal-btn-value';

    const soundValueEl = document.createElement('span');
    soundValueEl.className = 'modal-btn-value';

    const labels: Record<MenuItemId, string> = {
      resume: 'Resume',
      restart: 'Restart Cube',
      difficulty: 'Difficulty',
      sound: 'Sound',
      figures: 'Figures Gallery',
      contacts: 'Contacts',
      exit: 'Exit App',
    };

    for (const itemId of this.menuItems) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'modal-btn';

      if (itemId === 'resume') {
        resumeLabelEl.textContent = labels.resume;
        btn.appendChild(resumeLabelEl);
      } else {
        const leftSpan = document.createElement('span');
        leftSpan.textContent = labels[itemId];
        btn.appendChild(leftSpan);
      }

      if (itemId === 'difficulty') {
        btn.appendChild(difficultyValueEl);
      } else if (itemId === 'sound') {
        btn.appendChild(soundValueEl);
      }

      btn.addEventListener('mouseenter', () => {
        this.callbacks.onSelectMenuItem(itemId);
      });
      btn.addEventListener('click', () => {
        this.callbacks.onActivateMenuItem(itemId);
      });

      buttons.set(itemId, btn);
      actions.appendChild(btn);
    }

    panel.appendChild(actions);

    this.mounted = {
      kind: 'menu',
      subtitleEl: subtitle,
      resumeLabelEl,
      difficultyValueEl,
      soundValueEl,
      buttons,
    };
    return panel;
  }

  private buildGalleryPanel(): HTMLDivElement {
    const panel = document.createElement('div');
    panel.className = 'modal-panel modal-panel--gallery';

    const header = document.createElement('div');
    header.className = 'gallery-header';

    const titleGroup = document.createElement('div');
    titleGroup.className = 'gallery-title-group';

    const title = document.createElement('h2');
    title.id = MODAL_TITLE_ID;
    title.className = 'gallery-title';
    title.textContent = 'Figures Gallery';

    const activeLabel = document.createElement('div');
    activeLabel.className = 'gallery-active-readout';

    titleGroup.appendChild(title);
    titleGroup.appendChild(activeLabel);

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'gallery-back-btn';
    backBtn.textContent = '← Back';
    backBtn.addEventListener('mouseenter', () => {
      this.callbacks.onFocusGalleryBack();
    });
    backBtn.addEventListener('click', () => {
      this.callbacks.onCloseGallery();
    });

    header.appendChild(titleGroup);
    header.appendChild(backBtn);

    const scrollEl = document.createElement('div');
    scrollEl.className = 'gallery-scroll';

    const listEl = document.createElement('div');
    listEl.className = 'gallery-list';

    const cardEls: HTMLDivElement[] = [];
    const frag =
      typeof document.createDocumentFragment === 'function'
        ? document.createDocumentFragment()
        : null;

    for (const fig of FIGURE_CATALOG) {
      const slot = document.createElement('div');
      slot.className = 'gallery-slot';

      const card = document.createElement('div');
      card.className = 'gallery-item';
      card.setAttribute('data-figure-id', String(fig.id));

      const preview = document.createElement('div');
      preview.className = 'gallery-svg';
      preview.innerHTML = fig.svgMarkup;

      const label = document.createElement('div');
      label.className = 'gallery-label';
      label.textContent = `#${String(fig.id + 1)} ${fig.name}`;

      card.appendChild(preview);
      card.appendChild(label);

      slot.appendChild(card);
      (frag ?? listEl).appendChild(slot);
      cardEls.push(card);
    }

    if (frag) {
      listEl.appendChild(frag);
    }

    // Delegated listeners avoid 150 per-card bindings and suppress jarring hover scroll jumps
    listEl.addEventListener('mouseover', (event) => {
      const figIndex = findGalleryIndexFromTarget(event.target);
      if (figIndex !== null) {
        this.suppressNextGalleryAutoScroll = true;
        this.callbacks.onSelectGalleryIndex(figIndex);
        this.suppressNextGalleryAutoScroll = false;
      }
    });
    listEl.addEventListener('click', (event) => {
      const figIndex = findGalleryIndexFromTarget(event.target);
      if (figIndex !== null) {
        this.suppressNextGalleryAutoScroll = true;
        this.callbacks.onSelectGalleryIndex(figIndex);
        this.suppressNextGalleryAutoScroll = false;
      }
    });

    scrollEl.appendChild(listEl);
    panel.appendChild(header);
    panel.appendChild(scrollEl);

    this.mounted = {
      kind: 'gallery',
      refs: {
        scrollEl,
        activeLabelEl: activeLabel,
        backBtnEl: backBtn,
        cardEls,
        focusedIndex: -1,
        focusOnBack: false,
      },
    };

    return panel;
  }

  private updateGalleryFocus(
    refs: MountedGalleryRefs,
    nextIndex: number,
    focusOnBack: boolean,
  ): void {
    if (refs.focusedIndex >= 0) {
      refs.cardEls[refs.focusedIndex]?.classList.remove('is-focused');
    }

    refs.focusOnBack = focusOnBack;
    refs.backBtnEl.classList.toggle('is-focused', focusOnBack);
    blurStaleActiveElement(focusOnBack ? refs.backBtnEl : null);

    if (focusOnBack) {
      refs.focusedIndex = -1;
      refs.activeLabelEl.textContent = this.useWebControlsCopy
        ? 'Press Enter to return'
        : 'Press OK to return';
      return;
    }

    refs.focusedIndex = nextIndex;
    const activeCard = refs.cardEls[nextIndex];
    if (activeCard) {
      activeCard.classList.add('is-focused');

      // Only auto-scroll on D-pad / keyboard navigation (never jump under stationary hover pointer)
      if (!this.suppressNextGalleryAutoScroll) {
        // Chromium 53+ safe nearest-scroll calculation (avoids scrollIntoView options object)
        const slotEl = activeCard.parentElement;
        if (slotEl) {
          const top = slotEl.offsetTop;
          const bottom = top + slotEl.offsetHeight;
          const viewTop = refs.scrollEl.scrollTop;
          const viewBottom = viewTop + refs.scrollEl.clientHeight;
          if (top < viewTop + 10) {
            refs.scrollEl.scrollTop = Math.max(0, top - 10);
          } else if (bottom > viewBottom - 10) {
            refs.scrollEl.scrollTop = bottom - refs.scrollEl.clientHeight + 10;
          }
        }
      }
    }

    const fig = getFigureById(nextIndex);
    refs.activeLabelEl.textContent = `#${String(fig.id + 1)} / ${String(FIGURE_CATALOG.length)} · ${fig.name}`;
  }

  private buildContactsPanel(): HTMLDivElement {
    const panel = document.createElement('div');
    panel.className = 'modal-panel modal-panel--contacts';

    const title = document.createElement('h2');
    title.id = MODAL_TITLE_ID;
    title.className = 'modal-title';
    title.textContent = 'Contacts';
    panel.appendChild(title);

    const subtitle = document.createElement('p');
    subtitle.className = 'modal-subtitle';
    subtitle.textContent = 'Questions, feedback, or support? Contact us by email:';
    panel.appendChild(subtitle);

    const card = document.createElement('div');
    card.className = 'contacts-card';

    const label = document.createElement('div');
    label.className = 'contacts-label';
    label.textContent = 'Support Email';

    // Render support email as non-navigating plain text across all platforms (TV, desktop, mobile, portals)
    const emailEl = document.createElement('span');
    emailEl.className = 'contacts-email';
    emailEl.textContent = SUPPORT_EMAIL;

    card.appendChild(label);
    card.appendChild(emailEl);
    panel.appendChild(card);

    const row = document.createElement('div');
    row.className = 'modal-actions modal-actions--row';

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'modal-btn is-focused';
    backBtn.textContent = '← Back';
    backBtn.addEventListener('click', () => {
      this.callbacks.onCloseContacts();
    });

    row.appendChild(backBtn);
    panel.appendChild(row);

    this.mounted = { kind: 'contacts' };
    return panel;
  }

  private buildConfirmExitPanel(ctx: ModalRenderContext): HTMLDivElement {
    const panel = document.createElement('div');
    panel.className = 'modal-panel';

    const title = document.createElement('h2');
    title.id = MODAL_TITLE_ID;
    title.className = 'modal-title';
    title.textContent = 'Exit Game?';
    panel.appendChild(title);

    const subtitle = document.createElement('p');
    subtitle.className = 'modal-subtitle';
    subtitle.textContent = 'Are you sure you want to close Match the Figures 3D?';
    panel.appendChild(subtitle);

    const row = document.createElement('div');
    row.className = 'modal-actions modal-actions--row';
    const buttons = new Map<ConfirmExitItemId, HTMLButtonElement>();

    for (const itemId of CONFIRM_EXIT_ITEMS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'modal-btn';
      if (itemId === 'confirm') {
        btn.classList.add('modal-btn--danger');
      }
      btn.textContent = itemId === 'cancel' ? 'Cancel' : 'Exit';

      btn.addEventListener('mouseenter', () => {
        this.callbacks.onSelectExitItem(itemId);
      });
      btn.addEventListener('click', () => {
        this.callbacks.onActivateExitItem(itemId);
      });

      buttons.set(itemId, btn);
      row.appendChild(btn);
    }

    panel.appendChild(row);

    const noteEl = document.createElement('div');
    noteEl.className = 'modal-note';
    noteEl.textContent = ctx.exitStatusMessage;
    noteEl.style.display = ctx.exitStatusMessage ? '' : 'none';
    panel.appendChild(noteEl);

    this.mounted = { kind: 'confirm_exit', buttons, noteEl };
    return panel;
  }

  private buildWinPanel(ctx: ModalRenderContext): HTMLDivElement {
    const panel = document.createElement('div');
    panel.className = 'modal-panel modal-panel--wide';

    if (ctx.isNewBest) {
      const badge = document.createElement('div');
      badge.className = 'win-new-best';
      badge.textContent = '★ NEW BEST RECORD ★';
      panel.appendChild(badge);
    }

    const title = document.createElement('h2');
    title.id = MODAL_TITLE_ID;
    title.className = 'modal-title modal-title--hero';
    title.textContent = 'Cube Cleared!';
    panel.appendChild(title);

    const preset = getDifficultyPreset(ctx.snapshot.difficulty);
    const subtitle = document.createElement('p');
    subtitle.className = 'modal-subtitle';
    subtitle.textContent = `${preset.label} · All ${String(ctx.snapshot.totalPairs)} pairs matched`;
    panel.appendChild(subtitle);

    const summary = document.createElement('div');
    summary.className = 'win-summary';

    const best = ctx.getBestRecord(ctx.snapshot.difficulty);
    const statItems = [
      { label: 'Final Time', value: formatElapsedTime(ctx.snapshot.elapsedMs) },
      { label: 'Total Moves', value: String(ctx.snapshot.moves) },
      {
        label: 'Best Time',
        value: best
          ? formatElapsedTime(best.bestTimeMs)
          : formatElapsedTime(ctx.snapshot.elapsedMs),
      },
      {
        label: 'Best Moves',
        value: best ? String(best.fewestMoves) : String(ctx.snapshot.moves),
      },
    ];

    for (const item of statItems) {
      const card = document.createElement('div');
      card.className = 'win-stat-card';

      const lbl = document.createElement('div');
      lbl.className = 'win-stat-label';
      lbl.textContent = item.label;

      const val = document.createElement('div');
      val.className = 'win-stat-value';
      val.textContent = item.value;

      card.appendChild(lbl);
      card.appendChild(val);
      summary.appendChild(card);
    }

    panel.appendChild(summary);

    const row = document.createElement('div');
    row.className = 'modal-actions modal-actions--row';
    const buttons = new Map<WinModalItemId, HTMLButtonElement>();

    for (const itemId of WIN_MODAL_ITEMS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'modal-btn';
      btn.textContent = itemId === 'play_again' ? 'Play Again' : 'Menu';

      btn.addEventListener('mouseenter', () => {
        this.callbacks.onSelectWinItem(itemId);
      });
      btn.addEventListener('click', () => {
        this.callbacks.onActivateWinItem(itemId);
      });

      buttons.set(itemId, btn);
      row.appendChild(btn);
    }

    panel.appendChild(row);
    this.mounted = { kind: 'won', buttons };
    return panel;
  }
}
