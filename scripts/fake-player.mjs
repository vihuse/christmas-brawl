// Node cannot load the game's TypeScript files by itself, so Vite does it.
import { runnerImport } from 'vite';

const { module } = await runnerImport('./scripts/fake-player.ts', { logLevel: 'error' });
try {
  const quit = module.fakePlayer(process.argv.slice(2));
  process.on('SIGINT', () => {
    quit();
    setTimeout(() => process.exit(0), 300);
  });
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
