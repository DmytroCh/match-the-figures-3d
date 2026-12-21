import { describe, expect, it } from 'vitest';
import {
  validateBundleExternalUrls,
  validateCssForChrome53,
  validateEs2015Syntax,
  validateHtmlOfflineAndPaths,
} from './qa-legacy-bundle.mjs';

describe('qa-legacy-bundle validators', () => {
  it('strictly enforces ES2015 syntax (Chrome 53 ceiling) and rejects ES2017-ES2022 syntax', () => {
    // Valid ES2015 passes
    expect(() =>
      validateEs2015Syntax('const x = `ok`; const f = (a) => a + 1;', 'index-legacy.js'),
    ).not.toThrow();

    // ES2017 async/await fails
    expect(() =>
      validateEs2015Syntax('async function f() { return await 1; }', 'index-legacy.js'),
    ).toThrow(/ES2015/);

    // ES2018 object spread fails
    expect(() =>
      validateEs2015Syntax('const o = { ...a };', 'index-legacy.js'),
    ).toThrow(/ES2015/);

    // ES2020 optional chaining and nullish coalescing fail
    expect(() =>
      validateEs2015Syntax('const v = a?.b ?? 1;', 'index-legacy.js'),
    ).toThrow(/ES2015/);

    // ES2022 private class fields fail
    expect(() =>
      validateEs2015Syntax('class X { #y = 2; }', 'index-legacy.js'),
    ).toThrow(/ES2015/);
  });

  it('rejects all unsupported Chromium 53 CSS features while allowing safe CSS', () => {
    expect(() =>
      validateCssForChrome53(
        '.a { width: calc(100% - 16px); min-width: 10px; max-width: 100px; color: rgba(0, 0, 0, 0.5); }',
        'safe.css',
      ),
    ).not.toThrow();

    const forbiddenSamples = [
      '.a { backdrop-filter: blur(4px); }',
      '.a { aspect-ratio: 1 / 1; }',
      '.a { display: grid; }',
      '.a { display: inline-grid; }',
      '.a { inset: 0; }',
      '.a { gap: 8px; }',
      '.a { height: 100dvh; }',
      '.a { font-size: clamp(12px, 2vw, 24px); }',
      '.a { width: min(100%, 500px); }',
      '.a { width: max(200px, 50%); }',
      '.a:focus-visible { outline: 2px solid #fff; }',
      ':is(.a, .b) { color: #fff; }',
      ':where(.a, .b) { color: #fff; }',
      '.a { position: sticky; top: 0; }',
      '.a { padding-top: env(safe-area-inset-top); }',
      '.a { background: rgb(0 0 0 / 50%); }',
      '.a { background: hsl(120 100% 50% / 0.5); }',
    ];

    for (const sample of forbiddenSamples) {
      expect(() => validateCssForChrome53(sample, 'bad.css'), sample).toThrow(/Chromium/);
    }
  });

  it('catches external URLs and any root-relative /path links in dist/index.html', () => {
    expect(() =>
      validateHtmlOfflineAndPaths(
        '<link rel="icon" href="./favicon.svg"><script src="./assets/index.js"></script>',
      ),
    ).not.toThrow();

    expect(() =>
      validateHtmlOfflineAndPaths('<link rel="icon" href="/favicon.svg">'),
    ).toThrow(/Root-relative/);

    expect(() =>
      validateHtmlOfflineAndPaths('<img src="/buymeacoffee-qr.jpg">'),
    ).toThrow(/Root-relative/);

    expect(() =>
      validateHtmlOfflineAndPaths('<script src="https://cdn.example.com/x.js"></script>'),
    ).toThrow(/External network URL/);
  });

  it('flags unexpected external runtime URLs inside JS/CSS bundles while allowing SVG namespace', () => {
    expect(() =>
      validateBundleExternalUrls(
        'const svg = "<svg xmlns=\\"http://www.w3.org/2000/svg\\"></svg>";',
        'app.js',
      ),
    ).not.toThrow();

    expect(() =>
      validateBundleExternalUrls(
        'fetch("https://unapproved.example.com/api");',
        'app.js',
      ),
    ).toThrow(/Unallowlisted external URL/);

    // Third-party telemetry endpoints like Google Tag Manager are strictly blocked in offline builds
    expect(() =>
      validateBundleExternalUrls(
        'const src = "https://www.googletagmanager.com/gtag/js?id=G-TEST";',
        'app.js',
      ),
    ).toThrow(/Unallowlisted external URL/);

    // Prefix boundary check: subdomain/suffix spoof must be rejected
    expect(() =>
      validateBundleExternalUrls(
        'const ns = "http://www.w3.org/2000/svg.evil.com";',
        'app.js',
      ),
    ).toThrow(/Unallowlisted external URL/);
  });
});
