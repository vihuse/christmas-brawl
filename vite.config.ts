import { defineConfig } from 'vite';

export default defineConfig({
  // Relative links, so the build works at any address, also in a subfolder.
  base: './',
  // three.js alone is over the default 500 kB warning limit.
  build: { chunkSizeWarningLimit: 900 },
});
