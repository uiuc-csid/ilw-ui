# Changelog

Releases are tags on `main` (`vX.Y.Z`); see [Install and use](README.md#install-and-use). Each entry lists what changed since the previous release, breaking changes first.

## Unreleased

### Breaking

- **One package per framework, installed from a subfolder of this repository under the name `ilw-ui`** (replaces the optional peers of #67). `packages/ilw-ui-svelte` and `packages/ilw-ui-react` each list their framework adapters and headless engines (`@zag-js/*`, `@tanstack/*`, their Phosphor package) as ordinary dependencies, pinned exactly; only `svelte`, or `react`/`react-dom`, is a peer. A consumer lists one ilw-ui package and none of Zag, TanStack or Phosphor, so a Zag or TanStack bump is one ilw-ui PR and the consumer gets it by moving its ilw-ui commit. Imports don't change: `ilw-ui/svelte`, `ilw-ui/react`, `ilw-ui/core`, `ilw-ui/styles.css` and `ilw-ui/styles/*` keep their names. A Svelte app (ta-manager) changes its `package.json`:

  ```diff
  -    "@tanstack/svelte-table": "9.3.1",
  -    "@zag-js/svelte": "1.46.0",
  -    "ilw-ui": "github:uiuc-csid/ilw-ui#<old sha>",
  -    "phosphor-svelte": "3.1.1",
  +    "ilw-ui": "github:uiuc-csid/ilw-ui#<new sha>&path:/packages/ilw-ui-svelte",
  ```

  Keep `phosphor-svelte`, at any version, only if the app imports icons itself to pass to `Icon`. A React app uses `&path:/packages/ilw-ui-react` and drops `@zag-js/react`, `@tanstack/react-table` and `@phosphor-icons/react`. Installing the repository root (no `&path:`) no longer works for new commits: the root `package.json` is now the development workspace only. Each package's `src/` is a committed copy of the repository's `src/` (`scripts/sync-packages.ts`), since pnpm packs only the subfolder it installs ([plan](docs/plans/2026-12-03-framework-packages.md)).

### Changed

- **Zag 1.49.0** in both packages (`@zag-js/svelte`, `@zag-js/react`, `@zag-js/combobox`). Unselected `Combobox`, `MultiCombobox`, `Autocomplete` and `enhanceSelect` options now carry `aria-selected="false"` (they had no `aria-selected`); selected ones keep `aria-selected="true"`. A test that checked for the attribute's absence should check for `"false"`.
- **Zag's live regions sit inside the component's root** on every platform: an empty `span[role=status][data-live-announcer]`, and on macOS and iOS the `span[role=alert][data-live-announcer]` that announces the highlight for VoiceOver (it used to go on `<body>`, and the component moved it in). Zag 1.49 announces result counts, loading and no-results itself; the components blank those messages, so their own `role="status"` span stays the only one that speaks. A selector like `.combobox > [role="status"]` now matches two elements: add `:not([data-live-announcer])`.

## v0.2.0 (2026-10-27)

The first tagged release. Until now consumers pinned a commit. ta-manager pins `ab396de` (#26), so this entry covers everything merged since that commit.

### Breaking

- **Each framework's packages are optional peer dependencies** (#67). Svelte apps add them to their own dependencies, at exactly these versions (`svelte` ^5.57 as before):

  ```sh
  pnpm add @zag-js/svelte@1.46.0 @tanstack/svelte-table@9.3.1 phosphor-svelte@3.1.1
  ```

  This is needed even if the app imports none of them: `ilw-ui/svelte`'s index imports components that do, so Vite must resolve them. A Svelte app never installs React, and a React app never installs Svelte. The headless engines (`@zag-js/combobox`, `@tanstack/table-core`) stay ilw-ui's own dependencies.
- **`Modal` is a native `<dialog>`** in place of the `ilw-modal` wrapper (C1, #31). Same `openModal`/`alert`/`confirm` API; the DOM contract changes:

  | Before | After |
  | ------ | ----- |
  | `ilw-modal[open]` | `dialog.ilw-modal[open]` / `getByRole('dialog')` |
  | `.modal-buttons` | `form.ilw-modal-buttons` |
  | `h2[slot=title]` | `h2.ilw-modal-title` |
  | × "Close modal" | × "Close" |
  | `inert` on `<body>`'s children | `dialog:modal` |

- **`Page`'s shell is `<div class="ilw-page" id="top" tabindex="-1">`** (#40), so following `#top` moves focus to the shell instead of dropping it to `<body>`.

### Added

- **`ilw-ui/react`**, the start of React 19 versions of every component (#72): `Page` and `BackToTop` so far, with the same markup and `styles.css` as their Svelte twins. Install the React peers listed in [Install and use](README.md#install-and-use). From now on every new component ships in both frameworks; the [React plan](docs/plans/2026-10-27-react-components.md) ports the rest.
- Layout: `Content`, `Columns`, `Grid`, `Spacer` and the width classes (A5, #42).
- `Icon`: Phosphor icons in place of `ilw-icon` (A6, #27).
- Form styles: `forms.css`, `switch.css`, `Field` and `RadioGroup` (A7, #41).
- Page chrome: `Header` and its menus (B2, #45), `DarkModeToggle` (B1, #29), `SectionNav` and `BackToTop` (B6, B7, #40).
- `Accordion` and `AccordionPanel` (C2, #59), `Tabs` (C3, #61), `Tooltip` (C4, #63), `Pagination` for server-rendered lists (C5, #38).
- `Alert` (E1, #62), `MultiCombobox` and async sources for `Combobox` and `Autocomplete` (E3, #64), `ToggleGroup` (E4, #58), `ChoiceChips` (E5, #57), `CopyButton` (E6, #60).

### Changed

- Zag 1.46.0 (#50).
- Framework-neutral logic moved into internal `src/core/` modules, ready for `ilw-ui/react` (#67). `ilw-ui/core` and `ilw-ui/svelte` export the same names, and every component renders the same markup.
- Every story's DOM is checked in under `stories/contracts/` and compared on every test run, for both frameworks (#71, #72). A change to a DOM contract now shows up as a diff to those files.

### Fixed

- `Combobox`, `Autocomplete`: a window switch no longer counts as a blur (#39).
- `Combobox`, `Autocomplete`, `MultiCombobox`: ArrowDown and ArrowUp set their highlight at once, not a frame later. Keys typed in that frame could lose a lone-match highlight, or get a guess highlighted that Enter or Tab would take (#75).
