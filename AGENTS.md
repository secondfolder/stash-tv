# Stash TV Agent Guidelines

## Project Overview

**Stash TV** is a TikTok-like vertical scroller interface for Stash (a media library management application). It allows users to view scenes and markers by swiping through them like a social media feed. The project is built as a plugin for Stash and is designed to maximize code reuse from the main Stash frontend while providing custom optimizations and features.

**Key Constraint:** Code quality and maintainability are paramount. Always prioritize clean, refactorable code over quick solutions. When reusing existing code, refactor into shared utilities rather than copying.

---

## Maintaining This File

This file and the topic docs under `docs/` are a living reference for agents working on the project. **Keep them up to date as part of your work.** You should update them whenever you:

- **Discover new details** worth recording — e.g. an undocumented gotcha, a useful debugging technique, an architectural pattern not yet described, or anything you had to work out the hard way that the next agent shouldn't have to.
- **Find an inconsistency** — if anything in this file is outdated, incorrect, or contradicts the actual code, fix the documentation to match reality.
- **Make code changes that require a documentation update** — if you add, remove, or change a feature, pattern, convention, build step, or architectural decision described here, update the relevant sections in the same change.

When updating, follow the existing style: concise bullet points, clear headings, and warnings (⚠️) for gotchas. Place new information in the most relevant existing section rather than creating unnecessary new ones. Keep this file tight — broadly-needed knowledge goes here; feature-specific or tightly-scoped detail goes in the relevant doc under `docs/` (or a new one if the topic is new).

---

## Documentation

Feature-specific documentation lives under `docs/`. Read the one that covers what you are touching — the table below says _when_ to read each:

| Doc                                                          | Read it when                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Architecture](docs/architecture.md)                         | Adding or moving a file, or a lint error says a folder can't import from another                                                                                                                                                                                                               |
| [Media loading](docs/media-loading.md)                       | Touching `useMediaItems`, `useLiveMediaItem`, filters, pagination, preview-only modes, or feed data loading                                                                                                                                                                                    |
| [Video player](docs/video-player.md)                         | Touching playback, player DOM, or workarounds for Stash ScenePlayer/Video.js quirks                                                                                                                                                                                                            |
| [stash-ui package](docs/stash-ui-package.md)                 | Integrating or modifying Stash frontend components, understanding wrappers vs patches                                                                                                                                                                                                          |
| [State & config](docs/state-and-config.md)                   | Touching state, adding a config option, or changing how settings persist (Zustand stores, hybrid storage)                                                                                                                                                                                      |
| [Channels](docs/channels.md)                                 | Touching the user's channel list, channel sources, the startup channel, or how the feed picks what to show                                                                                                                                                                                     |
| [Search](docs/search.md)                                     | Touching the search palette (`src/features/search/`), the `search` button or shortcut, its suggestions, or what a search shows                                                                                                                                                                 |
| [Action buttons](docs/action-buttons.md)                     | Adding an action button or touching `src/features/action-buttons/` (schemas, config, folders)                                                                                                                                                                                                  |
| [Release process](docs/release-process.md)                   | Writing commits, preparing releases, or understanding versioning/deployment flow                                                                                                                                                                                                               |
| [Linting & formatting](docs/linting.md)                      | `yarn lint` reports something you don't think should change, adding or changing a lint rule, or bringing across a branch from before the code was formatted                                                                                                                                    |
| [Testing](docs/testing.md)                                   | Writing or modifying any test, or running the suites: the tiers, where tests and helpers go, the standards every test follows                                                                                                                                                                  |
| [Unit & integration tests](docs/testing-unit-integration.md) | Writing tv-ui's unit or integration tests, or touching their set-up (`test/setup.ts`, `vitest.config.ts`, the integration harness, jsdom polyfills)                                                                                                                                            |
| [E2E tests](docs/testing-e2e.md)                             | Writing tv-ui's Playwright E2E tests or changing how they're run                                                                                                                                                                                                                               |
| [mock-stash tests](docs/testing-mock-stash.md)               | Changing mock-stash, its fixtures, or its tests, including the conformance tests against a real Stash, or the tests of the built plugin in a real Stash                                                                                                                                        |
| [Thumbnail panels](docs/thumbnail-panels.md)                 | Touching the feed overview (`src/features/feed/FeedOverview/`: the handle on the screen's edge, its columns and grid), the timeline frames, the shared `ThumbnailPanel`, `ThumbnailPanelHeader`, `ThumbnailPanelTab`, `EdgeTab`, `Pin` and `usePanelPull()`, or the page's (hidden) scroll bar |
| [Scene info panel](docs/scene-info-panel.md)                 | Touching the scene info panel (`src/features/scene-info/SceneInfo/`), its fields, or how users customise it                                                                                                                                                                                    |
| [Line layout editor](docs/line-layout-editor.md)             | Touching `src/shared/components/LineLayoutEditor` (dragging items onto lines, ghosts, insertion lines, right-aligning) or using it for something new                                                                                                                                           |
| [Entity popovers](docs/entity-popovers.md)                   | Touching `src/features/scene-info/entity-popovers/` (a tag's, performer's or studio's popover in the info panel, and its card and buttons) or adding a popover for another kind of entity                                                                                                      |
| [Guide](docs/guide.md)                                       | Touching the guide (`src/features/guide/`), the way it scales the app, or its demonstrations of gestures, or changing or renaming anything its notes describe or point at                                                                                                                      |
| [Gamepad](docs/gamepad.md)                                   | Touching gamepad support (`useGamepad()`, `src/features/input/gamepad/`), its presets, or the gamepad settings and diagram                                                                                                                                                                     |
| [Keyboard shortcuts](docs/keyboard-shortcuts.md)             | Adding, removing or changing a keyboard shortcut, or touching the shortcut settings, help text or key matching                                                                                                                                                                                 |
| [App updates](docs/app-updates.md)                           | Touching the new-version notice, how the app detects that a new version is installed, or anything that affects how browsers cache the app                                                                                                                                                      |
| [Settings panel](docs/settings-panel.md)                     | Adding or moving a setting, adding a settings section, or touching `src/components/settings/` (the drawer, its section picker, a section, or the shared controls settings are built from)                                                                                                      |
| [Website](docs/website.md)                                   | Touching `packages/website` (the site at stashtv.lewd.toys and its demo, run on mock-stash in the browser), the demo's library or media, its deploys and previews, or the app's demo mode (`isDemo`)                                                                                           |
| [Stash compatibility](docs/stash-compatibility.md)           | Updating the Stash version stash-ui is built from, touching how the app talks to Stash's API (Apollo links, `getApolloClient`), or something works on one Stash version but not another                                                                                                        |

Adding a new doc means adding its row to this table. A test validates that every doc in `docs/` is listed here and every link points to a real file — a doc without a row is caught rather than going unnoticed.

### Documentation purpose and style

**DOCS/** files describe **behavior, design decisions, and rationale** — not the process of implementation. They answer "what is this and why does it work this way?" not "how did we build it?".

Examples of appropriate content for `docs/`:

- How pagination works in the media accumulator and why it's designed that way
- The hybrid storage system for tvConfig and its trade-offs
- Video.js workarounds and why they're necessary
- Architectural patterns like wrappers vs patches for stash-ui
- Component conventions and testing strategies for future developers

**Where new knowledge goes:** if you discover a gotcha, convention, or technique while implementing that will matter to anyone touching that area again (not just while the current task is running), it belongs in the relevant `docs/` topic doc — or in this file if it's repo-wide. It does **not** belong only in a plan under `docs/historical-plans/` (frozen, point-in-time) or in a commit message. Rule of thumb: plans record _what was done and why then_; `docs/` records _how the system works now_. When you add a gotcha to a plan mid-implementation, also check whether it should be promoted to `docs/`.

**DOCS/HISTORICAL-PLANS/** stores frozen implementation plans. These are:

- Complete plans written before work begins
- Updated only during implementation to record deviations (marked inline, dated, with author)
- Never silently rewritten after completion
- Reference material for understanding the original design intent

### Keeping docs current

Documentation is part of a change, not a follow-up to it.

- A change that makes a statement in `docs/` wrong is not finished until that statement is fixed.
- A change that adds a concept someone would need explained — a new filter, a new output style, a new config option, a new component — gets it documented in the relevant doc, not only in code comments.
- A new doc gets a row in the [Documentation](#documentation) table above.
- `AGENTS.md` itself changes when a repo-wide convention or invariant does: a new build step, a new linting rule, a new architectural pattern, a new directory with rules of its own.
- Frozen plans under `docs/historical-plans/` are exempt from all of the above. They are not updated as the code moves on. If one has to be edited because it is actively misleading someone, mark the edit inline as post-implementation, dated, with who changed it and why — never a silent rewrite.

### Historical plans

The `docs/historical-plans/` directory contains frozen implementation plans. These documents:

- Capture the complete plan before implementation begins
- Are named with the implementation date as prefix (e.g., `2026-08-30-testing-implementation-plan.md`)
- May be updated during implementation to record deviations from the original plan
- Are marked inline, dated, and attributed when edited post-implementation
- Never silently rewritten after completion
- Serve as reference for understanding original design intent

Historical plans are **exempt** from the "keep docs current" requirement. They represent a point-in-time planning document, not living documentation of current system behavior.

Reach for a doc when the material is one feature deep; reach for `AGENTS.md` when it applies across the repo. Link between them rather than repeating.

---

## Commands

```bash
# First-time setup
yarn install
cp packages/tv-ui/.env.sample packages/tv-ui/.env   # Then edit .env — set STASH_ADDRESS to your Stash server

# Development
yarn dev          # Dev server with auto-rebuild; API calls go to STASH_ADDRESS
                  # (first sets up/rebuilds packages/stash-ui if its inputs changed — see docs/stash-ui-package.md)
                  # (set STASH_PROXY=true in .env to proxy Stash API through the dev server)

# Build everything
yarn build        # Outputs: packages/stash-ui/dist, packages/tv-ui/dist/app, packages/tv-plugin/dist

# Type check every package
yarn typecheck

# Lint every package with Biome (docs/linting.md)
yarn lint

# Format every package with Biome
yarn format

# A real Stash to develop against, seeded with the tests' data (Docker; then STASH_ADDRESS=http://127.0.0.1:9899)
yarn stash:dev    # [latest-release|previous-release|develop] [--port N] [--reset|--fresh|--stop] [--with-plugin]
yarn dev:seeded   # Both at once: starts that seeded Stash (same arguments, bar --stop), then `yarn dev` pointed at it

# The website and its demo (docs/website.md)
yarn website:media   # Download the films and build the demo's clips (ffmpeg; slow the first time)
yarn website:dev     # http://localhost:5180/demo/
yarn website:build   # Then website:preview, website:test, website:test:e2e
```

⚠️ `STASH_ADDRESS` must be set before running `yarn dev` or all API calls will fail. See [Environment Variables & Configuration](#environment-variables--configuration) for the full list of options.

---

## Project Structure

### Package Organization

The project uses a monorepo structure with Yarn workspaces. The three packages below make the plugin. Besides them, `packages/mock-stash` is the mock Stash server the tests use ([mock-stash tests](docs/testing-mock-stash.md)), `packages/repo` holds the repo's own tests (docs and CI), and `packages/website` is the site at stashtv.lewd.toys, whose demo runs the app on mock-stash in the browser, with its Cloudflare Worker in `packages/website/worker` ([website](docs/website.md)).

#### **1. `packages/tv-ui`** (Main Application)

- **Purpose:** The core React application for Stash TV
- **Technology:** React 18, TypeScript, Vite, Zustand (state management)
- **Key Directories:**
  - `src/features/` - A folder per feature, with everything it's made of: `feed/` (what the feed lists, and loading it) and `channels/` (what it's given to list)
  - `src/shared/components/` - Reusable React components (CrtEffect, DraggableList, DraggableGrid, VideoScroller, ScenePlayer, tags, controls, etc.)
  - `src/shared/hooks/` - Custom React hooks for data fetching, state, and UI behavior
  - `src/base/` - What everything else builds on: constants, logging, `globalState`, the Apollo client. Imports nothing from the rest
  - `src/config/` - The user's settings: their types and defaults, migrations, and the only code that saves to Stash's config ([state & config](docs/state-and-config.md))
  - `src/store/` - Zustand stores
  - `src/app/FeedPage/` - Main feed page implementation
  - `src/shared/helpers/` - Utility functions and helpers
  - `src/styles/` - Global CSS styles
  - `test/` - Test fixtures (e.g., video-cache)

#### **2. `packages/tv-plugin`** (Plugin Wrapper)

- **Purpose:** Packages the tv-ui application into a Stash plugin format
- **Technology:** Vite, static asset copy plugin
- **Responsibilities:**
  - Bundles tv-ui as a UMD library (`stash-tv.umd.js`, the name `source.yml` loads, set in `vite.config.ts`: by default it follows the package's module type, and tv-plugin is an ES module package)
  - Provides plugin injection UI into Stash's native interface: the nav bar's TV link, a button in a scene page's queue controls opening the queue in Stash TV, and an item in a scene list's "…" menu opening the list in it ([channels](docs/channels.md) § "Opening Stash's queue" and § "Opening a scene list")
  - Handles plugin settings and configuration in Stash
  - Manages plugin initialization and setup
  - Copies source.yml metadata as plugin manifest

#### **3. `packages/stash-ui`** (Shared Stash Code)

- **Purpose:** Extracts and wraps Stash's frontend code for reuse in Stash TV. Which Stash components go through its `wrappers/`, wrappers vs patches, build scripts, and ask-first areas: [stash-ui package](docs/stash-ui-package.md)
- **Structure:** `stash/` (copy of the Stash repo), `wrappers/`, `patches/`, `dist/`, and setup/build shell `scripts/`

---

## Technology Stack

### Core Dependencies

React 18.3.1, TypeScript (ES2023), Vite 7.x, Zustand 4.x, Apollo Client 3.x, React Bootstrap 1.x, Framer Motion 14.x, React Spring 10.x, Radix UI (slider), Video.js (+ `videojs-offset`), FontAwesome 6.x, Logtape (structured logging), react-intl (English only — `IntlProvider` is required by reused Stash components).

⚠️ React and Apollo Client versions are pinned to match the Stash frontend stash-ui is built from.

### Build & Development Tools

Semantic Release, Commitlint, Yarn Workspaces.

---

## Architectural Patterns

### State Management

Three Zustand stores, each exposing the same typed `set` / `get` / `setToDefault` / `getDefault` API. Always mutate through these — never `useStore.setState`, which bypasses type safety and, for tvConfig, the persistence routing. ⚠️ Always read them, and every other Zustand store, with a selector (`useTvConfig(state => state.volume)`, or `useShallow` for several values): called bare, a component re-renders on every change to the store, not just to what it reads ([state & config](docs/state-and-config.md) § "Reading a store: always with a selector"). 🚫 Never modify state before `tvConfigLoaded` is true. Full details (hybrid storage, adding config options): [state & config](docs/state-and-config.md)

- `tvConfig.ts` — persisted user preferences/plugin settings (hybrid Stash-config + localStorage storage)
- `globalState.ts` — transient UI state (settings panel and its open section, the channel whose filter (or list) is being edited and how the list editor shows a list, the temporary channels and unsaved edits to channels' filters (through `src/features/channels/channel-lists.ts` and `channel-drafts.ts`), whether the feed's beside the settings drawer, the page the guide's asked to open at and where it wants the app, the search palette, whether a shortcut's key is being recorded, Stash's rating system for the shortcuts, the current slide's media item, which slide's UI is auto-hidden and whether the last press brought it back, which slide's video is being seeked or jumped through, which thumbnail panel is open, the volume to unmute to, `tvConfigLoaded`)
- `mediaItemState.tsx` — per-slide UI state provided via context (e.g. open action-button folder, o-counter display, the slide's video zoom, looping part of its video). Feed pagination is a separate store inside `useMediaItems` (see [media loading](docs/media-loading.md))

Small stores for one feature are plain Zustand, like `gestureDemos.ts` (the current slide's gestures, for the guide to demonstrate) and `jumpListState.ts` (the hold list or jump list that's open, which changes with every move of the pointer: see [video player](docs/video-player.md) § "The hold list").

### Key Hooks (`src/shared/hooks/`)

`useMediaItems()` (the feed's list of item references and pagination) and `useLiveMediaItem()` (a slide's live data from the Apollo cache) — see [media loading](docs/media-loading.md), `shown-filter.ts`'s hooks (which channel the feed shows, the active one or one previewed while it's edited, and the filter it resolves to: `useActiveChannel()`, `useShownChannel()`, `useShownFilter()`, `useCurrentChannelEntityType()`; loaded only by `FeedPage`'s `useShownFilterLoading()` — see [channels](docs/channels.md)), `useChannelStepping()` (switch to the next/previous channel, shared by the change channel button and shortcuts), `useChannelFilterSaving()` (save a channel's edited filter to Stash, over its filter or as a new one, and save a temporary channel, saving only what has to be: see [channels](docs/channels.md) § "Editing a channel's filter" and § "Temporary channels"), `useChannelListEditing()` (add and remove channels, shared by the channel list and its "Add channel" dialog: see [channels](docs/channels.md) § "Adding a channel"), `getApolloClient()` (singleton Apollo client for the Stash API), `useGamepad()` (reads gamepads every frame, sending their controls' shortcut actions — see [gamepad](docs/gamepad.md)), `useViewportRotate()`, `useBrowserZoomResetOnViewportChange()`, `useResizeObserver()` (re-measure when elements resize: use it rather than hand-rolling a `ResizeObserver` effect), `useSafeInsets()` (the screen's `--safe-inset-*` in px, for layout worked out in JS), `useEasedValue()` (0 to 1, eased, for a change of shape drawn in JS, like an `EdgeTab`'s, which CSS can't transition), `useDraftValue()` (a setting dragged or pinched, saved once it's still: every tvConfig `set` writes to Stash and re-renders every slide), `usePanelPull()` (how far a thumbnail panel's pulled out, held to its levels by a rubber band: see [thumbnail panels](docs/thumbnail-panels.md) § "Levels"), `usePanelDrag()` (pulling one by dragging something), `useSeeking()` (seek a slide's video at a speed until stopped, with feedback: shared by the hold list, the arrow keys and gamepads, see [video player](docs/video-player.md) § "Gestures"), `useTimelineUse()` (whether a slide's video is being seeked or jumped through, to show its markers), `useProgressBarTouch()` (what a finger on the progress bar does: tap, scrub, or hold to see the markers without seeking, see [video player](docs/video-player.md) § "Touching the progress bar"), `useJumps()` (jump through a slide's video, and what jumps and skim rates it offers) and `useHoldList()` (what the list opened by holding the video does), `useUiVisible()` (whether the UI is shown: read its `shown` to hide anything with the UI) and `useUiAutoHide()` (fades the UI out after the mouse or touch screen's been idle), see [state & config](docs/state-and-config.md) § "UI visibility & auto-hide", `useFullscreenActive()` (whether the page is fullscreen, read from the browser and never kept in a store, see [state & config](docs/state-and-config.md) § "Fullscreen"), `useCustomLoop()` (looping part of a slide's video: a marker, or a stretch set by hand, see [video player](docs/video-player.md) § "Looping part of a video"), `useVideoZoom()` (the zoom level a slide shows its video at, see [video player](docs/video-player.md) § "Zoom"), `useMorphTransition()` (animate a change to what's shown, each `data-morph-key` element sliding and morphing into its counterpart: used for the scene info panel's editor), `useHoverTooltip()` (a tooltip saying what something is while a mouse or pen rests on it, never for touch: see [action buttons](docs/action-buttons.md) § "Tooltips")

### Component Hierarchy

```
App.tsx (main entry point)
├── IntlProvider (i18n)
├── ConfigurationProvider (Stash config)
├── ErrorBoundary
├── FeedbackOverlay (transient notifications/feedback)
└── FeedPage (main feed view)
    ├── FeedOverview (the handle on the edge, and its columns and grid in a ThumbnailPanel, with a ThumbnailPanelHeader and ThumbnailPanelTab)
    └── VideoScroller (virtualizer for scrolling list)
        ├── ScenePlayer / MarkerPlayer (video playback)
        ├── OverflowIndicators
        ├── TagsDisplay
        ├── HoldList / JumpList (jumps and skim rates, over the video while it's held or a key is)
        ├── ActionButtonStack (customizable action buttons; their side panels are PopoverPanels)
        └── Controls (playback controls, scrubber, etc.)

Settings & UI Overlays:
├── SettingsPanel (a SideDrawer showing one section from SETTINGS_SECTIONS, chosen with SettingsSectionPicker at its top)
│   ├── ChannelFilterEditor (in place of the sections: a channel's filter in FilterEditor, every field on a line, Stash's editors for their values, bar tags' TagsEditor)
│   └── ItemListEditor (in place of the sections: a list of scenes or markers, as rows or a grid, reordered, added to and removed from)
├── CommandPalette (generic palette: text search with results, or custom input like ShortcutRecorder's keys typed)
├── AddChannelDialog (the channel settings' "Add channel": a new filter, a new list of scenes or markers, or a filter to watch for now or add as a channel)
├── SearchPalette (the search: suggests channels, other filters, performers, tags, studios and scenes in one ranked list, shown in a temporary channel)
├── GuideOverlay (help, shown around the scaled-down app: pages of notes about what's on it, with gestures demonstrated)
│   └── KeyboardShortcutsList (its Shortcuts page: every shortcut with the user's own keys)
├── EditTagsContents (tag editing interface)
├── SceneInfo (scene metadata panel, user-customisable layout)
│   ├── LineLayoutEditor (its edit mode: dragging fields about on lines)
│   └── TagPopover / PerformerPopover / StudioPopover (an entity's card and buttons, built on EntityPopover)
```

### GraphQL Integration

- **Client:** Apollo Client 3.x with subscriptions support via graphql-ws
- **Schema:** Generated TypeScript types from Stash GraphQL schema
- **Several Stash versions:** stash-ui is built from Stash's develop branch, but the plugin supports the two latest Stash releases (and develop, best-effort), all in `packages/stash-ui/stash-versions.json`. A link adapts every operation to the connected server's schema, leaving out what it lacks; the tests run against each version ([Stash compatibility](docs/stash-compatibility.md))
- **Customization:** Small wrapper around Apollo to:
  - Add Stash origin detection
  - Modify request headers for dev proxy
  - Add WebSocket subscription support
  - Optimize field selection for TV format

---

## Code Organization & Conventions

### File Structure Best Practices

- **Components:** one per folder in `src/shared/components/<Name>/` (usually `index.tsx`), styles colocated next to it
- **Styles:** plain global stylesheets applied with `classnames` (`cx(...)`) — not CSS modules; Bootstrap 4 + custom CSS
- **Look & feel:** match Stash's UI. Build UI from the same components Stash uses (react-bootstrap's `Button`, `Badge`, `Form`… or Stash's own components via `stash-ui/wrappers/`), or at least the same style (e.g. Stash's classes like `.tag-item`), rather than custom-styled lookalikes
- **Minimum font size:** no text smaller than the equivalent of 14px, unless there's a specific reason for it to be, given in a comment beside it. ⚠️ That's `1rem`, not `0.875rem`: the page's root font size is 14px (Stash's), not 16px. So anything under `1rem`, or under `1em` in text of the usual size, is too small, (Bootstrap's `small`, `btn-sm`… are raised to it in `globals.scss`). Smaller on purpose: tags, which look as Stash's do (12px), and the gamepad diagram's labels in the settings. Icons don't count
- **Search boxes:** use `SearchInput` (`src/shared/components/SearchInput`: a search icon, and a clear button once something's typed) rather than building one
- **Icons:** `react-bootstrap-icons` and FontAwesome are both fine, as they look alike. Where an icon matches one in Stash, use the one Stash does (FontAwesome)
- **Types:** all Stash API types come from `stash-ui/dist/src/core/generated-graphql`
- **Constants:** centralized in `src/base/constants/index.ts`

### Naming Conventions

- **Store methods:** every Zustand store exposes the same typed `set` / `get` / `setToDefault` / `getDefault` API
- **CSS classes:** component root in PascalCase (`VideoScroller`, `MediaSlide`), sub-elements and modifiers in kebab-case (`hide-controls`, `current-video`, `left-handed`)

### TypeScript Patterns

`MediaItem` is a discriminated union (`entityType: "scene" | "marker"`) — narrow it with a type predicate before accessing `entity` (example in [media loading](docs/media-loading.md)).

---

## Notable Features

- **Channels**: a user-curated, reorderable list of what the feed shows (every scene/marker, a saved Stash filter, or a list of particular scenes or markers, added from the "Add channel" dialog; a marker channel can have a scene filter too, showing only the markers in its scenes), each in its filter's (or list's) order (an "All scenes" channel is shuffled unless it's given an order of its own), followed by temporary channels, never saved (kept in memory), which everything shown that isn't a saved channel goes through, listed under "Temporary Channels" with a + to save each. A channel's filter can be edited, previewed in the feed beside the settings while it is, unsaved until it's saved to Stash, over its filter or as a new one; a list is edited in a list editor, its changes saved as they're made ([channels](docs/channels.md))
- **Search** — the `search` button or `/` opens a palette suggesting a search for what's typed and the channels, filters that aren't channels yet, performers, tags, studios and scenes it matches, in one list with the best matches first; picking one shows it in a temporary channel. Until something's typed it lists the last things picked, kept in Stash ([search](docs/search.md))
- **Feed of scenes/markers**, loading the pages around wherever it is, so it can jump anywhere in a channel ([media loading](docs/media-loading.md))
- **Feed overview** — a handle on the screen's edge shows where the feed is, in place of the browser's scroll bar (which is hidden). Dragging it jumps through the channel; pulling it into the screen pulls out columns of thumbnails, then a grid ([thumbnail panels](docs/thumbnail-panels.md))
- **Timeline frames** — dragging up while scrubbing the progress bar raises a strip of frames from the video (its sprite), then rows of them, then a grid, in the same panel as the feed overview's; moving the video while they're open pins where it was on the progress bar, to go back to ([thumbnail panels](docs/thumbnail-panels.md) § "Timeline frames")
- **Video player** built on Stash's ScenePlayer/Video.js — requires many workarounds; see [video player](docs/video-player.md) before touching playback
- **Zoom** — five levels from the video's actual size to covering the player, chosen from the `zoom` button's panel; each video uses the nearest level it offers to the one saved ([video player](docs/video-player.md) § "Zoom")
- **Looping part of a video** — holding the `loop` button offers the markers playing at that point to loop, or a stretch between two pins dragged along the progress bar ([video player](docs/video-player.md) § "Looping part of a video")
- **Casting** — the `cast` button plays the video on an AirPlay device or a Chromecast, shown only when there's a way to. A Chromecast follows the feed ([video player](docs/video-player.md) § "Casting")
- **Playing on from a marker** — a marker's slide names the scene it's from under the progress bar, with a button to carry on into the whole scene and back ([video player](docs/video-player.md) § "Playing on into the whole scene")
- **Gestures** — tap the video to play/pause and skip, or hold it for a list of speeds, played to the right and rewound at to the left, which can be changed to jumps (`useGestureControls()`); see [video player](docs/video-player.md) § "Gestures"
- **Jump and skim lists** — the same jumps and rates on a keyboard or gamepad, in a list while Shift (or Shift and Ctrl) is held, or kept open by double tapping Shift, and a list of speeds while holding ← or → (`useShortcutSeeking()`); see [video player](docs/video-player.md) § "The jump and skim lists"
- **Custom media modifier functions** — user-defined JS (stored as a string, parsed via `getFunctionFromString()`) applied to the media list before display
- **Keyboard shortcuts** — user-configurable (Settings → Keyboard Shortcuts), each a single key or a sequence of keys (`g i`). Every shortcut is an action in `SHORTCUT_ACTIONS` (`src/features/input/shortcut-actions/`), shared with gamepads. Listeners use `onShortcut()` and `trigger.match()`, never their own keydown listeners or `event.key`, so every shortcut works from a gamepad too. ⚠️ Adding a shortcut, or changing what one does, must also update the help rows in `src/features/input/KeyboardShortcutsList/help-text.tsx` (see [keyboard shortcuts](docs/keyboard-shortcuts.md))
- **New version notice** — when the app is brought back to the foreground it checks the version installed in Stash and offers to reload into it, since iOS home-screen apps otherwise keep running a cached build ([app updates](docs/app-updates.md))
- **Guide** — scales the whole app down, still working, with notes around it that follow what's opened in it, demonstrates the gestures with the app's own UI, and lists the keyboard shortcuts. `?` opens it ([guide](docs/guide.md))
- **UI auto-hide** — with a mouse or a touch screen, the current slide's UI (and the cursor) fades out after a few seconds idle and comes back on any interaction, as well as hiding on the `ui-visibility` button ([state & config](docs/state-and-config.md) § "UI visibility & auto-hide")
- **Gamepad/controller support** — presets or a custom mapping of any shortcut action to each control, seeking with the sticks and triggers at a speed set by how far they're pushed, a stick or the d-pad used as a whole for playback rates (by a stick's angle) or jumping, and a settings section shown while one's connected ([gamepad](docs/gamepad.md)). **CRT TV effect** (CSS/shader-based, configurable strength), **viewport rotation** (`useViewportRotate()`, turning the whole page either way, see [state & config](docs/state-and-config.md) § "Viewport rotation")

---

## Reusability & Code Sharing

- Use the wrapper in `stash-ui/wrappers/` for a Stash component that has one, and add one for a component that needs changing or its styles loading. Anything else (types, hooks, utilities, components used as they are) can come from `stash-ui/dist/`. Never copy Stash's code into tv-ui. Wrappers vs patches and integration steps: [stash-ui package](docs/stash-ui-package.md)
- When code is needed in multiple places, refactor it into something shareable rather than copying: utilities → `helpers/`, hooks → `hooks/`, UI → `components/`

---

## Environment Variables & Configuration

### Development Configuration (`packages/tv-ui/.env`)

```
STASH_ADDRESS=http://localhost:9999        # Stash server URL
DEV_PORT=8888                              # Dev server port
DEV_HOST=0.0.0.0                          # Dev server host
DEV_ALLOWED_HOSTS=true                    # Accept connections from any host
STASH_PROXY=true                          # Proxy Stash API through dev server
STASH_PROXY_HEADERS="Authorization: ..."  # Headers for proxying
VITE_DEBUG=true                           # Enable extra debug logging
```

### Build-Time Variables

- `VITE_STASH_TV_VERSION` - Set from package.json version
- `VITE_APP_PLATFORM_URL` - Stash server address for API calls

---

## Testing & Quality Assurance

Full testing reference — tiers, commands, standards, and gotchas: [testing](docs/testing.md), and the doc for the tier you're working in ([unit & integration](docs/testing-unit-integration.md), [E2E](docs/testing-e2e.md), [mock-stash](docs/testing-mock-stash.md)). Read them before writing or modifying any test.

- The full suite is slow: while working, run only the tests covering your change (found by the doc they cite, `grep -rl '@see docs/<topic>.md' test`, or by name), against one Stash version, and the full suite once at the end. How: [testing](docs/testing.md) § "Running only what's relevant"

- Tests that verify documented behavior should cite the relevant doc with `@see docs/<file>.md § "<heading>"` so the requirement and the explanation stay aligned. And if it's not mentioned in the docs but seems valuable to mention you should take
  that as a signal that the docs should be updated to cover that.

### Current Status

- **Linting & formatting:** `yarn lint` and `yarn format` (Biome). CI checks both. See [linting](docs/linting.md)
- **Testing:** Vitest suites in `packages/tv-ui` (unit + integration, jsdom), `packages/mock-stash` (meta + Docker conformance), `packages/tv-plugin` (unit), `packages/website` (unit) and `packages/repo` (docs and CI validation), plus Playwright suites for tv-ui (E2E), the website's built demo (`yarn website:test:e2e`) and the built plugin in a real Stash (`yarn test:real-stash`). Run the Vitest suites with `yarn test` at the root; the integration, conformance, plugin and E2E tests run once per Stash version.
- **Type Checking:** `yarn typecheck` from the repo root checks every package (a bare `tsc` covers only one tsconfig). Running tests doesn't typecheck them (the only git hook checks commit messages; vitest strips types). See [testing](docs/testing.md) § "Gotchas".

---

## Deployment & Release

Conventional Commits (Commitlint-enforced); Semantic Release automates versioning on merge to `main` (stable) and `develop` (pre-releases), and has the `secondfolder/stash-plugins` repo offer the release in its matching channel. Release rules and flow: [release process](docs/release-process.md). The website is deployed to Cloudflare from `main` on every push, and each pull request gets a preview once someone approves it ([website](docs/website.md) § "Deploying")

- **GitHub Actions in `.github/`:** official `actions/*` use their latest major tag (`actions/checkout@v7`); third-party actions are pinned to a full commit SHA, with a comment giving its version and the date of that commit (`uses: pnpm/action-setup@<sha> # v6.1.1, updated 2026-11-03`)
- ⚠️ **Workflows on `workflow_run` or `pull_request_target` (`website-preview.yml`) run with secrets for forks' pull requests too:** never check out or run the pull request's code in them, and pass values it controls (branch name, title) to scripts only through `env:`, never `${{ }}` in `run:`

---

## Important Notes & Gotchas

### 1. Stash Compatibility

⚠️ **React must match the Stash frontend stash-ui is built from** (React 18 since Stash v0.32.0). Upgrade it only along with the pinned Stash version. The plugin's injected UI in `tv-plugin/main.tsx` renders with Stash's own React, whatever its version; the app is a page of its own with its own React ([Stash compatibility](docs/stash-compatibility.md) § "React").

⚠️ **Apollo Client version matters** - Stash uses specific version. Upgrading may break GraphQL functionality.

### 2. Environment Setup

⚠️ **STASH_ADDRESS must be set before running dev server.** Without it, API calls will fail.

### 3. Plugin Initialization

⚠️ **Plugin runs in Stash's iframe context.** Access to Stash APIs via `window.PluginApi`. Some browser features may be restricted.

⚠️ **`packages/tv-plugin/main.tsx` runs in every Stash page, so import only side-effect-free modules from tv-ui** (e.g. `src/base/constants`, types). Everything it imports is bundled into the plugin. Importing the tvConfig store once pulled in the store, Apollo and a second copy of Stash's `StashService`, and started them up inside Stash's own UI. Use `PluginApi` for Stash's client and components. A tv-plugin test fails if the store or `StashService` gets loaded.

⚠️ **After changing Stash's config, evict its cached `Configuration` query** (`PluginApi.utils.StashService.evictQueries`, as `evictConfiguration()` in `main.tsx` does), as Stash's own settings do. Otherwise what shows it, like the nav bar, keeps the old config until the page reloads: the TV link the plugin adds on its first run didn't appear until then.

⚠️ **A `PluginApi.patch.instead` must return a single element, never an array** — wrap several in a Fragment (its type in `packages/tv-ui/types/stashPlugin.d.ts` rules arrays out). Stash hands the result to `after` patches as `args.concat(result)`, which spreads an array, so another plugin's after patch reading its last argument gets only the last element (role-tagger's on `ScenePage` dropped the whole scene page this way).

⚠️ **Stash runs the plugin's script again in a page that's already running** (it re-fetches its plugins after a scan finishes, as it resets its Apollo store), so everything `packages/tv-plugin/main.tsx` does at load must be safe to run twice. Its patches are registered only the first time (`isFirstScriptRun`, a flag on `window`): registered again, each is applied on top of the first, and every component rendered twice. Two copies of the scene page's queue button each moved their container first in the controls whenever the other had moved it, an endless loop of DOM changes that froze the tab and used gigabytes of memory. `useContainerIn()` also leaves a container of the same class already in its place alone. See [channels](docs/channels.md) § "Opening Stash's queue".

⚠️ **In a `PluginApi.patch.instead`, take `Original` with `originalFrom(args)`, never as the third parameter.** Stash passes it after the component's arguments, and another plugin's `before` patch can change how many of those there are. AI Overhaul's on `MainNavBar.MenuItems` returns only the props, so a fixed `(props, _, Original)` got `undefined` and blanked all of Stash's UI (issue #9). Its type in `stashPlugin.d.ts` (`InsteadArgs`) only promises that `Original` is last.

### 4. Older iOS

⚠️ **Never give `<html>` size containment** (`container: … / size` or `container-type: size`). On iOS 17 and earlier it stops the page growing past the viewport, so the feed can't be scrolled and only the first video ever plays. It was there for one `@container viewport` query. Use a media query, or `html.viewport-sideways` for a viewport rotated a quarter turn (see [state & config](docs/state-and-config.md) § "Viewport rotation"), instead.

### 5. mock-stash in the browser

⚠️ **mock-stash's resolvers, store and fixture records run in the browser too** (the website's demo), so keep Node APIs (`fs`, `path`, `Buffer`) out of them: see [mock-stash tests](docs/testing-mock-stash.md) § "The browser entry".

### 6. Type Imports

⚠️ **Always import types from `stash-ui/dist/src/core/generated-graphql` for Stash API types.** Do not redefine or copy types.

### 7. Module Resolution

TypeScript configured to use `moduleResolution: bundler`. Paths like `stash-ui/dist/src/...` work because of workspace setup.

### 8. Version at Build Time

The plugin version is injected at build time via `VITE_STASH_TV_VERSION` environment variable. Always ensure `package.json` version is correct before building.

---

## Common Development Tasks

### Adding a New Component

1. Create in appropriate subdirectory under `src/shared/components/` (one component per folder, styles colocated)
2. Export from the component file
3. Update `AGENTS.md` and the relevant topic doc if the change affects anything documented — see [Maintaining This File](#maintaining-this-file)

---

## Performance

Where the perf-critical work lives:

- `VideoScroller` — virtualizes the feed with `@tanstack/react-virtual`; only visible slides render, and it lays out at most a window of 200 positions so a big channel isn't taller than browsers allow
- `useMediaItems` — on-demand pagination; slides read data with `useLiveMediaItem` (`useFragment`), so a cache update re-renders only the affected slide
- `useOverflowIndicators` — memoized text overflow detection
- Swipe gestures via `@use-gesture/react` (optimized for touch); resize/scroll handlers are throttled/debounced
- ⚠️ Every rendered slide has its own `CrtEffect`, so its per-frame animations (canvas noise, the glitch filter) run only while the effect is on or transitioning. They used to run with the effect off, repainting on every slide every frame

---

## Resources & References

- **Stash Main Repo:** https://github.com/stashapp/stash
- **Stash Forum:** https://discourse.stashapp.cc
- **Stash Reels (predecessor):** https://github.com/Valkyr-JS/StashReels
- **GraphQL Schema:** Generated and distributed with Stash
- **Plugin System Docs:** See Stash plugin documentation in main repo

---

## Summary of Key Principles

✅ **Always:**

- Prioritize code maintainability and clarity
- Refactor shared code instead of copying
- Use type-safe patterns (TypeScript, discriminated unions)
- Keep state mutations through typed setter methods
- Reuse Stash's components, through their wrapper where there is one
- Write conventional commit messages
- Run `yarn build` locally before pushing to main
- Update `AGENTS.md` and the `docs/` topic docs when you learn something new, spot an inconsistency, or change something documented

⚠️ **Ask first:**

- Upgrading dependencies — especially React or Apollo Client (they must match Stash's, see [Stash compatibility](docs/stash-compatibility.md))
- Changing release/versioning setup (`release.config.js`, versions in `package.json` / `source.yml` — releases are automated on merge to `main`)
- Modifying `packages/stash-ui/patches/` or re-running its extraction/build scripts
- Changing which config keys persist to localStorage vs Stash config (affects users' saved settings)
- Touching Apollo client cache policies (see [media loading](docs/media-loading.md) — history of race conditions)

🚫 **Never:**

- Copy code from Stash into tv-ui — reuse via wrappers
- Commit secrets or `.env` files
- Modify global state before `tvConfigLoaded` is true
- Add unreplaced `process.env` variables (the plugin build fails on them)
- Redefine Stash GraphQL types — import from `stash-ui/dist/src/core/generated-graphql`
- Move media pagination into Apollo cache merging

---

## Changes Checklist (Documentation & Tests)

- [ ] Documentation changes are in step with the code change, and incorrect statements in `docs/` were fixed.
- [ ] New concepts that readers would need explained are documented in the relevant doc, not only commented in code.
- [ ] Any new doc has a row in the Documentation table in this file.
- [ ] If a repo-wide convention or invariant changed, `AGENTS.md` reflects that change.
- [ ] Any plans you implemented placed under under `docs/historical-plans/`.
- [ ] Tests that verify documented behavior cite the relevant doc with `@see docs/<file>.md § "<heading>"`.
