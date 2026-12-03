// A consumer's install, end to end (docs/plans/2026-12-03-framework-packages.md).
// For each package under packages/: make a throwaway Vite app outside the repo,
// install the package into it as `ilw-ui`, the way a consumer does, build an
// app that imports `ilw-ui/<framework>` (its whole index, so every dependency
// must resolve), `ilw-ui/core` and `ilw-ui/styles.css`, and fail if any of the
// other framework's packages got installed.
//
//   node scripts/consumer-smoke.mjs                    # `pnpm pack` each package: the pack step a git install runs
//   node scripts/consumer-smoke.mjs --from <git spec>  # install from git, e.g. github:uiuc-csid/ilw-ui#<sha>
//   … --keep                                            # leave the apps in place and print where
//
// Needs the network for the packages' dependencies.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const from = args.includes('--from') ? args[args.indexOf('--from') + 1] : undefined;
const keep = args.includes('--keep');

const rootPkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const dev = rootPkg.devDependencies;

/** `pnpm` in `cwd`, with its output shown unless `quiet`. */
function pnpm(cwd, argv, { quiet = false } = {}) {
  execFileSync('pnpm', argv, { cwd, stdio: ['ignore', quiet ? 'pipe' : 'inherit', 'inherit'] });
}

const apps = {
  'ilw-ui-svelte': {
    // Any of these installed means the other framework came along.
    foreign: ['react', 'react-dom', '@zag-js/react', '@tanstack/react-table', '@phosphor-icons/react'],
    devDependencies: { svelte: dev.svelte, vite: dev.vite, '@sveltejs/vite-plugin-svelte': dev['@sveltejs/vite-plugin-svelte'] },
    files: {
      'vite.config.js': `import { svelte } from '@sveltejs/vite-plugin-svelte';
export default { plugins: [svelte()] };
`,
      'src/main.js': `import { mount } from 'svelte';
import * as ilw from 'ilw-ui/svelte';
import { nextSort } from 'ilw-ui/core';
import 'ilw-ui/styles.css';
import App from './App.svelte';

// The whole index, so nothing is tree-shaken before it resolves.
console.log(Object.keys(ilw), nextSort);
mount(App, { target: document.getElementById('app') });
`,
      'src/App.svelte': `<script>
  import { Page } from 'ilw-ui/svelte';
</script>

<Page format><p>Hello from ilw-ui/svelte.</p></Page>
`,
    },
  },
  'ilw-ui-react': {
    foreign: ['svelte', '@zag-js/svelte', '@tanstack/svelte-table', 'phosphor-svelte'],
    dependencies: { react: dev.react, 'react-dom': dev['react-dom'] },
    devDependencies: { vite: dev.vite, '@vitejs/plugin-react': dev['@vitejs/plugin-react'] },
    files: {
      'vite.config.js': `import react from '@vitejs/plugin-react';
export default { plugins: [react()] };
`,
      'src/main.jsx': `import * as ilw from 'ilw-ui/react';
import { nextSort } from 'ilw-ui/core';
import 'ilw-ui/styles.css';
import { createRoot } from 'react-dom/client';

// The whole index, so nothing is tree-shaken before it resolves.
console.log(Object.keys(ilw), nextSort);
createRoot(document.getElementById('app')).render(
  <ilw.Page format>
    <p>Hello from ilw-ui/react.</p>
  </ilw.Page>,
);
`,
    },
  },
};

/** Every package installed in the app, one name per version (pnpm's virtual store, so transitive ones too). */
function installed(app) {
  const store = join(app, 'node_modules', '.pnpm');
  return (
    readdirSync(store)
      .filter((entry) => entry !== 'node_modules' && entry !== 'lock.yaml')
      .map((entry) => {
        // name@version(_peers) with `/` written as `+`: `@zag-js+react@1.46.0_react@19.3.1`.
        const at = entry.indexOf('@', 1);
        return { name: entry.slice(0, at).replace('+', '/'), version: entry.slice(at + 1).split('_')[0] };
      })
  );
}

// The adapters and the components share these: two versions of one would split
// Zag's machine state or TanStack's table types.
const single = ['@zag-js/core', '@tanstack/table-core'];

const work = mkdtempSync(join(tmpdir(), 'ilw-ui-consumer-'));
const failures = [];
try {
  for (const [name, app] of Object.entries(apps)) {
    const dir = join(work, name.replace('ilw-ui-', ''));
    mkdirSync(join(dir, 'src'), { recursive: true });

    let spec;
    if (from) {
      spec = `${from}&path:/packages/${name}`;
    } else {
      pnpm(join(root, 'packages', name), ['pack', '--pack-destination', work], { quiet: true });
      const tgz = readdirSync(work).find((f) => f.startsWith(`${name}-`) && f.endsWith('.tgz'));
      spec = `file:${join(work, tgz)}`;
    }

    const entry = Object.keys(app.files).find((f) => f.startsWith('src/main.'));
    writeFileSync(
      join(dir, 'package.json'),
      `${JSON.stringify(
        {
          name: `ilw-ui-consumer-${name.replace('ilw-ui-', '')}`,
          private: true,
          type: 'module',
          packageManager: rootPkg.packageManager,
          dependencies: { 'ilw-ui': spec, ...app.dependencies },
          devDependencies: app.devDependencies,
        },
        null,
        2,
      )}\n`,
    );
    writeFileSync(
      join(dir, 'index.html'),
      `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>${name} consumer</title></head>
  <body><div id="app"></div><script type="module" src="/${entry}"></script></body>
</html>
`,
    );
    for (const [file, text] of Object.entries(app.files)) writeFileSync(join(dir, file), text);

    console.log(`\n== ${name}: install ilw-ui from ${spec}`);
    pnpm(dir, ['install']);
    console.log(`\n== ${name}: vite build`);
    pnpm(dir, ['exec', 'vite', 'build']);

    const all = installed(dir);
    const have = new Set(all.map((p) => p.name));
    const wrong = app.foreign.filter((dep) => have.has(dep));
    if (wrong.length) failures.push(`${name}: the app installed ${wrong.join(', ')}`);
    for (const dep of single) {
      const versions = [...new Set(all.filter((p) => p.name === dep).map((p) => p.version))];
      if (versions.length !== 1) failures.push(`${name}: ${dep} installed ${versions.length} times (${versions.join(', ')})`);
    }
    if (!existsSync(join(dir, 'node_modules', 'ilw-ui', 'src', 'core', 'index.ts'))) {
      failures.push(`${name}: node_modules/ilw-ui has no src/core`);
    }
    console.log(`== ${name}: ${have.size} packages installed, none of ${app.foreign.join(', ')}${wrong.length ? ' — WRONG' : ''}`);
  }
} finally {
  if (keep) console.log(`\nApps kept in ${work}`);
  else rmSync(work, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`\n${failures.join('\n')}`);
  process.exit(1);
}
console.log('\nBoth consumers installed and built.');
