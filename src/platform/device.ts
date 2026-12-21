export type TvPlatform =
  | 'tizen'
  | 'webos'
  | 'vewd'
  | 'android_tv'
  | 'smart_tv'
  | 'mobile'
  | 'desktop';

/**
 * Classifies the runtime environment from navigator.userAgent so Smart TVs
 * (Tizen, webOS, Vewd/Opera TV, Android TV), touch mobile devices, and desktops
 * receive appropriate input/layout behavior.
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

export function isSmartTvPlatform(platform: TvPlatform): boolean {
  return (
    platform === 'tizen' ||
    platform === 'webos' ||
    platform === 'vewd' ||
    platform === 'android_tv' ||
    platform === 'smart_tv'
  );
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
