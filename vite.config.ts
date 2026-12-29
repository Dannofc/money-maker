import { defineConfig } from 'vite';

// The renderer is a static single-page app. Kaggle serves `dist/` with a plain
// HTTP server and drives `window.renderFrame()` through headless Chromium.
export default defineConfig({
  base: '/',
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    chunkSizeWarningLimit: 1500,
  },
});
