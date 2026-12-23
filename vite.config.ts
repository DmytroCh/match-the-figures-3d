import { defineConfig, type Plugin } from 'vite';
import legacy from '@vitejs/plugin-legacy';

const CRAZYGAMES_SDK_SCRIPT_TAG =
  '    <script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>';

/**
 * Ensures offline `file://` Smart TV / WebView packages are not blocked by
 * opaque-origin CORS:
 * 1. Strips `crossorigin` from local `./` `<link>`/`<script>` tags in any attribute order.
 * 2. Guards SystemJS's dynamic `t.crossOrigin="anonymous"` assignment in `polyfills-legacy-*.js`
 *    when `location.protocol === "file:"` (`location.origin === "null"`).
 */
function stripLocalCrossorigin(): Plugin {
  return {
    name: 'strip-local-crossorigin',
    enforce: 'post',
    transformIndexHtml(html: string): string {
      return html.replace(/<(?:link|script)\b[^>]*>/gi, (tag) => {
        if (!/\b(?:href|src|data-src)\s*=\s*["']\.\//i.test(tag)) {
          return tag;
        }
        return tag.replace(/\s+crossorigin(?:="[^"]*")?/gi, '');
      });
    },
    generateBundle(_options, bundle): void {
      for (const item of Object.values(bundle)) {
        if (item.type === 'chunk' && item.fileName.includes('polyfills-legacy-')) {
          item.code = item.code.replace(
            /([a-zA-Z_$][\w$]*)\.indexOf\(([a-zA-Z_$][\w$]*)\+"\/"\)&&\(([a-zA-Z_$][\w$]*)\.crossOrigin="anonymous"\)/g,
            'location.protocol!=="file:"&&$1.indexOf($2+"/")&&($3.crossOrigin="anonymous")',
          );
        }
      }
    },
  };
}

/**
 * CrazyGames Basic Launch build plugin (`vite build --mode crazygames`):
 * Injects the official CrazyGames HTML5 SDK v3 script into `dist-crazygames/index.html`.
 */
function crazyGamesBuildPlugin(): Plugin {
  return {
    name: 'crazygames-build-target',
    enforce: 'post',
    transformIndexHtml(html: string): string {
      if (html.includes('crazygames-sdk-v3.js')) {
        return html;
      }
      if (html.includes('</title>')) {
        return html.replace('</title>', `</title>\n${CRAZYGAMES_SDK_SCRIPT_TAG}`);
      }
      return html.replace('</head>', `${CRAZYGAMES_SDK_SCRIPT_TAG}\n  </head>`);
    },
  };
}

export default defineConfig(({ mode }) => {
  const isCrazyGames = mode === 'crazygames';
  const outDir = isCrazyGames ? 'dist-crazygames' : 'dist';

  return {
    // Relative base ensures builds work offline, inside TV store packages (Tizen/webOS/Vewd),
    // under GitHub Pages subpaths, and inside CrazyGames CDN iframes without broken asset URLs.
    base: './',
    define: {
      __MTF3D_BUILD_TARGET__: JSON.stringify(isCrazyGames ? 'crazygames' : 'standard'),
    },
    plugins: [
      legacy({
        // Legacy Chromium floor per docs/TV_COMPATIBILITY.md
        targets: ['chrome >= 53'],
        // Also polyfill modern ES-module TV browsers (e.g., Chromium 61-87)
        modernPolyfills: true,
        renderLegacyChunks: true,
      }),
      stripLocalCrossorigin(),
      ...(isCrazyGames ? [crazyGamesBuildPlugin()] : []),
    ],
    build: {
      outDir,
      emptyOutDir: true,
      cssTarget: 'chrome53',
    },
  };
});
