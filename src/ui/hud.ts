import { getDifficultyPreset } from '../core/presets';
import type { BestRecord, GameSnapshot } from '../core/types';
import type { UiMode, UiStateSnapshot } from '../input/focusManager';
import type { SupportLayout } from '../renderer/stageLayout';
import { formatElapsedTime } from './formatTime';

export const SUPPORT_QR_SRC = './buymeacoffee-qr.jpg';
export const SUPPORT_BADGE_SRC = './buymeacoffee-badge.png';

interface LegendEntry {
  readonly keyLabel: string;
  readonly actionLabel: string;
}

const LEGEND_BY_MODE: Readonly<Record<UiMode, readonly LegendEntry[]>> = {
  start: [
    { keyLabel: '▲ ▼', actionLabel: 'Choose Difficulty' },
    { keyLabel: 'OK / Enter', actionLabel: 'Start Game' },
    { keyLabel: 'Back / Esc', actionLabel: 'Exit' },
  ],
  playing: [
    { keyLabel: '▲ ▼ ◀ ▶', actionLabel: 'Move & Rotate Cube' },
    { keyLabel: 'OK / Enter', actionLabel: 'Open Card' },
    { keyLabel: 'Back / Esc', actionLabel: 'Menu' },
  ],
  menu: [
    { keyLabel: '▲ ▼', actionLabel: 'Select' },
    { keyLabel: '◀ ▶', actionLabel: 'Change Option' },
    { keyLabel: 'OK / Enter', actionLabel: 'Confirm' },
    { keyLabel: 'Back / Esc', actionLabel: 'Resume' },
  ],
  gallery: [
    { keyLabel: '▲ ▼ ◀ ▶', actionLabel: 'Browse Figures' },
    { keyLabel: 'OK / Enter', actionLabel: 'Confirm' },
    { keyLabel: 'Back / Esc', actionLabel: 'Back' },
  ],
  contacts: [
    { keyLabel: 'OK / Enter', actionLabel: 'Back' },
    { keyLabel: 'Back / Esc', actionLabel: 'Back' },
  ],
  confirm_exit: [
    { keyLabel: '◀ ▶', actionLabel: 'Select' },
    { keyLabel: 'OK / Enter', actionLabel: 'Confirm' },
    { keyLabel: 'Back / Esc', actionLabel: 'Cancel' },
  ],
  won: [
    { keyLabel: '◀ ▶', actionLabel: 'Select' },
    { keyLabel: 'OK / Enter', actionLabel: 'Confirm' },
    { keyLabel: 'Back / Esc', actionLabel: 'Menu' },
  ],
};

export interface TvHudCallbacks {
  readonly onOpenMenu?: () => void;
  readonly onToggleSound?: () => void;
}

function containsNode(parent: HTMLElement, target: EventTarget | null): boolean {
  if (!target) {
    return false;
  }
  if (parent === target) {
    return true;
  }
  if (typeof parent.contains === 'function') {
    return parent.contains(target as Node);
  }
  return false;
}

/**
 * 10-Foot Smart TV Top HUD & Context-Aware Bottom Remote Legend.
 */
export class TvHud {
  public readonly headerEl: HTMLElement;
  public readonly legendEl: HTMLElement;
  public readonly supportEl: HTMLElement;

  private readonly brandEl: HTMLElement;
  private readonly hudSupportBtnEl: HTMLButtonElement;
  private readonly hudSupportChevronEl: HTMLSpanElement;
  private readonly hudSupportPopoverEl: HTMLDivElement;
  private readonly pairsValEl: HTMLElement;
  private readonly movesValEl: HTMLElement;
  private readonly timerValEl: HTMLElement;
  private readonly bestValEl: HTMLElement;
  private readonly bestWrapEl: HTMLElement;
  private readonly diffBadgeEl: HTMLElement;
  private readonly soundBadgeEl: HTMLButtonElement;
  private readonly menuBtnEl: HTMLButtonElement;

  private lastLegendMode: UiMode | null = null;
  private lastFoundPairs = 0;
  private lastPairsText = '';
  private lastMovesText = '';
  private lastTimerText = '';
  private lastDiffLabel = '';
  private lastBestText = '';
  private lastBestVisible: boolean | null = null;
  private lastSoundEnabled: boolean | null = null;

  private isPlayingMode = false;
  private supportLayout: SupportLayout = { placement: 'side', cardWidthPx: 224 };
  private supportPopoverOpen = false;
  private readonly handleOutsideClick: (event: MouseEvent) => void;

  public constructor(callbacks: TvHudCallbacks = {}) {
    const header = document.createElement('header');
    header.className = 'hud-bar';

    const brandSlot = document.createElement('div');
    brandSlot.className = 'hud-brand-slot';

    const brandEl = document.createElement('div');
    brandEl.className = 'hud-brand';
    brandEl.textContent = 'Match the Figures 3D';

    const hudSupportBtn = document.createElement('button');
    hudSupportBtn.type = 'button';
    hudSupportBtn.className = 'hud-support-btn';
    hudSupportBtn.setAttribute('tabindex', '-1');
    hudSupportBtn.setAttribute('aria-label', 'Support the project via Buy Me a Coffee QR code');
    hudSupportBtn.setAttribute('aria-expanded', 'false');

    const hudSupportImg = document.createElement('img');
    hudSupportImg.className = 'hud-support-btn-img';
    hudSupportImg.setAttribute('src', SUPPORT_BADGE_SRC);
    hudSupportImg.setAttribute('alt', 'Buy Me a Coffee');

    const hudSupportChevron = document.createElement('span');
    hudSupportChevron.className = 'hud-support-chevron';
    hudSupportChevron.textContent = '▾';

    hudSupportBtn.appendChild(hudSupportImg);
    hudSupportBtn.appendChild(hudSupportChevron);

    const hudSupportPopover = document.createElement('div');
    hudSupportPopover.className = 'hud-support-popover';
    hudSupportPopover.setAttribute('role', 'region');
    hudSupportPopover.setAttribute('aria-label', 'Buy Me a Coffee QR code');

    const popQrFrame = document.createElement('div');
    popQrFrame.className = 'hud-support-qr-frame';

    const popQrImg = document.createElement('img');
    popQrImg.className = 'support-qr-img';
    popQrImg.setAttribute('src', SUPPORT_QR_SRC);
    popQrImg.setAttribute('alt', 'Buy Me a Coffee QR code');
    popQrFrame.appendChild(popQrImg);

    const popCaption = document.createElement('p');
    popCaption.className = 'support-qr-caption';
    popCaption.textContent = 'Scan with your phone to support development';

    hudSupportPopover.appendChild(popQrFrame);
    hudSupportPopover.appendChild(popCaption);

    hudSupportBtn.addEventListener('click', (event) => {
      if (event && typeof event.stopPropagation === 'function') {
        event.stopPropagation();
      }
      this.setSupportPopoverOpen(!this.supportPopoverOpen);
    });

    hudSupportPopover.addEventListener('click', (event) => {
      if (event && typeof event.stopPropagation === 'function') {
        event.stopPropagation();
      }
    });

    brandSlot.appendChild(brandEl);
    brandSlot.appendChild(hudSupportBtn);

    const statsEl = document.createElement('div');
    statsEl.className = 'hud-stats';

    const pairsItem = this.createStat('Pairs');
    const movesItem = this.createStat('Moves');
    const timerItem = this.createStat('Time');
    const bestItem = this.createStat('Best');
    bestItem.wrap.classList.add('hud-stat--best');

    const badgesEl = document.createElement('div');
    badgesEl.className = 'hud-badges';

    const diffBadge = document.createElement('div');
    diffBadge.className = 'hud-badge';

    const soundBadge = document.createElement('button');
    soundBadge.type = 'button';
    soundBadge.className = 'hud-badge hud-badge--sound';
    soundBadge.setAttribute('tabindex', '-1');
    soundBadge.setAttribute('aria-label', 'Toggle sound effects');
    soundBadge.setAttribute('aria-pressed', 'true');
    soundBadge.addEventListener('click', () => {
      callbacks.onToggleSound?.();
    });

    const menuBtn = document.createElement('button');
    menuBtn.type = 'button';
    menuBtn.className = 'hud-menu-btn';
    menuBtn.setAttribute('tabindex', '-1');
    menuBtn.setAttribute('aria-label', 'Open Game Menu');
    menuBtn.textContent = '☰ Menu';
    menuBtn.addEventListener('click', () => {
      callbacks.onOpenMenu?.();
    });

    statsEl.appendChild(pairsItem.wrap);
    statsEl.appendChild(movesItem.wrap);
    statsEl.appendChild(timerItem.wrap);
    statsEl.appendChild(bestItem.wrap);

    badgesEl.appendChild(diffBadge);
    badgesEl.appendChild(soundBadge);
    badgesEl.appendChild(menuBtn);

    header.appendChild(brandSlot);
    header.appendChild(statsEl);
    header.appendChild(badgesEl);
    header.appendChild(hudSupportPopover);

    const legend = document.createElement('footer');
    legend.className = 'remote-legend';
    legend.setAttribute('aria-label', 'TV Remote Controls');

    const supportCard = document.createElement('aside');
    supportCard.className = 'support-qr-card';
    supportCard.setAttribute('aria-label', 'Support the game via Buy Me a Coffee QR code');

    const supportBadge = document.createElement('img');
    supportBadge.className = 'support-qr-badge';
    supportBadge.setAttribute('src', SUPPORT_BADGE_SRC);
    supportBadge.setAttribute('alt', 'Buy Me a Coffee');

    const qrFrame = document.createElement('div');
    qrFrame.className = 'support-qr-frame';

    const qrImg = document.createElement('img');
    qrImg.className = 'support-qr-img';
    qrImg.setAttribute('src', SUPPORT_QR_SRC);
    qrImg.setAttribute('alt', 'Buy Me a Coffee QR code');
    qrFrame.appendChild(qrImg);

    const supportCaption = document.createElement('p');
    supportCaption.className = 'support-qr-caption';
    supportCaption.textContent = 'Scan with your phone to support development';

    supportCard.appendChild(supportBadge);
    supportCard.appendChild(qrFrame);
    supportCard.appendChild(supportCaption);

    this.headerEl = header;
    this.legendEl = legend;
    this.supportEl = supportCard;
    this.brandEl = brandEl;
    this.hudSupportBtnEl = hudSupportBtn;
    this.hudSupportChevronEl = hudSupportChevron;
    this.hudSupportPopoverEl = hudSupportPopover;
    this.pairsValEl = pairsItem.value;
    this.movesValEl = movesItem.value;
    this.timerValEl = timerItem.value;
    this.bestValEl = bestItem.value;
    this.bestWrapEl = bestItem.wrap;
    this.diffBadgeEl = diffBadge;
    this.soundBadgeEl = soundBadge;
    this.menuBtnEl = menuBtn;

    // Capture-phase dismissal prevents clicking through onto a card AND works over rotate buttons
    this.handleOutsideClick = (event: MouseEvent) => {
      if (!this.supportPopoverOpen) {
        return;
      }
      const target = event?.target ?? null;
      if (
        containsNode(this.hudSupportPopoverEl, target) ||
        containsNode(this.hudSupportBtnEl, target)
      ) {
        return;
      }
      this.setSupportPopoverOpen(false);
      if (event && typeof event.stopPropagation === 'function') {
        event.stopPropagation();
      }
      if (event && typeof event.preventDefault === 'function') {
        event.preventDefault();
      }
    };
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('click', this.handleOutsideClick, true);
    }
  }

  public updateGame(snapshot: GameSnapshot, bestRecord: BestRecord | null): void {
    const pairsText = `${String(snapshot.foundPairs)} / ${String(snapshot.totalPairs)}`;
    if (pairsText !== this.lastPairsText) {
      this.lastPairsText = pairsText;
      this.pairsValEl.textContent = pairsText;
    }
    if (snapshot.foundPairs > this.lastFoundPairs) {
      this.pairsValEl.classList.remove('is-bumped');
      void this.pairsValEl.offsetWidth;
      this.pairsValEl.classList.add('is-bumped');
    }
    this.lastFoundPairs = snapshot.foundPairs;

    const movesText = String(snapshot.moves);
    if (movesText !== this.lastMovesText) {
      this.lastMovesText = movesText;
      this.movesValEl.textContent = movesText;
    }

    this.updateTimer(snapshot.elapsedMs);

    const diffLabel = getDifficultyPreset(snapshot.difficulty).label;
    if (diffLabel !== this.lastDiffLabel) {
      this.lastDiffLabel = diffLabel;
      this.diffBadgeEl.textContent = diffLabel;
    }

    if (bestRecord) {
      if (this.lastBestVisible !== true) {
        this.lastBestVisible = true;
        this.bestWrapEl.style.display = '';
      }
      const bestText = formatElapsedTime(bestRecord.bestTimeMs);
      if (bestText !== this.lastBestText) {
        this.lastBestText = bestText;
        this.bestValEl.textContent = bestText;
      }
    } else if (this.lastBestVisible !== false) {
      this.lastBestVisible = false;
      this.bestWrapEl.style.display = 'none';
    }
  }

  public updateTimer(elapsedMs: number): void {
    const nextText = formatElapsedTime(elapsedMs);
    if (nextText !== this.lastTimerText) {
      this.lastTimerText = nextText;
      this.timerValEl.textContent = nextText;
    }
  }

  public updateUi(ui: UiStateSnapshot): void {
    if (this.lastSoundEnabled !== ui.soundEnabled) {
      this.lastSoundEnabled = ui.soundEnabled;
      this.soundBadgeEl.textContent = ui.soundEnabled ? 'SFX: On' : 'SFX: Off';
      this.soundBadgeEl.classList.toggle('is-muted', !ui.soundEnabled);
      this.soundBadgeEl.setAttribute('aria-pressed', ui.soundEnabled ? 'true' : 'false');
    }

    this.isPlayingMode = ui.mode === 'playing';
    this.menuBtnEl.classList.toggle('is-visible', this.isPlayingMode);
    if (!this.isPlayingMode) {
      this.setSupportPopoverOpen(false);
    }
    this.syncSupportPresentation();

    if (this.lastLegendMode !== ui.mode) {
      this.lastLegendMode = ui.mode;
      this.renderLegend(ui.mode);
    }
  }

  public setSupportLayout(layout: SupportLayout): void {
    this.supportLayout = layout;
    if (layout.placement === 'side') {
      this.setSupportPopoverOpen(false);
      this.supportEl.style.width = `${String(layout.cardWidthPx)}px`;
    } else {
      this.supportEl.style.width = '';
    }
    this.syncSupportPresentation();
  }

  public destroy(): void {
    if (
      typeof document !== 'undefined' &&
      typeof document.removeEventListener === 'function'
    ) {
      document.removeEventListener('click', this.handleOutsideClick, true);
    }
    this.headerEl.innerHTML = '';
    this.legendEl.innerHTML = '';
    this.supportEl.innerHTML = '';
  }

  private setSupportPopoverOpen(open: boolean): void {
    this.supportPopoverOpen = open;
    this.hudSupportPopoverEl.classList.toggle('is-open', open);
    this.hudSupportBtnEl.setAttribute('aria-expanded', open ? 'true' : 'false');
    this.hudSupportChevronEl.textContent = open ? '▴' : '▾';
  }

  private syncSupportPresentation(): void {
    const showSide = this.isPlayingMode && this.supportLayout.placement === 'side';
    const showHudToggle = this.isPlayingMode && this.supportLayout.placement === 'hud';
    this.supportEl.classList.toggle('is-visible', showSide);
    this.hudSupportBtnEl.classList.toggle('is-visible', showHudToggle);
    this.brandEl.classList.toggle('is-replaced', showHudToggle);
  }

  private createStat(label: string): {
    readonly wrap: HTMLDivElement;
    readonly value: HTMLElement;
  } {
    const wrap = document.createElement('div');
    wrap.className = 'hud-stat';

    const labelSpan = document.createElement('span');
    labelSpan.className = 'hud-stat-label';
    labelSpan.textContent = `${label}:`;

    const value = document.createElement('strong');
    value.className = 'hud-stat-value';
    value.textContent = '0';

    wrap.appendChild(labelSpan);
    wrap.appendChild(value);
    return { wrap, value };
  }

  private renderLegend(mode: UiMode): void {
    const entries = LEGEND_BY_MODE[mode];
    this.legendEl.innerHTML = '';

    for (const entry of entries) {
      const item = document.createElement('div');
      item.className = 'legend-item';

      const keyEl = document.createElement('span');
      keyEl.className = 'legend-key';
      keyEl.textContent = entry.keyLabel;

      const textEl = document.createElement('span');
      textEl.className = 'legend-text';
      textEl.textContent = entry.actionLabel;

      item.appendChild(keyEl);
      item.appendChild(textEl);
      this.legendEl.appendChild(item);
    }
  }
}
