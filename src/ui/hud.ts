import { getDifficultyPreset } from '../core/presets';
import type { BestRecord, GameSnapshot } from '../core/types';
import type { UiMode, UiStateSnapshot } from '../input/focusManager';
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

/**
 * 10-Foot Smart TV Top HUD & Context-Aware Bottom Remote Legend.
 */
export class TvHud {
  public readonly headerEl: HTMLElement;
  public readonly legendEl: HTMLElement;
  public readonly supportEl: HTMLElement;

  private readonly pairsValEl: HTMLElement;
  private readonly movesValEl: HTMLElement;
  private readonly timerValEl: HTMLElement;
  private readonly bestValEl: HTMLElement;
  private readonly bestWrapEl: HTMLElement;
  private readonly diffBadgeEl: HTMLElement;
  private readonly soundBadgeEl: HTMLElement;
  private readonly menuBtnEl: HTMLButtonElement;

  private lastLegendMode: UiMode | null = null;
  private lastFoundPairs = 0;

  public constructor(callbacks: TvHudCallbacks = {}) {
    const header = document.createElement('header');
    header.className = 'hud-bar';

    const brandEl = document.createElement('div');
    brandEl.className = 'hud-brand';
    brandEl.textContent = 'Match the Figures 3D';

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

    const soundBadge = document.createElement('div');
    soundBadge.className = 'hud-badge hud-badge--sound';
    soundBadge.setAttribute('role', 'button');
    soundBadge.setAttribute('tabindex', '-1');
    soundBadge.setAttribute('aria-label', 'Toggle sound effects');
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

    header.appendChild(brandEl);
    header.appendChild(statsEl);
    header.appendChild(badgesEl);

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
    this.pairsValEl = pairsItem.value;
    this.movesValEl = movesItem.value;
    this.timerValEl = timerItem.value;
    this.bestValEl = bestItem.value;
    this.bestWrapEl = bestItem.wrap;
    this.diffBadgeEl = diffBadge;
    this.soundBadgeEl = soundBadge;
    this.menuBtnEl = menuBtn;
  }

  public updateGame(snapshot: GameSnapshot, bestRecord: BestRecord | null): void {
    this.pairsValEl.textContent = `${String(snapshot.foundPairs)} / ${String(snapshot.totalPairs)}`;
    if (snapshot.foundPairs > this.lastFoundPairs) {
      this.pairsValEl.classList.remove('is-bumped');
      void this.pairsValEl.offsetWidth;
      this.pairsValEl.classList.add('is-bumped');
    }
    this.lastFoundPairs = snapshot.foundPairs;
    this.movesValEl.textContent = String(snapshot.moves);
    this.timerValEl.textContent = formatElapsedTime(snapshot.elapsedMs);
    this.diffBadgeEl.textContent = getDifficultyPreset(snapshot.difficulty).label;

    if (bestRecord) {
      this.bestWrapEl.style.display = '';
      this.bestValEl.textContent = formatElapsedTime(bestRecord.bestTimeMs);
    } else {
      this.bestWrapEl.style.display = 'none';
    }
  }

  public updateTimer(elapsedMs: number): void {
    this.timerValEl.textContent = formatElapsedTime(elapsedMs);
  }

  public updateUi(ui: UiStateSnapshot): void {
    this.soundBadgeEl.textContent = ui.soundEnabled ? 'SFX: On' : 'SFX: Off';
    this.soundBadgeEl.classList.toggle('is-muted', !ui.soundEnabled);
    this.menuBtnEl.classList.toggle('is-visible', ui.mode === 'playing');
    this.supportEl.classList.toggle('is-visible', ui.mode === 'playing');

    if (this.lastLegendMode !== ui.mode) {
      this.lastLegendMode = ui.mode;
      this.renderLegend(ui.mode);
    }
  }

  public destroy(): void {
    this.headerEl.innerHTML = '';
    this.legendEl.innerHTML = '';
    this.supportEl.innerHTML = '';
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
