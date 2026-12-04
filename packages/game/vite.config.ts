import { defineConfig } from 'vite';

// base './' so the packaged Electron app can load dist/index.html over file:// (Review Focus #4).
export default defineConfig({
  base: './',
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2023' },
  server: { port: 5173 },
});
