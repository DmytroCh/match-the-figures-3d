export interface AudioParamLike {
  setValueAtTime(value: number, startTime: number): void;
  exponentialRampToValueAtTime(value: number, endTime: number): void;
  linearRampToValueAtTime(value: number, endTime: number): void;
}

export interface OscillatorNodeLike {
  type: OscillatorType;
  readonly frequency: AudioParamLike;
  onended?: (() => void) | null;
  connect(destination: unknown): void;
  disconnect?: () => void;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface GainNodeLike {
  readonly gain: AudioParamLike;
  connect(destination: unknown): void;
  disconnect?: () => void;
}

export interface AudioContextLike {
  readonly currentTime: number;
  readonly state: string;
  readonly destination: unknown;
  createOscillator(): OscillatorNodeLike;
  createGain(): GainNodeLike;
  resume?: () => Promise<void> | void;
  close?: () => Promise<void> | void;
}

export type AudioContextFactory = () => AudioContextLike | null;

export interface SoundEngineOptions {
  readonly enabled?: boolean;
  readonly createContext?: AudioContextFactory;
}

interface LegacyWindowWithAudio {
  readonly AudioContext?: new () => AudioContextLike;
  readonly webkitAudioContext?: new () => AudioContextLike;
}

function defaultCreateAudioContext(): AudioContextLike | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as unknown as LegacyWindowWithAudio;
  const Ctor = win.AudioContext ?? win.webkitAudioContext;
  if (!Ctor) {
    return null;
  }
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

function ignoreRejection(result: Promise<void> | void): void {
  if (result && typeof result.catch === 'function') {
    result.catch(() => undefined);
  }
}

function needsResume(state: string): boolean {
  return state === 'suspended' || state === 'interrupted';
}

const MASTER_VOLUME = 0.18;

/**
 * 100% original procedural Web Audio synthesizer for Smart TV feedback.
 * Zero external audio files, ~0 KB asset overhead, safe silent degradation.
 */
export class SoundEngine {
  private readonly createContext: AudioContextFactory;
  private ctx: AudioContextLike | null = null;
  private unavailable = false;
  private enabled: boolean;
  private platformMuted = false;
  private matchStreak = 0;

  public constructor(options: SoundEngineOptions = {}) {
    this.enabled = options.enabled ?? true;
    this.createContext = options.createContext ?? defaultCreateAudioContext;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public setPlatformMuted(muted: boolean): void {
    this.platformMuted = muted;
  }

  public isEffectivelyEnabled(): boolean {
    return this.enabled && !this.platformMuted;
  }

  public resetStreak(): void {
    this.matchStreak = 0;
  }

  /**
   * Unlocks / resumes AudioContext on a genuine user activation gesture
   * (keydown, click, mousedown, touchstart — never passive hover).
   */
  public unlock(): void {
    if (!this.enabled || this.platformMuted) {
      return;
    }
    const ctx = this.ensureContext();
    if (ctx && needsResume(ctx.state) && typeof ctx.resume === 'function') {
      try {
        ignoreRejection(ctx.resume());
      } catch {
        // Ignore browser autoplay unlock rejections
      }
    }
  }

  /** Soft D-pad cursor move tick. */
  public playMove(): void {
    this.playTone({
      type: 'triangle',
      startFreq: 420,
      endFreq: 340,
      durationSec: 0.045,
      volume: MASTER_VOLUME * 0.45,
    });
  }

  /** Subtle low-to-mid whoosh when rotating the 3D cube 90 degrees. */
  public playRotate(): void {
    this.playTone({
      type: 'sine',
      startFreq: 170,
      endFreq: 270,
      durationSec: 0.13,
      volume: MASTER_VOLUME * 0.65,
    });
  }

  /** Crisp light card flip pop. */
  public playFlip(): void {
    this.playTone({
      type: 'triangle',
      startFreq: 320,
      endFreq: 560,
      durationSec: 0.075,
      volume: MASTER_VOLUME * 0.6,
    });
  }

  /** Pleasant two-note harmonic chime that gently rises with consecutive matches. */
  public playMatch(): void {
    const semitoneBoost = Math.min(this.matchStreak, 6);
    this.matchStreak += 1;
    const multiplier = Math.pow(2, semitoneBoost / 12);

    this.playTone({
      type: 'sine',
      startFreq: 523.25 * multiplier, // C5+
      endFreq: 523.25 * multiplier,
      durationSec: 0.13,
      volume: MASTER_VOLUME * 0.85,
      delaySec: 0,
    });
    this.playTone({
      type: 'sine',
      startFreq: 659.25 * multiplier, // E5+
      endFreq: 783.99 * multiplier, // G5+
      durationSec: 0.22,
      volume: MASTER_VOLUME * 0.9,
      delaySec: 0.08,
    });
  }

  /** Soft muted descending tone on mismatch (non-harsh on TV speakers). */
  public playMismatch(): void {
    this.matchStreak = 0;
    this.playTone({
      type: 'triangle',
      startFreq: 260,
      endFreq: 195,
      durationSec: 0.14,
      volume: MASTER_VOLUME * 0.65,
      delaySec: 0,
    });
    this.playTone({
      type: 'triangle',
      startFreq: 195,
      endFreq: 155,
      durationSec: 0.18,
      volume: MASTER_VOLUME * 0.55,
      delaySec: 0.1,
    });
  }

  /** Uplifting 4-note major arpeggio fanfare when clearing all 6 walls. */
  public playWin(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
    for (let i = 0; i < notes.length; i += 1) {
      const freq = notes[i];
      if (freq === undefined) {
        continue;
      }
      this.playTone({
        type: 'sine',
        startFreq: freq,
        endFreq: freq,
        durationSec: i === notes.length - 1 ? 0.42 : 0.15,
        volume: MASTER_VOLUME * 0.95,
        delaySec: i * 0.09,
      });
    }
  }

  /** Crisp UI confirm blip for Start / Menu actions. */
  public playUiConfirm(): void {
    this.playTone({
      type: 'sine',
      startFreq: 520,
      endFreq: 680,
      durationSec: 0.07,
      volume: MASTER_VOLUME * 0.55,
    });
  }

  public destroy(): void {
    if (this.ctx && typeof this.ctx.close === 'function') {
      try {
        ignoreRejection(this.ctx.close());
      } catch {
        // Ignore close errors
      }
    }
    this.ctx = null;
  }

  private ensureContext(): AudioContextLike | null {
    if (this.unavailable) {
      return null;
    }
    if (!this.ctx) {
      const created = this.createContext();
      if (!created) {
        this.unavailable = true;
        return null;
      }
      this.ctx = created;
    }
    return this.ctx;
  }

  private playTone(spec: {
    readonly type: OscillatorType;
    readonly startFreq: number;
    readonly endFreq: number;
    readonly durationSec: number;
    readonly volume: number;
    readonly delaySec?: number;
  }): void {
    if (!this.enabled || this.platformMuted || !this.ctx || this.ctx.state !== 'running') {
      return;
    }

    const ctx = this.ctx;
    try {
      const startTime = ctx.currentTime + (spec.delaySec ?? 0);
      const endTime = startTime + spec.durationSec;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = spec.type;
      osc.frequency.setValueAtTime(Math.max(20, spec.startFreq), startTime);
      if (spec.endFreq !== spec.startFreq) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(20, spec.endFreq),
          endTime,
        );
      }

      // Smooth attack + decay envelope prevents speaker clicks on TVs
      const attackEnd = startTime + Math.min(0.012, spec.durationSec * 0.25);
      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(spec.volume, attackEnd);
      gain.gain.exponentialRampToValueAtTime(0.0001, endTime);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.onended = () => {
        try {
          osc.disconnect?.();
          gain.disconnect?.();
        } catch {
          // Ignore already-disconnected nodes on legacy Blink
        }
      };

      osc.start(startTime);
      osc.stop(endTime + 0.01);
    } catch {
      // Never throw on restricted/legacy audio implementations
    }
  }
}
