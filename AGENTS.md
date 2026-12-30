# Stash TV Agent Guidelines

**Stash TV** is a TikTok-like vertical scroller for [Stash](https://github.com/stashapp/stash), a media library manager: users swipe through its scenes and markers as they would a social media feed. It's a Stash plugin, built from as much of Stash's own frontend as it can be, so that it looks and works like Stash except where we choose otherwise.

**Code quality and maintainability come first.** Prefer clean code that's easy to change over a quick fix, and move code that's needed twice somewhere shared rather than copying it.

---

## Documentation

What's true of one topic is in `docs/`. What applies across the repo is here. Read the docs that cover what you're touching:

| Doc                                                          | Read it when                                                                                                                                                |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Architecture](docs/architecture.md)                         | Adding or moving a file, a lint error says a folder can't import from another, or you're new to the code                                                    |
| [State & config](docs/state-and-config.md)                   | Touching state (Zustand stores), an effect's dependencies, adding a config option, or changing how settings are saved                                       |
| [Media loading](docs/media-loading.md)                       | Touching `useMediaItems`, `useLiveMediaItem`, filters, pagination, preview-only modes, or how the feed's data loads                                         |
| [Video player](docs/video-player.md)                         | Touching playback, seeking, gestures, the player's DOM, or workarounds for Stash's ScenePlayer and Video.js                                                 |
| [Channels](docs/channels.md)                                 | Touching the user's channels, their filters and lists, the startup channel, or how the feed picks what to show                                              |
| [Search](docs/search.md)                                     | Touching the search palette (`src/features/search/`), its button or shortcut, its suggestions, or what a search shows                                       |
| [Action buttons](docs/action-buttons.md)                     | Adding an action button or touching `src/features/action-buttons/` (schemas, config, folders)                                                               |
| [Scene info panel](docs/scene-info-panel.md)                 | Touching the scene info panel (`src/features/scene-info/SceneInfo/`), its fields, or how users customise it                                                 |
| [Entity popovers](docs/entity-popovers.md)                   | Touching `src/features/scene-info/entity-popovers/` (a tag's, performer's or studio's popover), or adding one for another kind of entity                    |
| [Line layout editor](docs/line-layout-editor.md)             | Touching `src/shared/components/LineLayoutEditor` (dragging items onto lines) or using it for something new                                                 |
| [Thumbnail panels](docs/thumbnail-panels.md)                 | Touching the feed overview, the timeline frames, what they share (`ThumbnailPanel…`, `EdgeTab`, `Pin`, `usePanelPull()`), or the page's (hidden) scroll bar |
| [Settings panel](docs/settings-panel.md)                     | Adding or moving a setting, adding a section, or touching `src/features/settings/` or the shared controls settings are built from                           |
| [Keyboard shortcuts](docs/keyboard-shortcuts.md)             | Adding, removing or changing a shortcut, or touching the shortcut settings, help text or key matching                                                       |
| [Gamepad](docs/gamepad.md)                                   | Touching gamepad support (`useGamepad()`, `src/features/input/gamepad/`), its presets, settings or diagram                                                  |
| [Guide](docs/guide.md)                                       | Touching the guide (`src/features/guide/`), how it scales the app, or its demonstrations, or changing or renaming anything its notes describe or point at   |
| [App updates](docs/app-updates.md)                           | Touching the new-version notice, or anything that affects how browsers cache the app                                                                        |
| [Plugin](docs/plugin.md)                                     | Touching `packages/tv-plugin`, or what the plugin adds to Stash's own pages                                                                                 |
| [stash-ui package](docs/stash-ui-package.md)                 | Using or changing Stash's frontend components: wrappers, patches, and the build                                                                             |
| [Stash compatibility](docs/stash-compatibility.md)           | Changing the Stash version stash-ui is built from, how the app talks to Stash's API, or something works on one Stash version but not another                |
| [Website](docs/website.md)                                   | Touching `packages/website` (stashtv.lewd.toys and its demo), its deploys and previews, or the app's demo mode (`isDemo`)                                   |
| [Linting & formatting](docs/linting.md)                      | A lint report seems wrong, adding or changing a rule, or bringing across a branch from before the code was formatted                                        |
| [Testing](docs/testing.md)                                   | Writing or changing any test, or running the suites: the tiers, where tests go, and the standards they follow                                               |
| [Unit & integration tests](docs/testing-unit-integration.md) | Writing tv-ui's unit or integration tests, or touching their set-up                                                                                         |
| [E2E tests](docs/testing-e2e.md)                             | Writing tv-ui's Playwright tests, or changing how they're run                                                                                               |
| [mock-stash tests](docs/testing-mock-stash.md)               | Changing mock-stash, its fixtures or its tests, including those against a real Stash                                                                        |
| [Release process](docs/release-process.md)                   | Writing commits, preparing releases, or touching versioning or deployment                                                                                   |

### Keeping it up to date

Documentation is part of a change, not a follow-up to it. Update it in the same change when you:

- **make a statement wrong**, or find one that already is
- **add something that needs explaining**: a filter, a config option, a component. A code comment isn't enough
- **work something out the hard way** that would catch out the next person in that area

`docs/` says what something is and why it works that way, not how it was built. What's about one topic goes in its doc, and only repo-wide conventions go here. A new doc gets a row in the table above (a test checks that every doc has one, and that links work). Keep to the style already there: short bullet points, clear headings, and ⚠️ for what catches people out.

**`docs/historical-plans/`** holds plans as they were made, named by date (`2026-08-30-testing-implementation-plan.md`). They're not kept current. Put any plan you carry out there. While it's being carried out, record where the work differed from it. After that, only edit one that's misleading someone. Mark any edit inline with the date, who made it and why. ⚠️ A plan or a commit message is never the only place for something people need to know: that goes in `docs/`.

---

## Commands

```bash
# First-time setup
yarn install
cp packages/tv-ui/.env.sample packages/tv-ui/.env   # Then set STASH_ADDRESS in it to your Stash server

yarn dev          # Dev server with auto-rebuild (first builds packages/stash-ui if its inputs changed)
yarn build        # Everything: packages/stash-ui/dist, packages/tv-ui/dist/app, packages/tv-plugin/dist
yarn typecheck    # Every package. A bare `tsc` covers only one tsconfig
yarn lint         # Biome, every package
yarn format

yarn test             # Every package's Vitest suites
yarn test:e2e         # tv-ui in a browser, on mock-stash
yarn test:conformance # mock-stash against a real Stash (Docker)
yarn test:real-stash  # The built plugin in a real Stash (Docker)

# A real Stash to develop against, seeded with the tests' data (Docker; then STASH_ADDRESS=http://127.0.0.1:9899)
yarn stash:dev    # [latest-release|previous-release|develop] [--port N] [--reset|--fresh|--stop] [--with-plugin]
yarn dev:seeded   # Both at once: that seeded Stash (same arguments, bar --stop), and `yarn dev` pointed at it

# The website and its demo
yarn website:media   # Download the films and build the demo's clips (ffmpeg; slow the first time)
yarn website:dev     # http://localhost:5180/demo/
yarn website:build   # Then website:preview, website:test, website:test:e2e
```

Settings for the dev server, in `packages/tv-ui/.env`:

```bash
STASH_ADDRESS=http://localhost:9999       # ⚠️ Must be set, or every API call fails
DEV_PORT=8888
DEV_HOST=0.0.0.0
DEV_ALLOWED_HOSTS=true                    # Accept connections from any host
STASH_PROXY=true                          # Proxy Stash's API through the dev server
STASH_PROXY_HEADERS="Authorization: ..."
VITE_DEBUG=true                           # Extra debug logging
```

Builds set `VITE_STASH_TV_VERSION` (from `package.json`, so its version must be right) and `VITE_APP_PLATFORM_URL` (Stash's address for API calls).

---

## Structure

A Yarn workspaces monorepo. `packages/tv-ui` is the app, `packages/tv-plugin` packages it as a plugin, and `packages/stash-ui` is Stash's frontend for it to reuse. The others are for tests and the website ([architecture](docs/architecture.md)).

`packages/tv-ui/src` has a folder per feature in `features/`, with everything the feature needs: components, hooks, state and styles. **Imports only go down: `app/` → `features/` → `shared/` → `config/` → `base/`**, and no two features import each other. Lint and a test check this ([architecture](docs/architecture.md) § "What may import what").

---

## Conventions

- **Components:** one per folder (usually `index.tsx`), with its styles beside it.
- **Styles:** plain global stylesheets, applied with `classnames` (`cx(...)`), not CSS modules. Bootstrap 4 and our own. A component's root class is in PascalCase (`MediaSlide`), and what's in it and its modifiers in kebab-case (`left-handed`).
- **Look and feel:** match Stash. Build from the components it uses (react-bootstrap's `Button`, `Badge`, `Form`…, or its own through `stash-ui/wrappers/`), or at least its classes (`.tag-item`), rather than lookalikes.
- **Smallest text: 14px.** ⚠️ That's `1rem`, not `0.875rem`, as the page's root font size is 14px (Stash's). So anything under `1rem`, or under `1em` in text of the usual size, is too small, unless there's a reason, given in a comment beside it. Bootstrap's `small` and `btn-sm` are raised to it in `globals.scss`. Smaller on purpose: tags (12px, as Stash's are), and the gamepad diagram's labels. Icons don't count.
- **Icons:** `react-bootstrap-icons` and FontAwesome are both fine. Where Stash has an icon for it, use Stash's (FontAwesome).
- **Search boxes:** use `SearchInput`.
- **Shortcuts:** listen with `onShortcut()` and `trigger.match()`, never your own keydown listeners or `event.key`, so they work from a gamepad too. ⚠️ Adding a shortcut, or changing what one does, must also update `src/features/input/KeyboardShortcutsList/help-text.tsx` ([keyboard shortcuts](docs/keyboard-shortcuts.md)).
- **State:** every store has the same typed `set`, `get`, `setToDefault` and `getDefault` ([state & config](docs/state-and-config.md)).
  - Change it only through these. `useStore.setState` skips the type checks and, for the config, saving.
  - ⚠️ Read every store with a selector (`useTvConfig(state => state.volume)`, with `useShallow` for several values). Called bare, the component re-renders on every change to the store.
- **Media items:** `MediaItem` is a scene or a marker (`entityType`). Narrow it before using `entity`.
- **Stash's types:** import them from `stash-ui/dist/src/core/generated-graphql`. Never redefine or copy them.
- **Stash's components:** use the wrapper in `stash-ui/wrappers/` for one that has it, and add one if it needs changing or its styles loading. Anything else can come from `stash-ui/dist/`. Never copy Stash's code into tv-ui ([stash-ui package](docs/stash-ui-package.md)).

---

## Testing

Read [testing](docs/testing.md), and the doc for the kind of test, before writing or changing one.

- **While working, run only the tests that cover your change**, on one Stash version, and everything once at the end. Find them by the doc they cite: `grep -rl '@see docs/<topic>.md' test`.
- **A test of documented behaviour cites the doc**: `@see docs/<file>.md § "<heading>"`. If what it tests isn't documented and would be worth knowing, document it.
- ⚠️ Tests don't check types, and no git hook does: run `yarn typecheck` as well.
- Integration, conformance, plugin and E2E tests run against each supported Stash version ([Stash compatibility](docs/stash-compatibility.md)).

---

## Releasing

Commits follow Conventional Commits, checked by a hook. Merging to `main` releases a stable version and to `develop` a pre-release, automatically ([release process](docs/release-process.md)). The website deploys from `main` on every push ([website](docs/website.md) § "Deploying").

- **GitHub Actions:** official `actions/*` use their latest major tag (`actions/checkout@v7`). Third-party ones are pinned to a full commit SHA, with a comment giving its version and that commit's date (`uses: pnpm/action-setup@<sha> # v6.1.1, updated 2026-11-03`).
- ⚠️ **Workflows on `workflow_run` or `pull_request_target` (`website-preview.yml`) run with secrets, for forks' pull requests too.** Never check out or run the pull request's code in them. Pass values it controls (its branch name or title) to scripts only through `env:`, never `${{ }}` in `run:`.

---

## Things that catch people out

- ⚠️ **React and Apollo Client must match the Stash frontend that stash-ui is built from.** Upgrade React (18 since Stash v0.32.0) only along with the pinned Stash version. Another version of Apollo may break the app's queries ([Stash compatibility](docs/stash-compatibility.md)).
- ⚠️ **`packages/tv-plugin/main.tsx` runs in every page of Stash.** Read [plugin](docs/plugin.md) before touching it: importing the wrong thing, or returning the wrong thing from a patch, has broken Stash's own pages.
- ⚠️ **Never give `<html>` size containment** (`container: … / size` or `container-type: size`). On iOS 17 and earlier it stops the page growing past the viewport, so the feed can't be scrolled and only the first video ever plays. Use a media query, or `html.viewport-sideways` for a viewport rotated a quarter turn ([state & config](docs/state-and-config.md) § "Viewport rotation").
- ⚠️ **mock-stash's resolvers, store and fixtures run in the browser too** (the website's demo), so keep Node's APIs (`fs`, `path`, `Buffer`) out of them ([mock-stash tests](docs/testing-mock-stash.md) § "The browser entry").
- **react-intl** is there because Stash's components need its `IntlProvider`. The app is in English only.

---

## Ask first

- Upgrading dependencies, above all React or Apollo Client
- Changing how releases or versions work (`release.config.js`, versions in `package.json` or `source.yml`)
- Changing `packages/stash-ui/patches/`, or running its extraction or build scripts again
- Changing which settings are saved in Stash and which in the browser, as it affects what users have saved
- Changing the Apollo client's cache policies, which have a history of race conditions ([media loading](docs/media-loading.md))

## Never

- Copy Stash's code into tv-ui
- Commit secrets or `.env` files
- Change state before `tvConfigLoaded` is true
- Leave `process.env` variables unreplaced: the plugin's build fails on them
- Move the feed's pagination into Apollo's cache merging

## Before you finish

- [ ] The docs match the change, and anything wrong you came across in them is fixed
- [ ] New ideas are explained in a doc, not only in comments, and tests cite it
- [ ] A new doc has a row in the table above
- [ ] This file reflects any repo-wide convention that changed
- [ ] A plan you carried out is in `docs/historical-plans/`
- [ ] `yarn lint`, `yarn typecheck` and the tests pass, and `yarn build` does before anything's pushed to `main`

Stash's own help: its [forum](https://discourse.stashapp.cc), and the plugin docs in its repo. Stash TV's predecessor is [Stash Reels](https://github.com/Valkyr-JS/StashReels).
