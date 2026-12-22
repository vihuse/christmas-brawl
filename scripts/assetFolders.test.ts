import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hashedFolders } from './assetFolders';

let root = '';
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'folders-'));
  for (const name of ['weapons', 'forest']) mkdirSync(join(root, name));
  writeFileSync(join(root, 'weapons', 'axe.bin'), 'axe');
  writeFileSync(join(root, 'forest', 'bush.bin'), 'bush');
});
afterEach(() => rmSync(root, { recursive: true }));

describe('names of the asset folders', () => {
  it('change with any file in them, and only then', () => {
    const before = hashedFolders(root);
    expect(before.weapons).toMatch(/^weapons-[0-9a-f]{10}$/);
    expect(hashedFolders(root)).toEqual(before);
    writeFileSync(join(root, 'weapons', 'axe.bin'), 'AXE');
    const changed = hashedFolders(root);
    expect(changed.weapons).not.toBe(before.weapons);
    expect(changed.forest).toBe(before.forest);
    writeFileSync(join(root, 'forest', 'rock.bin'), 'rock');
    expect(hashedFolders(root).forest).not.toBe(before.forest);
  });

  it('are needed: a file beside them would never be updated', () => {
    writeFileSync(join(root, 'sound.mp3'), '');
    expect(() => hashedFolders(root)).toThrow('sound.mp3');
  });

  it('are the only thing that browsers keep', () => {
    const rules = readFileSync('public/_headers', 'utf8').split('\n').filter((line) => line.startsWith('/'));
    expect(rules).toEqual(['/assets/*']);
  });
});
