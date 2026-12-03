// Writes packages/*/src (and each package's LICENSE) from src/: byte-for-byte
// copies of what that package ships (docs/plans/2026-12-03-framework-packages.md).
// Consumers install a package from git with `#<sha>&path:/packages/<name>`, and
// pnpm packs only that folder: a symlink or a `workspace:*` dependency wouldn't
// survive, so the copies are committed. Edit src/, then run this
// (`mise run packages` or `pnpm sync-packages`); tests/unit/packages.test.ts
// fails while the copies differ.
//
//   node scripts/sync-packages.ts

import { cpSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('..', import.meta.url));

/** Each package's folder under packages/, and the src/ entries it ships. */
export const packages = {
  'ilw-ui-svelte': ['core', 'svelte', 'styles', 'styles.css'],
  'ilw-ui-react': ['core', 'react', 'styles', 'styles.css'],
} as const;

export type PackageName = keyof typeof packages;

/** Every file under `dir`, as `/`-separated paths relative to `base`, sorted. */
export function listFiles(dir: string, base: string = dir): string[] {
  if (statSync(dir).isFile()) return [relative(base, dir).split(sep).join('/')];
  return readdirSync(dir)
    .flatMap((name) => listFiles(join(dir, name), base))
    .sort();
}

/**
 * What packages/<name> must hold besides its package.json: a map from a path
 * relative to the package folder to the repo file it copies.
 */
export function expected(name: PackageName): Map<string, string> {
  const files = new Map([['LICENSE', 'LICENSE']]);
  for (const entry of packages[name]) {
    for (const file of listFiles(join(root, 'src', entry), join(root, 'src'))) {
      files.set(`src/${file}`, `src/${file}`);
    }
  }
  return files;
}

function sync() {
  for (const name of Object.keys(packages) as PackageName[]) {
    const dir = join(root, 'packages', name);
    rmSync(join(dir, 'src'), { recursive: true, force: true });
    for (const [to, from] of expected(name)) {
      cpSync(join(root, from), join(dir, to));
    }
    console.log(`packages/${name}: ${expected(name).size} files`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) sync();
