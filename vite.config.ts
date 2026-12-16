import { defineConfig } from 'vite';
import legacy from '@vitejs/plugin-legacy';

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
  ],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    cssTarget: 'chrome53',
  },
});
