import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Content scripts cannot be ES modules, so they get their own self-contained IIFE build.
export default defineConfig({
  resolve: { alias: { '@': resolve(__dirname, 'src') } },
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    target: 'chrome114',
    lib: {
      entry: resolve(__dirname, 'src/content/index.ts'),
      name: 'CoSurferContent',
      formats: ['iife'],
      fileName: () => 'content.js',
    },
  },
});
