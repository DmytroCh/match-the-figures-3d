import { defineConfig, type Plugin } from 'vite';
import legacy from '@vitejs/plugin-legacy';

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

export default defineConfig({
  // Relative base ensures dist/ works offline, inside TV store packages (Tizen/webOS/Vewd),
  // and under GitHub Pages subpaths without broken asset URLs.
  base: './',
  plugins: [
    legacy({
      // Legacy Chromium floor per docs/TV_COMPATIBILITY.md
      targets: ['chrome >= 53'],
      // Also polyfill modern ES-module TV browsers (e.g., Chromium 61-87)
      modernPolyfills: true,
      renderLegacyChunks: true,
    }),
    stripLocalCrossorigin(),
  ],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    cssTarget: 'chrome53',
  },
});
