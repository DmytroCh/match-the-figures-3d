import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CRAZYGAMES_EXCLUDED_PUBLIC_FILES,
  stripCrazyGamesExcludedFiles,
} from './prepare-crazygames-dist.mjs';
import {
  CRAZYGAMES_SDK_URL,
  MAX_FILE_COUNT,
  MAX_MOBILE_HOMEPAGE_BYTES,
  validateCrazyGamesBundleUrls,
  validateCrazyGamesFiles,
  validateCrazyGamesHtml,
} from './qa-crazygames-bundle.mjs';

describe('qa-crazygames-bundle validators', () => {
  it('accepts valid CrazyGames HTML with official SDK v3 and relative paths', () => {
    const html = [
      '<!DOCTYPE html><html><head>',
      '<link rel="icon" href="./favicon.svg">',
      `<script src="${CRAZYGAMES_SDK_URL}"></script>`,
      '<script type="module" src="./assets/index-abc.js"></script>',
      '</head><body><div id="app"></div></body></html>',
    ].join('\n');

    expect(() => validateCrazyGamesHtml(html)).not.toThrow();
  });

  it('rejects missing SDK tag, unapproved external URLs, root-relative paths, and donation refs', () => {
    expect(() =>
      validateCrazyGamesHtml('<html><head><script src="./assets/app.js"></script></head></html>'),
    ).toThrow(/Missing official CrazyGames SDK/);

    expect(() =>
      validateCrazyGamesHtml(
        `<head><script src="${CRAZYGAMES_SDK_URL}"></script><script src="https://evil.example/ad.js"></script></head>`,
      ),
    ).toThrow(/Unapproved external URL/);

    expect(() =>
      validateCrazyGamesHtml(
        `<head><script src="${CRAZYGAMES_SDK_URL}"></script><script src="/assets/app.js"></script></head>`,
      ),
    ).toThrow(/Root-relative URL/);

    expect(() =>
      validateCrazyGamesHtml(
        `<head><script src="${CRAZYGAMES_SDK_URL}"></script><img src="./buymeacoffee-badge.png"></head>`,
      ),
    ).toThrow(/Buy Me a Coffee/);
  });

  it('validates bundle URL allowlist and rejects mailto: links', () => {
    expect(() =>
      validateCrazyGamesBundleUrls(
        `const ns = "http://www.w3.org/2000/svg"; const sdk = "${CRAZYGAMES_SDK_URL}";`,
        'index.js',
      ),
    ).not.toThrow();

    expect(() =>
      validateCrazyGamesBundleUrls('fetch("https://analytics.example.com/track")', 'index.js'),
    ).toThrow(/Unallowlisted external URL/);

    expect(() =>
      validateCrazyGamesBundleUrls('const href = "mailto:test@example.com";', 'index.js'),
    ).toThrow(/mailto:/);
  });

  it('rejects missing index.html, Buy Me a Coffee files, nested zips, file count overflow, and oversized builds', () => {
    expect(
      validateCrazyGamesFiles([
        { name: 'index.html', sizeBytes: 1024 },
        { name: 'assets/index.js', sizeBytes: 50_000 },
      ]),
    ).toBe(51_024);

    expect(() =>
      validateCrazyGamesFiles([{ name: 'assets/index.js', sizeBytes: 100 }]),
    ).toThrow(/root must contain index\.html/);

    expect(() =>
      validateCrazyGamesFiles([
        { name: 'index.html', sizeBytes: 100 },
        { name: 'buymeacoffee-qr.jpg', sizeBytes: 1000 },
      ]),
    ).toThrow(/Forbidden donation asset/);

    expect(() =>
      validateCrazyGamesFiles([
        { name: 'index.html', sizeBytes: 100 },
        { name: 'bundle.zip', sizeBytes: 1000 },
      ]),
    ).toThrow(/Nested \.zip/);

    const tooManyFiles = Array.from({ length: MAX_FILE_COUNT + 1 }, (_, i) => ({
      name: i === 0 ? 'index.html' : `assets/f-${i}.js`,
      sizeBytes: 10,
    }));
    expect(() => validateCrazyGamesFiles(tooManyFiles)).toThrow(/exceeding/);

    expect(() =>
      validateCrazyGamesFiles([
        { name: 'index.html', sizeBytes: 100 },
        { name: 'assets/huge.bin', sizeBytes: MAX_MOBILE_HOMEPAGE_BYTES },
      ]),
    ).toThrow(/20 MB/);
  });

  it('strips Buy Me a Coffee static files while keeping index.html and favicon.svg', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mtf3d-cg-test-'));
    try {
      fs.writeFileSync(path.join(tmpDir, 'index.html'), '<html></html>');
      fs.writeFileSync(path.join(tmpDir, 'favicon.svg'), '<svg></svg>');
      for (const fileName of CRAZYGAMES_EXCLUDED_PUBLIC_FILES) {
        fs.writeFileSync(path.join(tmpDir, fileName), 'stub');
      }

      const removed = stripCrazyGamesExcludedFiles(tmpDir);
      expect(removed).toEqual(CRAZYGAMES_EXCLUDED_PUBLIC_FILES);
      expect(fs.existsSync(path.join(tmpDir, 'index.html'))).toBe(true);
      expect(fs.existsSync(path.join(tmpDir, 'favicon.svg'))).toBe(true);
      for (const fileName of CRAZYGAMES_EXCLUDED_PUBLIC_FILES) {
        expect(fs.existsSync(path.join(tmpDir, fileName))).toBe(false);
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
