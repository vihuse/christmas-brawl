// Lets browsers keep the models for a year without ever showing an old one: in a build, each
// folder of public/assets gets a name with a hash of what is in it. A changed file changes the
// name, and the page, which browsers always ask for, only knows the new one. Whole folders,
// because the models name the files beside them. The cache times are in public/_headers.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, renameSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';

/** From the names and the contents of all files in a folder. */
export function hashOf(folder: string): string {
  const hash = createHash('sha256');
  const files = readdirSync(folder, { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
  for (const path of files.map((f) => join(f.parentPath, f.name)).sort()) {
    hash.update(path.slice(folder.length).replaceAll('\\', '/')).update('\0').update(readFileSync(path)).update('\0');
  }
  return hash.digest('hex').slice(0, 10);
}

/** What each folder is called in the build, such as { weapons: 'weapons-1f0c9a77e2' }. */
export function hashedFolders(root: string): Record<string, string> {
  const folders: Record<string, string> = {};
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (entry.isDirectory()) folders[entry.name] = `${entry.name}-${hashOf(join(root, entry.name))}`;
    // It would keep its name, and players an old one of it.
    else if (!entry.name.startsWith('LICENSE')) throw new Error(`${entry.name} has to be in a folder of ${root}`);
  }
  return folders;
}

export function assetFolders(): Plugin {
  let folders: Record<string, string> = {};
  let out = '';
  return {
    name: 'asset-folders',
    apply: 'build',
    config() {
      folders = hashedFolders('public/assets');
      return { define: { __ASSET_FOLDERS__: JSON.stringify(folders) } };
    },
    configResolved(config) {
      out = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      for (const [name, hashed] of Object.entries(folders)) renameSync(join(out, 'assets', name), join(out, 'assets', hashed));
    },
  };
}
