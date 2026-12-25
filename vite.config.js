import { defineConfig } from 'vite';

// Relative base so the build works under any path. Output matches the URL: ralbasini.ch/coach-beard/.
export default defineConfig({ base: './', build: { outDir: 'dist/coach-beard' } });
