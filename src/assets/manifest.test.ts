import { describe, expect, it } from 'vitest';
import { CHARACTERS, CLIPS_FILE, ENEMIES, FOREST, HELPERS, usedClips, VFX, WEAPONS, type CharacterAsset } from './manifest';

const clipFiles = import.meta.glob('/public/assets/animations/*', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const files = import.meta.glob('/public/assets/**/*', { query: '?url', import: 'default' });
const sources = import.meta.glob(['/src/**/*.ts', '!/src/**/*.test.ts'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const list = import.meta.glob('/docs/assets.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const assets: CharacterAsset[] = [...Object.values(CHARACTERS), ...Object.values(HELPERS), ...Object.values(ENEMIES)];

/** The names of the clips in our GLB file. Its list of contents is plain text, before the numbers. */
const clipsIn = (glb: string) => [...glb.matchAll(/"name":"([^"]+)","samplers"/g)].map((m) => m[1]);

describe('animation clips', () => {
  const copied = clipsIn(clipFiles[`/public${CLIPS_FILE}`]);

  it('are all copied, and no others. If this fails: npm run copy-clips', () => {
    expect([...copied].sort()).toEqual([...usedClips(assets)].sort());
  });

  it('are copied too when some other file names one', () => {
    // Every clip in the packs, by its real name.
    const lines = [...list['/docs/assets.md'].matchAll(/Animation clips \(\d+\):\*\* (.*)/g)].map((m) => m[1]);
    const clips = [...new Set(lines.flatMap((line) => [...line.matchAll(/`([^`]+)`/g)].map((m) => m[1])))];
    expect(clips.length).toBeGreaterThan(copied.length);
    for (const [file, source] of Object.entries(sources)) {
      const named = clips.filter((name) => new RegExp(`['"\`]${name}['"\`]`).test(source));
      expect(named.filter((name) => !copied.includes(name)), file).toEqual([]);
    }
  });
});

describe('files of the manifest', () => {
  it('are all there', () => {
    const urls = [CLIPS_FILE, ...assets.flatMap((a) => [a.url, ...(a.borrows ? [a.borrows.url] : [])]), ...Object.values(WEAPONS), ...Object.values(FOREST), ...Object.values(VFX)];
    for (const url of urls) expect(files[`/public${url}`], url).toBeDefined();
  });
});
