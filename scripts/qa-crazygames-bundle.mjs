import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

/**
 * Automated CrazyGames Basic Launch bundle QA validator for `dist-crazygames/`.
 * Verifies:
 * 1. Root `index.html` exists and uses strictly relative paths (except official CrazyGames SDK v3).
 * 2. Official CrazyGames SDK v3 script is injected and zero other external URLs or `mailto:` links ship.
 * 3. Zero Buy Me a Coffee donation files or nested `.zip` archives exist in the upload folder.
 * 4. File count <= 1,500 and total uncompressed size <= 20 MB (mobile homepage & Basic Launch cap).
 */

export const CRAZYGAMES_SDK_URL = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';
export const MAX_FILE_COUNT = 1500;
export const MAX_MOBILE_HOMEPAGE_BYTES = 20 * 1024 * 1024; // 20 MB mobile homepage target (<= 50 MB Basic Launch cap)

const ALLOWED_BUNDLE_URL_PREFIXES = [
  'http://www.w3.org/2000/svg',
  'https://www.w3.org/2000/svg',
  'https://github.com/zloirock/core-js',
  'https://github.com/systemjs/systemjs',
  CRAZYGAMES_SDK_URL,
];

function isAllowlistedUrl(url) {
  return ALLOWED_BUNDLE_URL_PREFIXES.some((prefix) => {
    if (!url.startsWith(prefix)) {
      return false;
    }
    if (url.length === prefix.length) {
      return true;
    }
    const nextChar = url[prefix.length];
    return nextChar === '/' || nextChar === '?' || nextChar === '#';
  });
}

function collectAllFiles(rootDir, currentDir = rootDir) {
  const results = [];
  const items = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const item of items) {
    const absPath = path.join(currentDir, item.name);
    if (item.isDirectory()) {
      results.push(...collectAllFiles(rootDir, absPath));
    } else if (item.isFile()) {
      const relPosix = path.relative(rootDir, absPath).split(path.sep).join('/');
      const buf = fs.readFileSync(absPath);
      results.push({
        name: relPosix,
        absPath,
        sizeBytes: buf.length,
        gzipBytes: zlib.gzipSync(buf).length,
      });
    }
  }
  return results;
}

export function validateCrazyGamesHtml(html) {
  if (!html.includes(CRAZYGAMES_SDK_URL)) {
    throw new Error(
      `Missing official CrazyGames SDK v3 script (${CRAZYGAMES_SDK_URL}) in dist-crazygames/index.html.`,
    );
  }

  const externalTags = html.match(/<(?:script|link|img)[^>]+\b(?:src|href)\s*=\s*["']https?:\/\/[^"']+["'][^>]*>/gi) ?? [];
  for (const tag of externalTags) {
    const urlMatch = tag.match(/\b(?:src|href)\s*=\s*["'](https?:\/\/[^"']+)["']/i);
    const url = urlMatch?.[1] ?? '';
    if (url !== CRAZYGAMES_SDK_URL) {
      throw new Error(`Unapproved external URL "${url}" in dist-crazygames/index.html.`);
    }
  }

  const rootRelativeMatch = html.match(
    /<(?:script|link|img)[^>]+\b(?:src|href)\s*=\s*["']\/(?!\/)/i,
  );
  if (rootRelativeMatch) {
    throw new Error(`Root-relative URL found in dist-crazygames/index.html: ${rootRelativeMatch[0]}`);
  }

  if (/buymeacoffee/i.test(html)) {
    throw new Error('Unexpected Buy Me a Coffee reference found in dist-crazygames/index.html.');
  }
}

export function validateCrazyGamesBundleUrls(content, fileName) {
  const matches = content.match(/https?:\/\/[^\s"'`)\\<>]+/gi) ?? [];
  for (const url of matches) {
    if (!isAllowlistedUrl(url)) {
      throw new Error(`Unallowlisted external URL "${url}" found in ${fileName}`);
    }
  }

  if (/mailto:/i.test(content)) {
    throw new Error(`External mailto: link found in ${fileName}`);
  }
}

export function validateCrazyGamesFiles(files) {
  if (!files.some((file) => file.name === 'index.html')) {
    throw new Error('CrazyGames build root must contain index.html.');
  }

  if (files.length > MAX_FILE_COUNT) {
    throw new Error(
      `CrazyGames build has ${files.length} files, exceeding the ${MAX_FILE_COUNT}-file limit.`,
    );
  }

  let uncompressedBytes = 0;
  for (const file of files) {
    const baseName = path.posix.basename(file.name).toLowerCase();
    if (baseName.includes('buymeacoffee')) {
      throw new Error(`Forbidden donation asset found in CrazyGames build: ${file.name}`);
    }
    if (baseName.endsWith('.zip')) {
      throw new Error(`Nested .zip archive is not allowed in CrazyGames upload folder: ${file.name}`);
    }
    uncompressedBytes += file.sizeBytes;
  }

  if (uncompressedBytes > MAX_MOBILE_HOMEPAGE_BYTES) {
    throw new Error(
      `CrazyGames build uncompressed size (${uncompressedBytes} B) exceeds the 20 MB mobile homepage limit.`,
    );
  }

  return uncompressedBytes;
}

export function runCrazyGamesBundleQa(
  distDir = path.join(process.cwd(), 'dist-crazygames'),
) {
  const indexHtmlPath = path.join(distDir, 'index.html');
  const assetsDir = path.join(distDir, 'assets');

  if (!fs.existsSync(indexHtmlPath) || !fs.existsSync(assetsDir)) {
    throw new Error(
      'dist-crazygames/ build output missing. Run `npm run build:crazygames` first.',
    );
  }

  const html = fs.readFileSync(indexHtmlPath, 'utf8');
  validateCrazyGamesHtml(html);

  const files = collectAllFiles(distDir);
  const uncompressedBytes = validateCrazyGamesFiles(files);
  const gzipBytes = files.reduce((sum, file) => sum + file.gzipBytes, 0);

  const assetFiles = fs.readdirSync(assetsDir);
  const codeFiles = assetFiles.filter((f) => f.endsWith('.js') || f.endsWith('.css'));
  if (codeFiles.length === 0) {
    throw new Error('Missing built JS/CSS assets in dist-crazygames/assets/.');
  }

  for (const assetName of codeFiles) {
    const content = fs.readFileSync(path.join(assetsDir, assetName), 'utf8');
    validateCrazyGamesBundleUrls(content, assetName);
  }

  return {
    fileCount: files.length,
    uncompressedBytes,
    gzipBytes,
    sdkPresent: true,
    fileNames: files.map((file) => file.name),
  };
}

function isMainModule() {
  if (!process.argv[1]) {
    return false;
  }
  const argPath = path.resolve(process.argv[1]);
  const modPath = path.resolve(fileURLToPath(import.meta.url));
  return process.platform === 'win32'
    ? argPath.toLowerCase() === modPath.toLowerCase()
    : argPath === modPath;
}

if (isMainModule()) {
  try {
    const summary = runCrazyGamesBundleQa();
    const kb = (bytes) => `${(bytes / 1024).toFixed(2)} kB`;
    console.log('CrazyGames Basic Launch Bundle QA passed:');
    console.log(`  - Official SDK v3 tag (${CRAZYGAMES_SDK_URL}): OK`);
    console.log('  - Relative paths, zero donation assets & zero mailto: links: OK');
    console.log(`  - Files (${summary.fileCount} <= ${MAX_FILE_COUNT}): ${summary.fileNames.join(', ')}`);
    console.log(
      `  - Total size: ${kb(summary.uncompressedBytes)} uncompressed (${kb(summary.gzipBytes)} gzipped; cap 20 MB mobile / 50 MB Basic Launch)`,
    );
    console.log(
      '  - Portal upload: drag & drop the unzipped dist-crazygames/ folder into https://developer.crazygames.com/ (do not upload a .zip)',
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error(`CRAZYGAMES QA FAILED: ${msg}`);
    process.exit(1);
  }
}
