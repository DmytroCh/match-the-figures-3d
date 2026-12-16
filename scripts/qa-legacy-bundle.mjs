import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { minify } from 'terser';

/**
 * Automated Smart TV & Legacy Chromium (53+) production bundle QA check.
 * Verifies offline-first HTML, relative paths, legacy ES5 chunks,
 * Chromium 53-safe CSS, and cold-start gzipped bundle budget.
 */

const MAX_TOTAL_GZIP_BYTES = 500 * 1024; // 500 kB cold-start TV budget

const FORBIDDEN_CSS_RULES = [
  { name: 'backdrop-filter', regex: /\bbackdrop-filter\s*:/i },
  { name: 'aspect-ratio', regex: /\baspect-ratio\s*:/i },
  { name: 'display: grid', regex: /display\s*:\s*grid\b/i },
  { name: 'inset shorthand', regex: /(?:^|[{;\s])inset\s*:/i },
  { name: 'flexbox gap', regex: /(?:^|[{;\s])(?:row-|column-)?gap\s*:/i },
  { name: 'dynamic viewport units (dvh/svh/lvh)', regex: /\d(?:dvh|svh|lvh)\b/i },
];

function fail(message) {
  console.error(`QA FAILED: ${message}`);
  process.exit(1);
}

function gzipSize(buffer) {
  return zlib.gzipSync(buffer).length;
}

async function main() {
  const distDir = path.join(process.cwd(), 'dist');
  const indexHtmlPath = path.join(distDir, 'index.html');
  const assetsDir = path.join(distDir, 'assets');

  if (!fs.existsSync(indexHtmlPath) || !fs.existsSync(assetsDir)) {
    fail('dist/ build output missing. Run `npm run build` first.');
  }

  const html = fs.readFileSync(indexHtmlPath, 'utf8');

  // 1. Offline-first check: zero external http(s) script/link/img URLs
  const externalRefMatch = html.match(
    /<(?:script|link|img)[^>]+\b(?:src|href)\s*=\s*["']https?:\/\//i,
  );
  if (externalRefMatch) {
    fail(`External network URL found in dist/index.html: ${externalRefMatch[0]}`);
  }

  // 2. Relative path check (required for TV packages & subpath hosting)
  const rootRelativeMatch = html.match(
    /<(?:script|link|img)[^>]+\b(?:src|href)\s*=\s*["']\/assets\//i,
  );
  if (rootRelativeMatch) {
    fail(`Absolute /assets/ URL found in dist/index.html: ${rootRelativeMatch[0]}`);
  }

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
    fail('Missing Chromium 53+ legacy ES5 chunks (index-legacy-*.js / polyfills-legacy-*.js).');
  }
  if (modernAppFiles.length === 0 || cssFiles.length === 0) {
    fail('Missing modern JS or CSS production assets.');
  }

  // 3. CSS Chromium 53+ compatibility check
  for (const cssFile of cssFiles) {
    const css = fs.readFileSync(path.join(assetsDir, cssFile), 'utf8');
    for (const rule of FORBIDDEN_CSS_RULES) {
      if (rule.regex.test(css)) {
        fail(`Disallowed Chromium < 88 CSS feature "${rule.name}" found in ${cssFile}`);
      }
    }
  }

  // 4. Real AST parse of legacy chunks at ES2015 (Chrome 53 grammar ceiling)
  for (const legacyFile of [...legacyAppFiles, ...legacyPolyfillFiles]) {
    const js = fs.readFileSync(path.join(assetsDir, legacyFile), 'utf8');
    try {
      await minify(js, {
        ecma: 5,
        parse: { ecma: 2015 },
        compress: false,
        mangle: false,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      fail(`Legacy chunk ${legacyFile} failed Chrome 53 (ES2015) AST parse: ${msg}`);
    }
  }

  // 5. Cold-start gzipped budget check (modern + CSS + HTML, and legacy + CSS + HTML)
  const htmlGzip = gzipSize(fs.readFileSync(indexHtmlPath));
  const cssGzip = cssFiles.reduce(
    (sum, f) => sum + gzipSize(fs.readFileSync(path.join(assetsDir, f))),
    0,
  );
  const legacyGzip = [...legacyAppFiles, ...legacyPolyfillFiles].reduce(
    (sum, f) => sum + gzipSize(fs.readFileSync(path.join(assetsDir, f))),
    0,
  );
  const modernGzip = assetFiles
    .filter((f) => f.endsWith('.js') && !f.includes('-legacy-'))
    .reduce((sum, f) => sum + gzipSize(fs.readFileSync(path.join(assetsDir, f))), 0);

  const legacyTotal = htmlGzip + cssGzip + legacyGzip;
  const modernTotal = htmlGzip + cssGzip + modernGzip;

  if (legacyTotal > MAX_TOTAL_GZIP_BYTES || modernTotal > MAX_TOTAL_GZIP_BYTES) {
    fail(
      `Bundle exceeds 500 kB TV gzipped budget (legacy=${legacyTotal}B, modern=${modernTotal}B).`,
    );
  }

  const kb = (bytes) => `${(bytes / 1024).toFixed(2)} kB`;
  console.log('Legacy Smart TV Bundle QA passed:');
  console.log('  - Offline HTML & relative paths: OK');
  console.log(`  - Chromium 53+ CSS rules (${cssFiles.length} file): OK`);
  console.log(`  - Chrome 53 (ES2015) AST parse (${legacyAppFiles.join(', ')}): OK`);
  console.log(`  - Modern total transfer (gzip): ${kb(modernTotal)}`);
  console.log(`  - Legacy Chromium 53+ transfer (gzip): ${kb(legacyTotal)}`);
}

await main();
