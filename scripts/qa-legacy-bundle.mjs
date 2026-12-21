import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import * as acorn from 'acorn';

/**
 * Automated Smart TV & Legacy Chromium (53+) production bundle QA check.
 * Verifies offline-first HTML, relative paths, legacy ES2015 syntax (via Acorn),
 * Chromium 53-safe CSS, unapproved external bundle URLs, and full cold-start
 * gzipped transfer budget (including public/ static media).
 */

const MAX_TOTAL_GZIP_BYTES = 500 * 1024; // 500 kB cold-start TV budget

const FORBIDDEN_CSS_RULES = [
  { name: 'backdrop-filter', regex: /\bbackdrop-filter\s*:/i },
  { name: 'aspect-ratio', regex: /\baspect-ratio\s*:/i },
  { name: 'display: grid / inline-grid', regex: /display\s*:\s*(?:inline-)?grid\b/i },
  { name: 'inset shorthand', regex: /(?:^|[{;\s])inset\s*:/i },
  { name: 'flexbox gap', regex: /(?:^|[{;\s])(?:row-|column-)?gap\s*:/i },
  { name: 'dynamic viewport units (dvh/svh/lvh)', regex: /\d(?:dvh|svh|lvh)\b/i },
  { name: 'CSS math clamp()/min()/max()', regex: /:\s*[^;{}]*\b(?:clamp|min|max)\s*\(/i },
  { name: ':focus-visible selector', regex: /:focus-visible\b/i },
  { name: ':is() / :where() selector', regex: /:(?:is|where)\s*\(/i },
  { name: 'position: sticky', regex: /position\s*:\s*sticky\b/i },
  { name: 'env() CSS function', regex: /\benv\s*\(/i },
  {
    name: 'modern space-separated rgb()/hsl() alpha syntax',
    regex: /\b(?:rgba?|hsla?)\s*\([^(),;{}]*\/\s*[^(),;{}]+\)/i,
  },
];

// Explicit allowlist of known non-fetch namespaces / pending-review endpoints in built JS/CSS
const ALLOWED_BUNDLE_URL_PREFIXES = [
  'http://www.w3.org/2000/svg',
  'https://www.w3.org/2000/svg',
  // Retained temporarily pending explicit Google Analytics policy decision
  'https://www.googletagmanager.com/gtag/js',
  // Standard SystemJS/core-js spec/license references in polyfills
  'https://github.com/zloirock/core-js',
  'https://github.com/systemjs/systemjs',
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

function gzipSize(buffer) {
  return zlib.gzipSync(buffer).length;
}

export function validateHtmlOfflineAndPaths(html) {
  // 1. Offline-first check: zero external http(s) script/link/img URLs
  const externalRefMatch = html.match(
    /<(?:script|link|img)[^>]+\b(?:src|href)\s*=\s*["']https?:\/\//i,
  );
  if (externalRefMatch) {
    throw new Error(`External network URL found in dist/index.html: ${externalRefMatch[0]}`);
  }

  // 2. Relative path check: forbid any root-relative /path URL (not just /assets/)
  const rootRelativeMatch = html.match(
    /<(?:script|link|img)[^>]+\b(?:src|href)\s*=\s*["']\/(?!\/)/i,
  );
  if (rootRelativeMatch) {
    throw new Error(`Root-relative URL found in dist/index.html: ${rootRelativeMatch[0]}`);
  }
}

export function validateCssForChrome53(css, fileName) {
  for (const rule of FORBIDDEN_CSS_RULES) {
    if (rule.regex.test(css)) {
      throw new Error(`Disallowed Chromium 53 CSS feature "${rule.name}" found in ${fileName}`);
    }
  }
}

export function validateEs2015Syntax(js, fileName) {
  try {
    acorn.parse(js, {
      ecmaVersion: 2015,
      sourceType: 'script',
      allowHashBang: false,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    throw new Error(`Legacy chunk ${fileName} failed Chrome 53 (ES2015) AST parse: ${msg}`);
  }
}

export function validateBundleExternalUrls(content, fileName) {
  const matches = content.match(/https?:\/\/[^\s"'`)\\<>]+/gi) ?? [];
  for (const url of matches) {
    if (!isAllowlistedUrl(url)) {
      throw new Error(`Unallowlisted external URL "${url}" found in ${fileName}`);
    }
  }
}

function collectStaticPublicFiles(distDir, currentDir = distDir) {
  const results = [];
  const items = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const item of items) {
    if (currentDir === distDir && (item.name === 'index.html' || item.name === 'assets')) {
      continue;
    }
    const absPath = path.join(currentDir, item.name);
    if (item.isFile()) {
      const rel = path.relative(distDir, absPath).split(path.sep).join('/');
      results.push({ name: rel, absPath });
    } else if (item.isDirectory()) {
      results.push(...collectStaticPublicFiles(distDir, absPath));
    }
  }
  return results;
}

export function runLegacyBundleQa(distDir = path.join(process.cwd(), 'dist')) {
  const indexHtmlPath = path.join(distDir, 'index.html');
  const assetsDir = path.join(distDir, 'assets');

  if (!fs.existsSync(indexHtmlPath) || !fs.existsSync(assetsDir)) {
    throw new Error('dist/ build output missing. Run `npm run build` first.');
  }

  const html = fs.readFileSync(indexHtmlPath, 'utf8');
  validateHtmlOfflineAndPaths(html);

  const assetFiles = fs.readdirSync(assetsDir);
  const legacyAppFiles = assetFiles.filter(
    (f) => f.startsWith('index-legacy-') && f.endsWith('.js'),
  );
  const legacyPolyfillFiles = assetFiles.filter(
    (f) => f.startsWith('polyfills-legacy-') && f.endsWith('.js'),
  );
  const modernAppFiles = assetFiles.filter(
    (f) => f.startsWith('index-') && !f.startsWith('index-legacy-') && f.endsWith('.js'),
  );
  const cssFiles = assetFiles.filter((f) => f.endsWith('.css'));

  if (legacyAppFiles.length === 0 || legacyPolyfillFiles.length === 0) {
    throw new Error(
      'Missing Chromium 53+ legacy ES2015 chunks (index-legacy-*.js / polyfills-legacy-*.js).',
    );
  }
  if (modernAppFiles.length === 0 || cssFiles.length === 0) {
    throw new Error('Missing modern JS or CSS production assets.');
  }

  // 3. CSS Chromium 53+ compatibility & URL check
  for (const cssFile of cssFiles) {
    const css = fs.readFileSync(path.join(assetsDir, cssFile), 'utf8');
    validateCssForChrome53(css, cssFile);
    validateBundleExternalUrls(css, cssFile);
  }

  // 4. Real Acorn AST parse of legacy chunks at ES2015 (Chrome 53 grammar ceiling)
  for (const legacyFile of [...legacyAppFiles, ...legacyPolyfillFiles]) {
    const js = fs.readFileSync(path.join(assetsDir, legacyFile), 'utf8');
    validateEs2015Syntax(js, legacyFile);
  }

  // 5. External URL scan across app bundles (modern + legacy)
  for (const appFile of [...modernAppFiles, ...legacyAppFiles]) {
    const js = fs.readFileSync(path.join(assetsDir, appFile), 'utf8');
    validateBundleExternalUrls(js, appFile);
  }

  // 6. Cold-start gzipped budget check (HTML + CSS + JS + eagerly copied public/ static files)
  const htmlGzip = gzipSize(fs.readFileSync(indexHtmlPath));
  const cssGzip = cssFiles.reduce(
    (sum, f) => sum + gzipSize(fs.readFileSync(path.join(assetsDir, f))),
    0,
  );
  const legacyJsGzip = [...legacyAppFiles, ...legacyPolyfillFiles].reduce(
    (sum, f) => sum + gzipSize(fs.readFileSync(path.join(assetsDir, f))),
    0,
  );
  const modernJsGzip = assetFiles
    .filter((f) => f.endsWith('.js') && !f.includes('-legacy-'))
    .reduce((sum, f) => sum + gzipSize(fs.readFileSync(path.join(assetsDir, f))), 0);

  const staticFiles = collectStaticPublicFiles(distDir);
  const staticMediaGzip = staticFiles.reduce(
    (sum, file) => sum + gzipSize(fs.readFileSync(file.absPath)),
    0,
  );

  const modernCodeTotal = htmlGzip + cssGzip + modernJsGzip;
  const legacyCodeTotal = htmlGzip + cssGzip + legacyJsGzip;
  const modernTotal = modernCodeTotal + staticMediaGzip;
  const legacyTotal = legacyCodeTotal + staticMediaGzip;

  if (legacyTotal > MAX_TOTAL_GZIP_BYTES || modernTotal > MAX_TOTAL_GZIP_BYTES) {
    throw new Error(
      `Bundle exceeds 500 kB TV gzipped budget (legacy=${legacyTotal}B, modern=${modernTotal}B, staticMedia=${staticMediaGzip}B).`,
    );
  }

  return {
    cssCount: cssFiles.length,
    legacyAppFiles,
    staticFileCount: staticFiles.length,
    modernCodeTotal,
    legacyCodeTotal,
    staticMediaGzip,
    modernTotal,
    legacyTotal,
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
    const summary = runLegacyBundleQa();
    const kb = (bytes) => `${(bytes / 1024).toFixed(2)} kB`;
    console.log('Legacy Smart TV Bundle QA passed:');
    console.log('  - Offline HTML & relative paths: OK');
    console.log(`  - Chromium 53+ CSS rules (${summary.cssCount} file): OK`);
    console.log(`  - Chrome 53 (ES2015) Acorn AST parse (${summary.legacyAppFiles.join(', ')}): OK`);
    console.log(
      `  - Modern code transfer (gzip): ${kb(summary.modernCodeTotal)} (+ ${kb(summary.staticMediaGzip)} static media = ${kb(summary.modernTotal)})`,
    );
    console.log(
      `  - Legacy Chromium 53+ transfer (gzip): ${kb(summary.legacyCodeTotal)} (+ ${kb(summary.staticMediaGzip)} static media = ${kb(summary.legacyTotal)})`,
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error(`QA FAILED: ${msg}`);
    process.exit(1);
  }
}
