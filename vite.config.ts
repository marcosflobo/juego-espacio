import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base so the built game works from any folder served locally.
  base: './',
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    // The isolated Three.js chunk is ~646 kB minified (~165 kB gzip) and is needed at startup;
    // the real budget is ≤ 1 MB gzip for all app JS (docs/PERFORMANCE_BUDGET.md, D-005).
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/three/') || id.includes('\\node_modules\\three\\')) {
            return 'three';
          }
          return undefined;
        },
      },
    },
  },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
});
