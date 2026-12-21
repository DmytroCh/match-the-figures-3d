import { describe, expect, it } from 'vitest';
import {
  detectTvPlatform,
  isSmartTvPlatform,
  isTouchMobilePlatform,
} from './device';

describe('device platform detection', () => {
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

  it('distinguishes Smart TV platforms from desktop and mobile', () => {
    expect(isSmartTvPlatform('tizen')).toBe(true);
    expect(isSmartTvPlatform('webos')).toBe(true);
    expect(isSmartTvPlatform('vewd')).toBe(true);
    expect(isSmartTvPlatform('android_tv')).toBe(true);
    expect(isSmartTvPlatform('smart_tv')).toBe(true);
    expect(isSmartTvPlatform('desktop')).toBe(false);
    expect(isSmartTvPlatform('mobile')).toBe(false);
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
