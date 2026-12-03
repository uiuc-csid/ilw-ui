// The installable packages, packages/ilw-ui-svelte and packages/ilw-ui-react
// (docs/plans/2026-12-03-framework-packages.md). A consumer installs one from
// git with `#<sha>&path:/packages/<name>` and lists nothing else from ilw-ui:
// each package owns its framework adapters and the headless engines as exact
// dependencies, and only the framework itself is a peer. Their src/ is a
// committed copy of the repo's src/, written by scripts/sync-packages.ts.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { expected, listFiles, type PackageName, packages, root } from '../../scripts/sync-packages.ts';
import { importRe, packageName } from '../imports.ts';

type Manifest = {
  name: string;
  version: string;
  private?: boolean;
  exports?: Record<string, unknown>;
  files?: string[];
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  peerDependenciesMeta?: Record<string, unknown>;
};

const read = (path: string): Manifest => JSON.parse(readFileSync(join(root, path), 'utf8')) as Manifest;
const rootPkg = read('package.json');
const names = Object.keys(packages) as PackageName[];
const manifests = Object.fromEntries(names.map((name) => [name, read(`packages/${name}/package.json`)])) as Record<
  PackageName,
  Manifest
>;

/** Per package: its framework, its peers, and the names of the other framework's packages it must never list. */
const frameworks: Record<PackageName, { subpath: string; peers: string[]; foreign: RegExp }> = {
  'ilw-ui-svelte': {
    subpath: './svelte',
    peers: ['svelte'],
    foreign: /^(react|react-dom|@zag-js\/react|@tanstack\/react-table|@phosphor-icons\/react)$/,
  },
  'ilw-ui-react': {
    subpath: './react',
    peers: ['react', 'react-dom'],
    foreign: /^(svelte|@zag-js\/svelte|@tanstack\/svelte-table|phosphor-svelte)$/,
  },
};

describe.each(names)('packages/%s', (name) => {
  const pkg = manifests[name];
  const dir = join(root, 'packages', name);
  const deps = pkg.dependencies ?? {};
  const peers = pkg.peerDependencies ?? {};
  const fw = frameworks[name];

  it('holds exactly the copies scripts/sync-packages.ts writes, byte for byte', () => {
    const want = expected(name);
    const have = listFiles(dir).filter((f) => f !== 'package.json');
    expect(have, 'packages/ differs from src/: run `mise run packages`').toEqual([...want.keys()].sort());
    for (const [to, from] of want) {
      expect(readFileSync(join(dir, to)).equals(readFileSync(join(root, from))), `${to}: run \`mise run packages\``).toBe(
        true,
      );
    }
  });

  it('is named, versioned and private like the repo', () => {
    expect(pkg.name).toBe(name);
    expect(pkg.version).toBe(rootPkg.version);
    expect(pkg.private).toBe(true);
    expect(pkg.files).toEqual(['src']);
  });

  it('exports core, its framework and the styles, and every target exists', () => {
    expect(Object.keys(pkg.exports ?? {}).sort()).toEqual(['./core', fw.subpath, './styles.css', './styles/*'].sort());
    const targets = Object.values(pkg.exports ?? {}).flatMap((t) => (typeof t === 'string' ? [t] : Object.values(t as object)));
    for (const target of targets as string[]) {
      const path = target.endsWith('/*') ? target.slice(0, -2) : target;
      expect(existsSync(join(dir, path)), target).toBe(true);
    }
  });

  it('peers only on its framework, a ^major.minor floor the repo develops against', () => {
    expect(Object.keys(peers).sort()).toEqual([...fw.peers].sort());
    expect(pkg.peerDependenciesMeta).toBeUndefined();
    for (const [dep, range] of Object.entries(peers)) {
      const [, major, minor] = /^\^(\d+)\.(\d+)$/.exec(range) ?? [];
      expect(major, `${dep}: ${range}`).toBeDefined();
      const [, devMajor, devMinor] = /^\^?(\d+)\.(\d+)\.\d+$/.exec(rootPkg.devDependencies?.[dep] ?? '') ?? [];
      expect(devMajor, `${dep} devDependency`).toBe(major);
      expect(Number(devMinor), dep).toBeGreaterThanOrEqual(Number(minor));
    }
  });

  it('pins every dependency exactly, at the version the repo develops against', () => {
    expect(Object.keys(deps).length).toBeGreaterThan(0);
    for (const [dep, version] of Object.entries(deps)) {
      expect(version, dep).toMatch(/^\d+\.\d+\.\d+$/);
      expect(rootPkg.devDependencies?.[dep], dep).toBe(version);
      expect(peers[dep], `${dep} is both a dependency and a peer`).toBeUndefined();
    }
  });

  it("lists none of the other framework's packages", () => {
    const listed = [...Object.keys(deps), ...Object.keys(peers)];
    expect(listed.filter((dep) => fw.foreign.test(dep))).toEqual([]);
  });

  it('lists every package its sources import', () => {
    const missing = new Set<string>();
    for (const file of listFiles(join(dir, 'src'))) {
      if (!/\.(ts|js|tsx|jsx|svelte)$/.test(file)) continue;
      const text = readFileSync(join(dir, 'src', file), 'utf8');
      for (const m of text.matchAll(importRe)) {
        const spec = m[2] ?? m[3];
        if (spec.startsWith('.')) continue;
        const dep = packageName(spec);
        if (!(dep in deps) && !(dep in peers)) missing.add(`${dep} (src/${file})`);
      }
    }
    expect([...missing]).toEqual([]);
  });
});

describe('the repo root', () => {
  it('is the development workspace only: no exports, dependencies or peers', () => {
    expect(rootPkg.private).toBe(true);
    expect(rootPkg.exports).toBeUndefined();
    expect(rootPkg.dependencies).toBeUndefined();
    expect(rootPkg.peerDependencies).toBeUndefined();
  });
});

// One @zag-js/core and one @tanstack/table-core in a consumer's tree: each
// adapter must be the same release as the engine it drives, in both packages
// and in the root that the stories and tests run on.
describe('library families move in lockstep', () => {
  const versions = (dep: string) =>
    [rootPkg.devDependencies?.[dep], ...names.map((n) => manifests[n].dependencies?.[dep])].filter(Boolean);

  it.each([
    ['Zag', '@zag-js/combobox', ['@zag-js/svelte', '@zag-js/react']],
    ['TanStack Table', '@tanstack/table-core', ['@tanstack/svelte-table', '@tanstack/react-table']],
  ] as const)('%s', (_family, engine, adapters) => {
    const engineVersion = rootPkg.devDependencies?.[engine];
    expect(engineVersion).toMatch(/^\d+\.\d+\.\d+$/);
    for (const dep of [engine, ...adapters]) {
      expect(versions(dep).length, dep).toBeGreaterThan(0);
      for (const v of versions(dep)) expect(v, dep).toBe(engineVersion);
    }
  });
});

it('the sync script lists exactly the packages under packages/', () => {
  expect(readdirSync(join(root, 'packages')).sort()).toEqual([...names].sort());
});
