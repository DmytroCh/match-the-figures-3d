import type { DifficultyId } from '../core/presets';

export const GA_MEASUREMENT_ID = 'G-8CGWTVL36S';

export type TvPlatform =
  | 'tizen'
  | 'webos'
  | 'vewd'
  | 'android_tv'
  | 'smart_tv'
  | 'mobile'
  | 'desktop';

export interface GameStartPayload {
  readonly difficulty: DifficultyId;
  readonly gridSize: number;
}

export interface GameCompletePayload {
  readonly difficulty: DifficultyId;
  readonly gridSize: number;
  readonly elapsedMs: number;
  readonly moves: number;
  readonly isNewBest: boolean;
}

export interface GameAbandonPayload {
  readonly difficulty: DifficultyId;
  readonly gridSize: number;
  readonly elapsedMs: number;
  readonly foundPairs: number;
  readonly totalPairs: number;
  readonly moves: number;
  readonly useBeacon?: boolean;
}

type GtagFn = (...args: unknown[]) => void;

interface AnalyticsWindow {
  dataLayer?: unknown[];
  gtag?: GtagFn;
  readonly navigator?: { readonly userAgent?: string };
}

interface AnalyticsDocument {
  readonly head?: {
    appendChild(node: HTMLScriptElement): unknown;
  } | null;
  createElement(tagName: 'script'): HTMLScriptElement;
}

export interface GameAnalyticsOptions {
  readonly measurementId?: string;
  readonly win?: AnalyticsWindow | null;
  readonly doc?: AnalyticsDocument | null;
}

const MAX_GA_PARAM_LENGTH = 100;

/**
 * Classifies the runtime environment from navigator.userAgent so Smart TVs
 * (Tizen, webOS, Vewd/Opera TV, Android TV) are easy to segment in GA4.
 */
export function detectTvPlatform(userAgent: string): TvPlatform {
  const ua = userAgent.toLowerCase();
  if (ua.indexOf('tizen') !== -1) {
    return 'tizen';
  }
  if (
    ua.indexOf('web0s') !== -1 ||
    ua.indexOf('webos') !== -1 ||
    ua.indexOf('netcast') !== -1
  ) {
    return 'webos';
  }
  if (
    ua.indexOf('vewd') !== -1 ||
    ua.indexOf('opera tv') !== -1 ||
    ua.indexOf('presto') !== -1
  ) {
    return 'vewd';
  }
  if (
    ua.indexOf('android tv') !== -1 ||
    ua.indexOf('googletv') !== -1 ||
    ua.indexOf('bravia') !== -1 ||
    ua.indexOf('shield') !== -1 ||
    ua.indexOf('aftb') !== -1 ||
    ua.indexOf('aftm') !== -1 ||
    ua.indexOf('afts') !== -1 ||
    ua.indexOf('aftt') !== -1 ||
    (ua.indexOf('android') !== -1 && ua.indexOf('tv') !== -1)
  ) {
    return 'android_tv';
  }
  if (
    ua.indexOf('smart-tv') !== -1 ||
    ua.indexOf('smarttv') !== -1 ||
    ua.indexOf('hbbtv') !== -1 ||
    ua.indexOf('vidaa') !== -1 ||
    ua.indexOf('hisense') !== -1 ||
    ua.indexOf('viera') !== -1 ||
    ua.indexOf('titanos') !== -1 ||
    ua.indexOf('roku') !== -1 ||
    ua.indexOf('xbox') !== -1 ||
    ua.indexOf('playstation') !== -1
  ) {
    return 'smart_tv';
  }
  if (
    ua.indexOf('iphone') !== -1 ||
    ua.indexOf('ipad') !== -1 ||
    ua.indexOf('ipod') !== -1 ||
    (ua.indexOf('android') !== -1 && ua.indexOf('mobile') !== -1) ||
    ua.indexOf('mobile') !== -1
  ) {
    return 'mobile';
  }
  return 'desktop';
}

/**
 * Returns true for smartphones and tablets (including iPadOS 13+ desktop-spoofed
 * Safari and Android tablets) while strictly excluding all Smart TVs and PC desktops.
 */
export function isTouchMobilePlatform(userAgent: string, maxTouchPoints = 0): boolean {
  const platform = detectTvPlatform(userAgent);
  if (platform === 'mobile') {
    return true;
  }
  if (platform !== 'desktop' || maxTouchPoints <= 1) {
    return false;
  }
  const ua = userAgent.toLowerCase();
  return ua.indexOf('macintosh') !== -1 || ua.indexOf('android') !== -1;
}

/**
 * Trims User-Agent to GA4's 100-character custom string parameter limit.
 */
export function trimUserAgent(userAgent: string): string {
  const cleaned = userAgent.trim();
  if (cleaned.length <= MAX_GA_PARAM_LENGTH) {
    return cleaned;
  }
  return cleaned.slice(0, MAX_GA_PARAM_LENGTH);
}

/**
 * Offline-safe, Chromium 53+ compatible Google Analytics 4 wrapper.
 * Loads gtag.js asynchronously and degrades silently when offline or blocked.
 */
export class GameAnalytics {
  private readonly measurementId: string;
  private readonly win: AnalyticsWindow | null;
  private readonly doc: AnalyticsDocument | null;
  private readonly tvPlatform: TvPlatform;
  private readonly userAgentShort: string;
  private gtagFn: GtagFn | null = null;
  private initialized = false;

  public constructor(options: GameAnalyticsOptions = {}) {
    this.measurementId = options.measurementId ?? GA_MEASUREMENT_ID;
    this.win =
      options.win !== undefined
        ? options.win
        : typeof window !== 'undefined'
          ? window
          : null;
    this.doc =
      options.doc !== undefined
        ? options.doc
        : typeof document !== 'undefined'
          ? document
          : null;

    const rawUa = this.win?.navigator?.userAgent ?? '';
    this.tvPlatform = detectTvPlatform(rawUa);
    this.userAgentShort = trimUserAgent(rawUa);
  }

  public init(): void {
    if (this.initialized || !this.measurementId || !this.win) {
      return;
    }
    this.initialized = true;

    try {
      const dataLayer = this.win.dataLayer ?? [];
      this.win.dataLayer = dataLayer;

      if (typeof this.win.gtag === 'function') {
        this.gtagFn = this.win.gtag;
      } else {
        // Google's gtag.js requires the real `arguments` object to be pushed to dataLayer
        const queueGtag: GtagFn = function queueGtag() {
          // eslint-disable-next-line prefer-rest-params
          dataLayer.push(arguments);
        };
        this.win.gtag = queueGtag;
        this.gtagFn = queueGtag;
      }

      this.gtagFn('js', new Date());
      this.gtagFn('set', 'user_properties', {
        tv_platform: this.tvPlatform,
        user_agent: this.userAgentShort,
      });
      this.gtagFn('config', this.measurementId, {
        send_page_view: true,
      });

      if (this.doc && this.doc.head) {
        const script = this.doc.createElement('script');
        script.async = true;
        script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(this.measurementId)}`;
        this.doc.head.appendChild(script);
      }
    } catch {
      // Never break gameplay on restricted TV WebViews or ad blockers
      this.gtagFn = null;
    }
  }

  public trackGameStart(payload: GameStartPayload): void {
    this.sendEvent('game_start', {
      difficulty: payload.difficulty,
      grid_size: payload.gridSize,
      tv_platform: this.tvPlatform,
    });
  }

  public trackGameComplete(payload: GameCompletePayload): void {
    this.sendEvent('game_complete', {
      difficulty: payload.difficulty,
      grid_size: payload.gridSize,
      duration_sec: Math.max(0, Math.round(payload.elapsedMs / 1000)),
      duration_ms: Math.max(0, Math.round(payload.elapsedMs)),
      moves: payload.moves,
      is_new_best: payload.isNewBest,
      tv_platform: this.tvPlatform,
    });
  }

  public trackGameAbandon(payload: GameAbandonPayload): void {
    const params: Record<string, string | number | boolean> = {
      difficulty: payload.difficulty,
      grid_size: payload.gridSize,
      duration_sec: Math.max(0, Math.round(payload.elapsedMs / 1000)),
      found_pairs: payload.foundPairs,
      total_pairs: payload.totalPairs,
      moves: payload.moves,
      tv_platform: this.tvPlatform,
    };
    if (payload.useBeacon) {
      params['transport_type'] = 'beacon';
    }
    this.sendEvent('game_abandon', params);
  }

  private sendEvent(
    eventName: string,
    params: Readonly<Record<string, string | number | boolean>>,
  ): void {
    if (!this.gtagFn) {
      return;
    }
    try {
      this.gtagFn('event', eventName, params);
    } catch {
      // Silently ignore blocked analytics
    }
  }
}
