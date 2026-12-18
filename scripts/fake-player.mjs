// Node cannot load the game's TypeScript files by itself, so Vite does it.
import { runnerImport } from 'vite';

const { module } = await runnerImport('./scripts/fake-player.ts', { logLevel: 'error' });
try {
  module.fakePlayer(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
