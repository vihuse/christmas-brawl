import { defineConfig, type Plugin } from 'vite';
import { assetFolders } from './scripts/assetFolders.ts';

/**
 * Names this build, such as "5d6f585 17 Dec 21:05" (Netlify gives the commit). The page shows it
 * and compares it with version.json on the server to update itself (`src/ui/updater.ts`).
 */
const time = new Date().toISOString();
const BUILD = `${(process.env.COMMIT_REF ?? 'local').slice(0, 7)} ${new Date(time).toUTCString().slice(5, 11)} ${time.slice(11, 16)}`;

const versionFile: Plugin = {
  name: 'version-file',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD }) });
  },
};

export default defineConfig({
  // Relative links, so the build works at any address, also in a subfolder.
  base: './',
  // three.js alone is over the default 500 kB warning limit.
  build: { chunkSizeWarningLimit: 900 },
  define: { __BUILD__: JSON.stringify(BUILD) },
  plugins: [versionFile, assetFolders()],
});
