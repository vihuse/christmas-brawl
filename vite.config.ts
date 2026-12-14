import { defineConfig } from 'vite';

export default defineConfig({
  // three.js alone is over the default 500 kB warning limit.
  build: { chunkSizeWarningLimit: 900 },
});
