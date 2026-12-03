# One installable package per framework

## Why

Since #67 the framework adapters (`@zag-js/svelte`, `@tanstack/svelte-table`, `phosphor-svelte` and the React
equivalents) are optional peers of `ilw-ui`, so a Svelte app never installs React. The cost: every consumer lists
those adapters itself, at exactly ilw-ui's versions, and each Zag or TanStack bump needs a PR in ilw-ui and another in
each consumer (ta-manager's Renovate PR #423 is blocked on one now). The pins can't loosen to ranges: the app's
`@zag-js/svelte` and ilw-ui's `@zag-js/combobox` must share one `@zag-js/core`.

The fix: ilw-ui ships one package per framework. Each lists its adapters and the headless engines as ordinary,
exactly pinned `dependencies`; only `svelte`, or `react`/`react-dom`, stays a peer. A consumer lists one ilw-ui package
and nothing from Zag, TanStack or Phosphor, and ilw-ui owns every one of those versions.

## The constraint: installs from git at a commit

Consumers install from GitHub at a commit, not from a registry. pnpm can install a subfolder of a git repo
(`github:uiuc-csid/ilw-ui#<sha>&path:/packages/ilw-ui-svelte`), and it packs that subfolder the way `pnpm pack`
does. Tried in a scratch repo with pnpm 12 (`git+file://…#<sha>&path:/…`, which goes through the same pack step as
`github:`):

| How the package gets `core/` and the styles | Result |
| --- | --- |
| `workspace:*` dependency on a third `ilw-ui-core` package | Doesn't resolve outside this workspace (known; not retried). |
| Symlinks inside the package folder (`src/core -> ../../../src/core`) | **Dropped.** The installed package has only `package.json`. |
| A `prepare` script that copies `core/` in at install time | **Blocked** unless the consumer adds the package to `allowBuilds` keyed by its **full spec, sha included** (the bare name doesn't match a git dependency), so every bump would also edit `pnpm-workspace.yaml`. |
| Real files committed in the package folder | Works. |

So each framework package carries real copies of what it needs, committed to the repo.

## Design

### Layout

```text
src/                     unchanged: the one source of truth, where every edit happens
  core/ styles/ styles.css svelte/ react/
packages/
  ilw-ui-svelte/
    package.json         hand-written: name, exports, dependencies, peerDependencies
    src/                 GENERATED, committed: copies of src/core, src/svelte, src/styles, src/styles.css
  ilw-ui-react/
    package.json
    src/                 GENERATED, committed: copies of src/core, src/react, src/styles, src/styles.css
scripts/sync-packages.mjs  writes packages/*/src from src/ (mise run packages / pnpm sync-packages)
```

- `src/` keeps its layout, so the import allow-lists, both Storybooks, every story, the contracts, the twins check
  and the e2e specs don't move. Development and tests run on `src/` exactly as today.
- `packages/*/src` mirrors `src/`'s paths, so the copies' relative imports (`../core/x.ts`, `../styles/…`) work
  unchanged. Files are copied byte for byte; nothing is rewritten.
- Folders are `ilw-ui-svelte`/`ilw-ui-react`, not `svelte`/`react`, so no folder anywhere shares a bare import's name
  (the ta-manager spike's Vite problem).
- `.gitattributes` marks `packages/*/src/**` `linguist-generated`, so GitHub folds the copies in PR diffs. The copies
  are left out of svelte-check, ESLint, Vitest and Storybook (none of their globs reach `packages/` today; I'll
  confirm each).
- Cost: ~11k lines copied into the Svelte package and ~7k into the React one, and each source change shows up twice
  in a commit (folded on GitHub). The alternative that avoids copies is publishing (below).

### Package names and import paths: no rename

The packages are `ilw-ui-svelte` and `ilw-ui-react` (`private: true`, so no accidental `npm publish`). A consumer
installs one **under the alias `ilw-ui`**, so its imports stay as they are:

```jsonc
// ta-manager package.json
"ilw-ui": "github:uiuc-csid/ilw-ui#<sha>&path:/packages/ilw-ui-svelte"
```

Each package exports the same subpaths `ilw-ui` does today, minus the other framework:

| Subpath | `ilw-ui-svelte` | `ilw-ui-react` |
| --- | --- | --- |
| `./core` | yes | yes |
| `./svelte` | yes | no |
| `./react` | no | yes |
| `./styles.css`, `./styles/*` | yes | yes |

So `ilw-ui/svelte`, `ilw-ui/core` and `ilw-ui/styles.css` keep working in ta-manager. The scratch test showed pnpm
records the alias (`ilw-ui <- ilw-ui-svelte`).

### Dependencies

| | `ilw-ui-svelte` | `ilw-ui-react` |
| --- | --- | --- |
| `dependencies` (exact) | `@zag-js/svelte`, `@zag-js/combobox`, `@tanstack/svelte-table`, `@tanstack/table-core`, `phosphor-svelte` | `@zag-js/react`, `@zag-js/combobox`, `@tanstack/react-table`, `@tanstack/table-core`, `@phosphor-icons/react` |
| `peerDependencies` | `svelte` ^5.57 | `react`, `react-dom` ^19.3 |

- The root `package.json` becomes the development workspace only: `private`, no `exports` or `files`, no peers;
  everything it needs is a `devDependency`, as today. `pnpm-workspace.yaml` doesn't list `packages/*`: their
  dependencies are what consumers install, not what the repo develops against, and the root's devDependencies already
  hold the same versions.
- Installing the repo root (`github:uiuc-csid/ilw-ui#<sha>` with no `path:`) stops working for commits after this
  change, on purpose. The v0.2.0 tag and older pins keep working.
- `phosphor-svelte` in consumers: `Icon` takes a Phosphor component the app imports itself
  (`phosphor-svelte/lib/Calendar`). An app that does that keeps `phosphor-svelte` in its own dependencies for its own
  imports; its version no longer has to equal ilw-ui's (an icon is a standalone component). An app that passes no icons
  drops it.

### Tests

- **`tests/unit/peers.test.ts` → `tests/unit/packages.test.ts`**, for both packages:
  - `packages/*/src` equals what `scripts/sync-packages.mjs` would write (same file list, same bytes); the failure
    message says `mise run packages`.
  - `dependencies` are all exact; each equals the root `devDependency` of the same name.
  - `peerDependencies` are only the framework(s), a `^major.minor` floor the root devDependency satisfies (today's rule).
  - Neither package names any of the other framework's packages, anywhere.
  - Every bare import in the package's `src/` (the guard's import scan, reused) is one of its `dependencies` or
    `peerDependencies`: a missing dependency would fail at a consumer's build, so it fails here first.
  - `exports` is the table above, and each target exists.
  - Lockstep, kept: `@zag-js/svelte` = `@zag-js/react` = `@zag-js/combobox`, and `@tanstack/svelte-table` =
    `@tanstack/react-table` = `@tanstack/table-core`, across both packages and the root.
- **`tests/unit/guard.test.ts`** stays as is (it scans `src/`); its top-level-shadowing check reads the root
  `package.json`, which still lists every dependency.
- **Consumer smoke test**, new: `scripts/consumer-smoke.mjs` (CI step and `mise run test`) runs `pnpm pack` in each
  package (the same pack step a git install uses), installs each tarball into a throwaway Vite app as `ilw-ui`, builds
  an app that imports `ilw-ui/svelte` (or `ilw-ui/react`), `ilw-ui/core` and `ilw-ui/styles.css`, and fails if the
  Svelte app's `node_modules` holds `react` or any `@zag-js/react`/`@tanstack/react-table`/`@phosphor-icons/react`, or
  the React app's holds `svelte` or a Svelte adapter. It needs the network for the engines, which CI has.
- Everything else (story plays, contract snapshots, axe, e2e, compare-index, `pnpm check`) is untouched and must pass
  as before.

### Renovate

The npm manager reads every `package.json`, so a family's group (Zag, TanStack Table, React) bumps the root and both
packages in one PR. Rule changes:

- Drop the two `peerDependencies` rules for adapters (there are no adapter peers any more).
- Keep the framework peers (`svelte`, `react`, `react-dom`) disabled for `peerDependencies`: they stay a
  hand-raised floor.

**An adapter-only patch** (like #89, `@tanstack/svelte-table` 9.3.2 with no `table-core`/`react-table` 9.3.2): the
lockstep test still fails it, so it still waits until the whole family has the version. What changes is that it no
longer concerns consumers: a family bump is one ilw-ui PR, and consumers get it by moving their ilw-ui sha.

### Docs

- README "Install and use": one line per framework (`pnpm add ilw-ui@github:uiuc-csid/ilw-ui#<sha>&path:/packages/ilw-ui-svelte`),
  the alias explained, the peer tables gone, the `phosphor-svelte` note above. Next.js's `transpilePackages` stays
  `['ilw-ui']` (the alias name).
- AGENTS.md: layout (`packages/`), the rule "edit `src/`, then `mise run packages`; never edit `packages/*/src`", the
  new test, Rules → Imports (a new import needs a `dependency` in the package that ships it).
- CHANGELOG Unreleased → **Breaking**: the install change, with ta-manager's exact `package.json` diff.

### Releases

Tags stay on `main` (`vX.Y.Z`); a tag now names a commit whose `packages/*` are installable with `#vX.Y.Z&path:/…`.
`version` lives in both packages' `package.json` (and the root's) and moves together; `packages.test.ts` checks they
agree.

## Option not taken: publish to a registry

Publish `@uiuc-csid/ilw-ui-svelte`, `@uiuc-csid/ilw-ui-react` and a real `@uiuc-csid/ilw-ui-core` to GitHub Packages
(or npm) from a release workflow. `workspace:*` is rewritten to exact versions at publish, so no copies in git, and
`core` can be its own package.

Cost:

- Every consumer machine, its CI and its Renovate need registry auth: GitHub Packages' npm registry requires a token
  with `read:packages` even to read, plus `.npmrc` scope config (`@uiuc-csid:registry=https://npm.pkg.github.com`).
- Consumers move by version, not by commit. Testing an unreleased commit in ta-manager needs a prerelease
  (`0.3.0-<sha>`) published from CI for every commit or on demand.
- A publish workflow, a token secret with `write:packages`, and versioning per release.
- A third package means a core version that must stay in lockstep with both framework packages.

Worth it once there is more than one consumer or the repo goes public (npm, no auth to read). Until then the committed
copies cost less. Moving to publishing later changes only consumers' install spec, not their imports.

## Steps

1. `packages/ilw-ui-svelte/package.json`, `packages/ilw-ui-react/package.json`; `scripts/sync-packages.mjs`;
   generate and commit `packages/*/src`; `.gitattributes`; mise task and `pnpm sync-packages`.
2. Root `package.json`: drop `exports`, `files`, peers; engines to `devDependencies`. Lockfile.
3. `tests/unit/packages.test.ts` (replaces `peers.test.ts`); confirm no tool picks up `packages/*/src`.
4. `scripts/consumer-smoke.mjs`; CI step; `mise run test`.
5. Renovate rules.
6. README, AGENTS.md, CHANGELOG.
7. Push; in a scratch folder outside the repo install each package from the pushed commit with pnpm
   (`github:uiuc-csid/ilw-ui#<sha>&path:/packages/ilw-ui-…`), build a minimal Svelte and a minimal React app, and
   confirm the Svelte one has no `react` in `node_modules`.
8. `mise run test`, `pnpm check`; PR with the ta-manager `package.json` change. Then move this plan to `docs/old-plans/`.

## The change ta-manager will need

```diff
   "dependencies": {
-    "ilw-ui": "github:uiuc-csid/ilw-ui#<old sha>",
-    "@zag-js/svelte": "1.46.0",
-    "@tanstack/svelte-table": "9.3.1",
-    "phosphor-svelte": "3.1.1",
+    "ilw-ui": "github:uiuc-csid/ilw-ui#<new sha>&path:/packages/ilw-ui-svelte",
```

(keep `phosphor-svelte`, at any version, if the app imports icons for `Icon`), plus dropping rule 12 of
`tests/unit/test_frontend_guards.mjs` and the Zag/TanStack members of its Renovate `ilw-ui` group.
