import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { copyFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

// The manifest is copied verbatim; entry paths in it match the fixed output names below.
function copyManifest(): Plugin {
  return {
    name: 'copy-manifest',
    closeBundle() {
      mkdirSync(resolve(__dirname, 'dist'), { recursive: true });
      copyFileSync(resolve(__dirname, 'manifest.json'), resolve(__dirname, 'dist/manifest.json'));
    },
  };
}

export default defineConfig({
  plugins: [preact(), copyManifest()],
  worker: { format: 'es' },
  resolve: { alias: { '@': resolve(__dirname, 'src') } },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'chrome114',
    rollupOptions: {
      input: {
        background: resolve(__dirname, 'src/background/index.ts'),
        sidepanel: resolve(__dirname, 'src/sidepanel/index.html'),
        settings: resolve(__dirname, 'src/sidepanel/settings.html'),
      },
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
});
