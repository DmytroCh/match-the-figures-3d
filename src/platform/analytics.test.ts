import { describe, expect, it } from 'vitest';
import {
  GA_MEASUREMENT_ID,
  GameAnalytics,
  detectTvPlatform,
  isTouchMobilePlatform,
  trimUserAgent,
} from './analytics';

describe('detectTvPlatform & trimUserAgent', () => {
  it('classifies Smart TV, mobile, and desktop user agents accurately', () => {
    expect(
      detectTvPlatform(
        'Mozilla/5.0 (SMART-TV; LINUX; Tizen 6.0) AppleWebKit/537.36 (KHTML, like Gecko) Version/6.0 TV Safari/537.36',
      ),
    ).toBe('tizen');
    expect(
      detectTvPlatform(
        'Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/79.0.3945.79 Safari/537.36 WebAppManager',
      ),
    ).toBe('webos');
    expect(
      detectTvPlatform(
        'Mozilla/5.0 (Linux armv7l) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/53.0.2785.143 Safari/537.36 OPR/40.0.2207.0 OMI/4.9.0.247.Vewd',
      ),
    ).toBe('vewd');
    expect(
      detectTvPlatform(
        'Mozilla/5.0 (Linux; Android 11; BRAVIA 4K VH2) AppleWebKit/537.36 Chrome/90.0.4430.91 Safari/537.36',
      ),
    ).toBe('android_tv');
    expect(
      detectTvPlatform(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
      ),
    ).toBe('mobile');
    expect(
      detectTvPlatform(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
      ),
    ).toBe('desktop');
  });

  it('caps User-Agent strings at GA4 100-character limit', () => {
    const longUa = 'A'.repeat(160);
    expect(trimUserAgent(longUa)).toHaveLength(100);
    expect(trimUserAgent('  ShortUA  ')).toBe('ShortUA');
  });

  it('identifies mobile/tablet touch platforms without ever misclassifying Smart TVs or desktops', () => {
    // Smart TVs must NEVER be treated as touch mobile even if WebView reports touch points
    expect(
      isTouchMobilePlatform(
        'Mozilla/5.0 (Linux; Android 11; BRAVIA 4K VH2) AppleWebKit/537.36 Chrome/90.0.4430.91 Safari/537.36',
        5,
      ),
    ).toBe(false);
    expect(
      isTouchMobilePlatform(
        'Mozilla/5.0 (SMART-TV; LINUX; Tizen 6.0) AppleWebKit/537.36 Version/6.0 TV Safari/537.36',
        5,
      ),
    ).toBe(false);
    // Desktop / DevTools Responsive 1920x1080
    expect(
      isTouchMobilePlatform(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
        5,
      ),
    ).toBe(false);
    // Phones & iPads (both iPad UA and iPadOS 13+ desktop-spoofed Macintosh UA with touch)
    expect(
      isTouchMobilePlatform(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
        5,
      ),
    ).toBe(true);
    expect(
      isTouchMobilePlatform(
        'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1',
        5,
      ),
    ).toBe(true);
    expect(
      isTouchMobilePlatform(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15',
        5,
      ),
    ).toBe(true);
    expect(
      isTouchMobilePlatform(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15',
        0,
      ),
    ).toBe(false);
  });
});

describe('GameAnalytics', () => {
  it('injects async gtag script, sets Smart TV user properties, and queues game events', () => {
    const appendedScripts: Array<{ async: boolean; src: string }> = [];
    const fakeWin: {
      dataLayer?: unknown[];
      gtag?: (...args: unknown[]) => void;
      navigator: { userAgent: string };
    } = {
      navigator: {
        userAgent:
          'Mozilla/5.0 (SMART-TV; LINUX; Tizen 6.5) AppleWebKit/537.36 Chrome/85.0.4183.93 TV Safari/537.36',
      },
    };
    const fakeDoc = {
      head: {
        appendChild: (node: HTMLScriptElement): unknown => {
          appendedScripts.push({ async: node.async, src: node.src });
          return node;
        },
      },
      createElement: (): HTMLScriptElement =>
        ({ async: false, src: '' }) as unknown as HTMLScriptElement,
    };

    const analytics = new GameAnalytics({
      measurementId: GA_MEASUREMENT_ID,
      win: fakeWin,
      doc: fakeDoc,
    });

    analytics.init();
    analytics.init(); // idempotent

    expect(appendedScripts).toHaveLength(1);
    expect(appendedScripts[0]).toEqual({
      async: true,
      src: `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`,
    });

    analytics.trackGameStart({ difficulty: 'hard', gridSize: 4 });
    analytics.trackGameComplete({
      difficulty: 'hard',
      gridSize: 4,
      elapsedMs: 95_400,
      moves: 62,
      isNewBest: true,
    });
    analytics.trackGameAbandon({
      difficulty: 'medium',
      gridSize: 3,
      elapsedMs: 14_600,
      foundPairs: 5,
      totalPairs: 27,
      moves: 12,
      useBeacon: true,
    });

    const entries = (fakeWin.dataLayer ?? []).map((entry) =>
      Array.from(entry as ArrayLike<unknown>),
    );

    expect(entries[0]?.[0]).toBe('js');
    expect(entries[1]).toEqual([
      'set',
      'user_properties',
      {
        tv_platform: 'tizen',
        user_agent: trimUserAgent(fakeWin.navigator.userAgent),
      },
    ]);
    expect(entries[2]).toEqual([
      'config',
      GA_MEASUREMENT_ID,
      { send_page_view: true },
    ]);
    expect(entries[3]).toEqual([
      'event',
      'game_start',
      { difficulty: 'hard', grid_size: 4, tv_platform: 'tizen' },
    ]);
    expect(entries[4]).toEqual([
      'event',
      'game_complete',
      {
        difficulty: 'hard',
        grid_size: 4,
        duration_sec: 95,
        duration_ms: 95400,
        moves: 62,
        is_new_best: true,
        tv_platform: 'tizen',
      },
    ]);
    expect(entries[5]).toEqual([
      'event',
      'game_abandon',
      {
        difficulty: 'medium',
        grid_size: 3,
        duration_sec: 15,
        found_pairs: 5,
        total_pairs: 27,
        moves: 12,
        tv_platform: 'tizen',
        transport_type: 'beacon',
      },
    ]);
  });

  it('degrades silently when window or document is missing', () => {
    const analytics = new GameAnalytics({ win: null, doc: null });
    expect(() => {
      analytics.init();
      analytics.trackGameStart({ difficulty: 'easy', gridSize: 2 });
      analytics.trackGameComplete({
        difficulty: 'easy',
        gridSize: 2,
        elapsedMs: 1000,
        moves: 12,
        isNewBest: false,
      });
      analytics.trackGameAbandon({
        difficulty: 'easy',
        gridSize: 2,
        elapsedMs: 1000,
        foundPairs: 1,
        totalPairs: 12,
        moves: 2,
      });
    }).not.toThrow();
  });
});
