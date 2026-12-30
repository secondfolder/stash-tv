# Architecture review

**Date:** 2026-12-29
**Reviewed at:** `8d03c1f96` (develop)
**Plan:** [2026-12-29-architecture-review-plan.md](2026-12-29-architecture-review-plan.md)
**Status:** complete. Decided on 2026-12-29, and carried on in the [refactor plan](2026-12-29-refactor-plan.md)

## 1. Summary

**The structure mostly still makes sense, and doesn't need a rewrite.** The feed's data model, the shared input layer, the line drawn around Stash's code and the test setup are all sound. Most of the odd-looking code is odd for a good reason: Stash, Video.js or iOS.

Four things haven't kept up with the app's growth:

1. **Saving settings isn't safe (C1).** If one request fails while the app starts, two presses of the down arrow replace every saved setting and channel with the defaults. I reproduced this in a browser. Two devices also overwrite each other's settings. This is the one urgent finding.
2. **Changing slide redraws far too much (A1).** One swipe causes about 8,000 component renders. A small trial brought that to about 900, with no visible change intended.
3. **`MediaSlide` has become the place everything goes (A2).** It's 992 lines, and the most changed file in the app.
4. **Choosing what the feed shows is tangled into React hooks (B2).** Thirteen callers each redo the same work.

There's also one very cheap win: laying out 200 feed positions instead of 2,000 cuts the layout work of a swipe in a big channel by about 80% (B1).

**What to do first:** C1, then the small measured fixes (A1, B1) and the confirmed bugs, then the lint rules that stop things slipping back (H3). The larger restructuring (A2, B2, C2) comes after, in small steps.

| ID  | Finding                                                         | Impact | Effort | Risk   |
| --- | --------------------------------------------------------------- | ------ | ------ | ------ |
| C1  | Saving settings can lose them                                   | High   | Medium | Medium |
| A1  | Slides subscribe to more than they use                          | High   | Low    | Low    |
| B1  | A big channel lays out 2,000 slots                              | High   | Low    | Low    |
| A2  | `MediaSlide` does too much, and the player has no clear owner   | High   | High   | Medium |
| B2  | What the feed shows is worked out inside hooks, once per caller | Medium | Medium | Medium |
| C2  | The config store mixes five jobs                                | Medium | Low    | Low    |
| S1  | Channel logic lives under `components/`                         | Medium | Low    | Low    |
| E1  | The two thumbnail panels each have their own drag code          | Medium | Medium | Medium |
| H1  | The app ships unminified, with a VR player it doesn't use       | Medium | Low    | Low    |
| H3  | Nothing enforces the conventions                                | Medium | Low    | Low    |
| G1  | stash-ui depends on tv-ui, and finds the player by CSS class    | Medium | Low    | Medium |
| H5  | Test set-up times out on a busy machine                         | Medium | Low    | Low    |
| H2  | Storybook is broken, but documented as working                  | Low    | Low    | Low    |
| H4  | `AGENTS.md` repeats the docs                                    | Low    | Low    | Low    |
| D1  | Keyboard seeking is one 534-line effect                         | Low    | Medium | Medium |
| D2  | The pie menu is kept for a developer option                     | Low    | Low    | Low    |
| F1  | Action button knowledge sits outside the button definitions     | Low    | Low    | Low    |
| H6  | Dead code, and unused, undeclared and overlapping libraries     | Low    | Low    | Low    |

Effort is the size of the change.

## 2. The architecture today

```mermaid
flowchart TB
  subgraph Stash
    API[GraphQL API]
    CFG[(Plugin config)]
  end
  subgraph clients[Three Apollo clients, each with its own cache]
    C1[App's client]
    C2[Config storage's client]
    C3[Stash's own client]
  end
  subgraph state[Zustand stores]
    TV[tvConfig: saved]
    GS[globalState: transient]
    MIS[mediaItemState: one per slide]
    FEED[feed list, inside useMediaItems]
    FILT[resolved filter, inside useMediaItemFilters]
  end
  API --> C1 & C3
  CFG <--> C2 <--> TV
  TV -->|active channel| FILT -->|filter| FEED
  FEED -->|item references| VS[VideoScroller]
  C1 -->|live item data| MS[MediaSlide, 3 rendered]
  VS --> MS --> SP[ScenePlayer: Stash's, wrapped] --> VJS[Video.js]
  MS --> MIS --> UI[Action buttons, info panel, panels]
  VJS -->|volume and rate events| TV
  IN[Shortcut actions: keyboard and gamepad] --> MS & VS
```

| Flow                   | What happens                                                                                                                       | Where it's fragile                                        |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Startup                | `tvConfig` loads from Stash, a channel is chosen and resolved to a filter, the first page loads, and the first slide plays         | A failed config load looks the same as a new user (C1)    |
| Changing channel       | The active channel (or a previewed draft) is resolved to a filter. A hash of it decides whether the feed resets                    | Each caller works out the filter and hash again (B2)      |
| Next slide             | `VideoScroller` moves `currentIndex`. Three slides are rendered, and all of them get the new index                                 | Every slide redraws many times (A1)                       |
| A seek                 | Touch goes through the gesture hooks, and keyboard and gamepad through shortcut actions. All end in `useSeeking()` or `useJumps()` | Sound. The keyboard's timing logic is hard to follow (D1) |
| A rating or tag change | The mutation updates Apollo's cache, and each slide's `useLiveMediaItem()` picks it up                                             | Sound                                                     |
| A setting change       | `tvConfig.set` rewrites the whole config in Stash. Another device sees it only when it next loads                                  | Whoever saves last wins, for every setting (C1)           |

**Size:** `tv-ui/src` has 319 modules in the import graph. `components/` has 26,800 lines, `hooks/` 7,000, `helpers/` 4,600 and `store/` 900.

**How far a feature reaches:** casting touched 15 files under `tv-ui/src`, touch auto-hide 10, and recent searches 7. Each new action button also needs registering in several places, and anything about playback tends to add to `MediaSlide`.

## 3. What works and should stay

- **The feed keeps references, and Apollo keeps the data.** Slides read their own item live, so a background update doesn't reset the feed. This replaced a design with race conditions.
- **Pagination outside Apollo's cache.** I found nothing to reopen this.
- **One layer of shortcut actions for keyboard and gamepad.** New actions work on both, and `useSeeking()`, `useJumps()` and the hold menu are cleanly separated.
- **Reusing Stash through wrappers and patches.** It's what makes Stash TV feel like Stash. The compatibility link keeps version differences in one place.
- **`mock-stash`, checked against a real Stash.** This is unusually strong protection for a refactor.
- **The `ScenePlayer` workarounds.** They're ugly, but documented, and each has a cause outside this repo.
- **Separate things that look alike:** the three draggable components, `EntityPopover` and `PopoverPanel`, and the gestures of the two panels. They differ for real reasons. Merging them would mean one component full of options.
- **The scene info field registry,** which is a good model for F1.
- **The guide pointing at the app by CSS selector.** It keeps the guide out of every component. The cost is that class names are a contract.
- **CI's version matrix and the website preview's security split.**

## 4. Findings

### C1. Saving settings can lose them

**Evidence.** All reproduced against mock-stash:

| Case                                                                   | Result                                                                                                                                  |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| The first `Configuration` request fails once at startup                | The app starts with defaults. In Chromium, pressing the down arrow twice, changing no setting, replaced all saved settings and channels |
| Another device changes the playback rate, then this one saves anything | The other device's change is undone                                                                                                     |
| Change the CRT effect, then the subtitle language                      | The CRT effect goes back in Stash. The next change to any other setting then loses the language                                         |
| An older save is delayed by 300 ms                                     | It lands last, so Stash keeps the older value                                                                                           |

It also writes far more than it needs to. A swipe saves the whole config twice and the mute key 11 times. Only one of those writes changes anything (the first, for mute).

**Why it matters.** The first case destroys a user's channels because of one dropped request, for example on a phone moving between networks. And since a swipe saves everything, just _watching_ on one device undoes changes made on another.

**Why it's like this.**

- Stash keeps a plugin's config as one object, and saving it replaces the lot. Any design has to read, change and write back.
- `stashConfigStorage.getItem` catches a failed load and returns nothing, which Zustand treats as a new user. The app does show an error when Stash's own configuration can't be loaded, but Stash TV's settings are loaded by a separate request, which that doesn't cover.
- The storage has an Apollo client of its own, so its cached copy of the config goes stale. `getApolloClient()` makes a new client on every call, though `AGENTS.md` calls it a singleton. The separate cache was once needed for pagination rules, since removed (`12d7f98e8`).
- `useStashTvConfig` writes the same config from another cache.
- Zustand's `persist` saves on every `set`, even when the value is the same. Each slide's player reports its volume and rate back to the store.

**Recommendation.** One module owns the plugin's config in Stash:

- It knows whether loading worked. After a failure the app still runs on defaults, but saves nothing until a retry succeeds.
- It saves only the settings that changed, onto a config read fresh from Stash.
- It sends one save at a time, in order.
- `tvConfig.set` does nothing when the value is unchanged.
- The subtitle language goes through it too.

**Alternatives.**

- _Only the guards:_ block saving after a failed load, and skip unchanged values. Small, and stops the data loss, but devices still overwrite each other.
- _A Stash config key per setting:_ clearer in Stash, but needs a migration, and saving still replaces the whole object.

**If left:** occasional, unexplained loss of settings. Even with the full fix, two devices saving in the same instant could still collide, as Stash has no way to update part of a config.

**Impact** high · **Effort** medium · **Risk** medium (an "ask first" area) · **Confidence** confirmed

### A1. Slides subscribe to more than they use

**Evidence.** Production build, three slides rendered:

|                              | Now         | Trial    |
| ---------------------------- | ----------- | -------- |
| Component renders, per swipe | 7,436–8,894 | 971–990  |
| Script time, per swipe       | 93–105 ms   | 46–47 ms |
| Component renders, mute key  | 1,882–2,247 | 94–99    |
| Config saves, per swipe      | 2           | 0        |
| Config saves, mute key       | 11          | 1        |

These were taken on a fast desktop, where no swipe caused a long task. A phone would feel it more, but I didn't measure one.

**Why it matters.** Most of the work is redrawing action buttons and info panel fields that haven't changed, including on slides that aren't visible.

**Why it's like this.** `useMediaItemState()` returns the whole per-slide store, though the docs say to always read stores with a selector. `useCustomLoop()` returns a new object on every render, which is copied into that store, so every reader redraws. `ActionButtonStack` and `SceneInfo` aren't memoised, and the CRT effect rebuilds its filter while it's off. Each was harmless when a slide was small.

**Recommendation.** What the trial did:

- `useMediaItemState` takes a selector.
- `useCustomLoop` returns a stable object.
- `ActionButtonStack`, `SceneInfo` and the CRT filter are memoised.
- `tvConfig.set` skips unchanged values.

The trial passed all 904 unit tests and the 77 integration tests nearest to it. The E2E tests haven't been run on it.

**If left:** it grows with every button and field added.

**Impact** high · **Effort** low · **Risk** low · **Confidence** confirmed by trial

### B1. A big channel lays out 2,000 slots

**Evidence.** With 3,000 items, `VideoScroller` renders 2,000 absolutely positioned elements, almost all empty. A swipe costs 512–555 ms of style and layout, against 95–110 ms in a small channel. With `FEED_WINDOW_SIZE` at 200 it's 101–126 ms.

**Why it's like this.** The window was added so the feed wouldn't be taller than browsers allow. 2,000 was picked to fit under that limit. Nothing else needs it to be so large.

**Recommendation.** Set it to 200. The window then moves more often: roughly every 50 slides when scrolling one way. That path exists and is tested with a window of 4, but it needs trying on a real iPhone, since moving it scrolls the page.

**Alternative.** Render only the slides themselves, with one spacer for the height. That's cleaner, but scroll snapping relies on the slots, so it's riskier for little extra gain.

**Impact** high for big channels · **Effort** low · **Risk** low · **Confidence** confirmed by trial in Chromium

### A2. `MediaSlide` does too much, and the player has no clear owner

**Evidence.** `MediaSlide/index.tsx` has 992 lines, 55 local imports and 52 commits in six months. It handles player events, start and end points, looping, playing markers, shortcuts, deleting, tag editing and layout. `playerRef` is used in 22 files, often alongside `playerReady`. `setMetadataLoaded` and `setTechElement` exist only to force a render when the player changes.

**Why it matters.** A ref doesn't tell anyone when it changes, so each new playback feature works out for itself when the player is ready. Changes also land in one file, where unrelated features can affect each other.

**Why it's like this.** Video.js lives outside React, and Stash's `ScenePlayer` creates and replaces the player itself. A ref was the simple answer for the first few features.

**Recommendation.** In small steps:

1. Move out the parts that stand alone: `usePlaybackRange` (start and end points), `usePlayerSettingsSync` (volume and rate), `PlayingMarkers` and `SlideShortcuts`.
2. Put the player in the per-slide store as state, read with `usePlayer()`: null until it's ready, and again once it's disposed. Move callers over gradually, then remove `playerReady` and the forced renders.

**Alternatives.**

| Design                                                                                      | For                                                           | Against                                                                                      |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Steps above                                                                                 | Each step can ship alone. Uses the store that's already there | Some state stays in `MediaSlide` for a while                                                 |
| A playback controller per slide, outside React, owning play, pause, seek, range and looping | One clear owner. Testable without a DOM                       | Large. It would duplicate state that Stash's `ScenePlayer` owns, and need more patches to it |
| Leave it                                                                                    | No risk                                                       | Every playback feature keeps paying for it                                                   |

The controller could still come later, and the steps lead towards it. I don't think it's worth it now.

**Impact** high · **Effort** high · **Risk** medium · **Confidence** the problem is confirmed. The design is by reading only, not trialled

### B2. What the feed shows is worked out inside hooks, once per caller

**Evidence.** `useMediaItemFilters.ts` (628 lines) holds a store, the startup choice, previews, loading and filter conversion. It's called in about 13 places and `useMediaItems()` in 5, and each call converts and hashes the filter and runs its own effects. The two files import each other, the only runtime import cycle in the app.

**Why it matters.** A hook that looks like a read also has side effects, so adding a caller can change behaviour. The hash comparison exists partly to stop callers resetting each other's feed.

**Why it's like this.** It began as a hook for one component. Channels, previews, temporary channels and resuming were added to it one at a time.

**Recommendation.** Resolve the channel to a filter once, in a plain module with a store: channel → filter → feed. Hooks then only read it with selectors. Break the cycle by moving the feed's position into the feed's own store module. Keep the feed's list and pagination as they are.

**Alternative.** Only break the cycle and split the file. Tidier, but the repeated work and side effects stay.

**Impact** medium · **Effort** medium · **Risk** medium (startup and previews have many cases, though they're well tested) · **Confidence** confirmed by reading

### C2. The config store mixes five jobs

**Evidence.** `tvConfig.ts` (439 lines) holds the settings' types, defaults, storage routing, ten versions of migrations, and a page reload for the render debugger. The typed `set`/`get` methods are written out three times, in `tvConfig`, `globalState` and `mediaItemState`. `globalState.ts` still imports persistence code it doesn't use.

**Recommendation.** Split it into `config/` (types and defaults, migrations, storage) with one shared helper for the typed methods. Import types from features with `import type`. Do it along with C1, which rewrites the storage part anyway. Keep every migration, as people update from old versions.

**Impact** medium · **Effort** low · **Risk** low (migrations are tested) · **Confidence** confirmed

### S1. Channel logic lives under `components/`

**Evidence.** `components/channels/` has seven files and no components. Stores and hooks import from it 15 times, more than from any other component folder. In all, 14 hook files and 2 store files import from `components/`. No helper does.

**Why it matters.** It hides one of the app's main ideas, and makes the layers look worse than they are: at runtime there's one cycle, of two files.

**Recommendation.** Move it to `src/channels/`, with the logic from B2. Otherwise keep today's folders, and lint one rule: `helpers` and `store` don't import from `components`, except types.

**Alternative.** Feature folders throughout (`features/playback`, `features/channels`…). It would suit the app, but it moves most of 319 files, breaks the paths tests and docs refer to, and conflicts with work in progress, for a gain that's mostly tidiness.

**Impact** medium · **Effort** low · **Risk** low · **Confidence** confirmed

### E1. The two thumbnail panels each have their own drag code

**Evidence.** `FeedOverview` (lines 267–342) and `TimelineFrames` (501–551) have separate copies of the same press, decide, pull and let-go sequence, and they've drifted apart. Both have the same bug (bug 6). `TimelineFrames` also mixes loading frames, the pull from the progress bar and Video.js scrubbing with its layout.

**Recommendation.** A shared `usePanelDrag()` beside `usePanelPull()`, with each panel keeping its own rules for which way is a pull. Then split `useTimelineFrames()` and `usePullFromProgressBar()` out of `TimelineFrames`. The shared `ThumbnailPanel` is drawn at the right line already.

**Impact** medium · **Effort** medium · **Risk** medium (touch behaviour is easy to break subtly) · **Confidence** confirmed by reading

### H1. The app ships unminified, with a VR player it doesn't use

**Evidence.**

|                                        | Unminified (now) | Minified  |
| -------------------------------------- | ---------------- | --------- |
| Size                                   | 11.19 MB         | 5.81 MB   |
| Gzipped                                | 2.12 MB          | 1.55 MB   |
| Time to the first video, CPU slowed 4× | 2.1–2.5 s        | 2.0–2.6 s |

So minifying saves about 0.57 MB of download, but not start-up time. Of the 13.0 MB of code before bundling, DASH playback is 2.31 MB and the VR player at least 1.63 MB. Stash TV turns the VR menu off.

**Why it's like this.** `minify: false` arrived with a change to build previews (`3f5fca242`), without a reason given. One real benefit is that errors users report show readable names.

**Recommendation.** Minify, and publish source maps so errors can still be read. Then replace the VR plugin with a stub at build time. Leave DASH, which Stash's streams can use. I didn't find a case for code splitting: it adds requests and complicates updates.

**If left:** a slower first load on a remote connection. Fine on a home network.

**Impact** medium · **Effort** low · **Risk** low (the website's build of the app is already minified and E2E tested) · **Confidence** confirmed

### H3. Nothing enforces the conventions

**Evidence.** There's no linter. A1 comes from breaking a rule the docs state. There are 222 lines with `useEffect(`, and some dependency lists leave things out on purpose while others do so by mistake (bugs 3 and 4).

**Recommendation.** A small ESLint set, with only rules that would have caught something found here:

- React's hook rules, with existing exceptions marked and explained
- No bare calls to a store hook
- The import rules in S1 and G1
- Type-only imports marked as such

No formatting rules.

**Impact** medium · **Effort** low, apart from sorting through the existing hook warnings · **Risk** low · **Confidence** likely. I haven't counted the warnings

### G1. stash-ui depends on tv-ui, and finds the player by CSS class

**Evidence.**

- The wrapper `RatingNumber.tsx` imports tv-ui's slider, so each package needs the other.
- The patch `scene-player-utils.ts` finds the current player by watching the page for `.VideoScroller` and `.current-video`. Renaming a class would quietly break Stash components that need the player.
- The rating shortcuts in `stash-tv.patch` and `wrappers/hooks/useTagsEdit.tsx` aren't used.
- The rule "wrappers only" is broken in harmless ways, such as Stash's `ErrorBoundary` and delete dialogs, which need no changes.

**Recommendation.** Move that wrapper's slider version into tv-ui. Have tv-ui tell the patch which player is current. Drop the unused parts. Change the rule to "use a wrapper where there is one, or where the component needs changing".

**Impact** medium · **Effort** low · **Risk** medium (patches are an "ask first" area) · **Confidence** confirmed

### H5. Test set-up times out on a busy machine

**Evidence.** With other sessions running tests (load 22–48 on 10 cores):

- Three of 46 integration files failed in the full run with "Hook timed out in 60000ms", skipping their 46 tests. All passed when run alone.
- `mock-stash`'s `meta.test.ts` failed at its 15-second limit, as its first run on a fresh checkout generates the demo media inside the hook. It passes in 2.8 s once the media exists.

**Recommendation.** Generate the media in a global set-up step rather than a hook. Find out what the integration hook waits on before raising its limit.

**Impact** medium · **Effort** low · **Risk** low · **Confidence** confirmed; the integration cause isn't known

### H2. Storybook is broken, but documented as working

**Evidence.** It has been broken since `6a7d16202` (2025-08-19). `README.md` says so, but `AGENTS.md` tells people to run it and add to it. Three stories are still valid and four aren't. It brings in about 14 development packages, including webpack.

**Recommendation.** Remove it. Nobody has missed it in 16 months, and the website's demo shows components in the real app. The alternative is to rebuild it on Vite, worth it only if you'd like to design components in isolation.

**Impact** low · **Effort** low · **Risk** low · **Confidence** confirmed

### H4. `AGENTS.md` repeats the docs

**Evidence.** It's 6,056 words, read in full in every session, and changed in 90 of the 362 commits since July. Its hook list, feature list and component tree mostly repeat the topic docs. It has also drifted: it says `getApolloClient()` is a singleton and that Storybook works.

**Recommendation.** Cut it by about half. Keep the commands, conventions, warnings and the table of docs, and move the rest into those docs.

**Impact** low · **Effort** low · **Risk** low · **Confidence** confirmed

### D1. Keyboard seeking is one 534-line effect

**Evidence.** `useShortcutSeeking.ts` is a single effect with about 15 variables tracking holds, double taps and open lists.

**Recommendation.** Pull the decisions out as a plain state machine that can be tested without a DOM, leaving the effect to connect it. Do it when this area next changes, not before: it works, and is well covered.

**Impact** low · **Effort** medium · **Risk** medium · **Confidence** confirmed by reading

### D2. The pie menu is kept for a developer option

**Evidence.** The hold list replaced the pie (`JumpMenu`). The pie's own code is about 700 lines over four files, plus its docs and tests, and changes to jumps have to keep both working.

**Recommendation.** Remove it, unless you still use it or mean to bring it back. Git keeps it either way.

**Impact** low · **Effort** low · **Risk** low · **Confidence** confirmed; it's a product decision

### F1. Action button knowledge sits outside the button definitions

**Evidence.** `action-button-config.ts` has a `switch` on button types with four type casts, and `ActionButtonSettings` checks for particular types in three places.

**Recommendation.** Let each definition carry its own default config, and whether it can be deleted or put in a folder. A small step that makes adding a button simpler.

**Impact** low · **Effort** low · **Risk** low · **Confidence** confirmed

### H6. Dead code, and unused, undeclared and overlapping libraries

- **Unused packages:** `@fortawesome/free-regular-svg-icons` and `bootstrap-icons`.
- **Used but not declared:** `video.js`, `@apollo/client`, `graphql`, `react-intl`, `formik`, `yup`, `react-select` and a few more. They work only because another package installs them.
- **Unused exports:** `getItemList`, `DEFAULT_FILTER`, `FALLBACK_FILTER`, `ITEMS_BEFORE_END_ON_FETCH`, `PLUGIN_CONFIG_PROPERTY`, `getSceneIdForVideoJsPlayer`, `isVideoZoomLevel`, `isRotation` and `globalStateStorageKey`.
- **Overlap:** `@react-spring/web` is used only by `SideDrawer`, and Framer Motion everywhere else. FontAwesome is still in 26 files.
- **Repeated:** the check for reduced motion is written by hand in 8 files.

**Recommendation.** Remove what's unused, and declare what's used at the versions already installed. Move `SideDrawer` to Framer Motion when fixing bug 4. Replace FontAwesome icons as files are touched, except where they're there to match Stash.

**Impact** low · **Effort** low · **Risk** low · **Confidence** confirmed

## 5. Target architecture

> **Decided (2026-12-29, Claude, from the user's answers):** feature folders throughout, rather than the option recommended below. Also different from the recommendations: an error if settings fail to load, the VR player stays (H1), and Biome rather than ESLint (H3). Added 2026-12-30: the app isn't minified, as Stash already gzips it (H1), and the code is formatted with Biome (H3). The [refactor plan](2026-12-29-refactor-plan.md) has the full list.

```mermaid
flowchart TB
  app[app and pages] --> comp[components]
  comp --> hooks
  comp --> chan
  hooks --> chan[channels: channel → filter]
  chan --> feed[feed: list and position]
  comp & hooks & chan & feed --> store[stores]
  store --> config[config: types, defaults, migrations]
  config --> sync[one owner of the config in Stash]
  feed & sync --> client[one Apollo client]
  comp & hooks & store --> help[helpers]
```

Imports only go down. Compared with today:

- One Apollo client besides Stash's own, and one place that saves the config.
- Channels and the feed are modules that hooks read from, not hooks that do the work.
- Each slide's store holds its player as state. `MediaSlide` puts the pieces together.
- Stores are always read through selectors, and lint checks it.

| Overall design                                | Verdict                                                                                                            |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **The above, in small steps**                 | Recommended. It fixes what the findings show to be costly, and each step can be released                           |
| **Feature folders and a playback controller** | Neater in the end, but most of the cost is moving code that works                                                  |
| **Only fix the bugs, C1, A1 and B1**          | Reasonable if you'd rather build features. It gets most of what users would notice, but playback changes stay hard |

## 6. Bugs found

| #   | Bug                                                                                                                        | Where                                                  | Checked    |
| --- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ---------- |
| 1   | Settings and channels can be replaced by defaults, or by another device's older copy                                       | C1                                                     | Reproduced |
| 2   | Typing 11 as a rating gives 110. Also a leftover `console.log` on every change                                             | `stash-ui/wrappers/components/shared/RatingNumber.tsx` | By reading |
| 3   | Tapping the settings title five times stops working once a channel's editor has been opened, until the settings are closed | `SettingsPanel/index.tsx:51`                           | By reading |
| 4   | Clicking the settings' backdrop uses whether it could be closed when the drawer first opened, not now                      | `SideDrawer/index.tsx`, `onOverlayClick`               | By reading |
| 5   | Pinning the last unpinned action button unpins all of them                                                                 | `ActionButtonSettings`, `indexOfFirstNonPinned`        | By reading |
| 6   | Pressing a thumbnail panel while it's settling, without dragging, leaves it stuck between levels                           | `FeedOverview:269`, `TimelineFrames:367`               | By reading |
| 7   | If a video's frames fail to load with a server error, it's treated as having none until the page reloads                   | `TimelineFrames`, `loadFrames`                         | By reading |
| 8   | "Reset all Stash TV settings" in Stash says it's done before it is, and even if it fails                                   | `tv-plugin/main.tsx`, `updateTvConfig`                 | By reading |

Each fix should start with a failing test.

## 7. What became of each lead

| Lead                                     | Answer                                                                                                                                                                                                        |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1 `MediaSlide` does too much            | Yes: A2                                                                                                                                                                                                       |
| L2 The player has no clear owner         | Yes: A2                                                                                                                                                                                                       |
| L3 The feed's source logic is spread out | Yes: B2                                                                                                                                                                                                       |
| L4 Folders don't match layers            | Only really for channels: S1                                                                                                                                                                                  |
| L5 Import cycles                         | **Mostly wrong.** The 51-module cycle counted imports used only for types. At runtime there's one, of two files (B2). Counting types it's 70 modules, which can slow or confuse type checking but not the app |
| L6 The config store                      | Yes, and worse than expected: C1, C2                                                                                                                                                                          |
| L7 The two thumbnail panels              | The shared panel is right. The dragging isn't shared: E1                                                                                                                                                      |
| L8 Two hold menus                        | Your decision: D2                                                                                                                                                                                             |
| L9 Bundle size                           | Minify, and drop VR. It doesn't affect start-up time: H1                                                                                                                                                      |
| L10 Overlapping libraries                | One can go: H6                                                                                                                                                                                                |
| L11 The Stash boundary                   | Sound, with a few leaks. The rule needs rewording: G1                                                                                                                                                         |
| L12 Conventions nothing enforces         | A small lint set: H3                                                                                                                                                                                          |
| L13 Storybook                            | Broken. Remove it: H2                                                                                                                                                                                         |
| L14 Tests and docs                       | Tests protect behaviour and will survive a refactor, but rely on file paths and class names, so move files separately. `AGENTS.md` can be halved: H4                                                          |

## 8. Appendix

### Test baseline

| Suite                             | Result                                                                      |
| --------------------------------- | --------------------------------------------------------------------------- |
| `yarn typecheck`                  | Passes                                                                      |
| tv-ui unit                        | 904 pass                                                                    |
| tv-ui integration, latest release | 192 pass. The other 46 timed out in set-up, then passed when run alone (H5) |
| mock-stash                        | 62 pass, after a first run that timed out (H5)                              |
| tv-plugin, repo, website          | 35, 7 and 50 pass (2 of the website's skipped)                              |

### How it was measured

- A production build served locally against mock-stash, in Playwright's Chromium at 1280×720, with a script counting React's renders.
- The machine was busy throughout (load about 15–48 on 10 cores). Counts of renders and saves came out the same each run. Times are only a guide, so rely on the large differences.
- A1's and B1's trials were in a throwaway worktree. Nothing was changed in the repo.
- Imports were mapped with `dependency-cruiser`, and unused code found with `knip`.

### Not covered

- Real phones, Safari and iOS. Everything was measured in desktop Chromium.
- Not run: the E2E suites, integration tests on other Stash versions, the mock-stash conformance tests, and the plugin in a real Stash.
- Memory over a long session.
- Work done on `develop` after `8d03c1f96`, including uncommitted changes to the feed overview, `VideoScroller` and shortcuts. Line numbers may have moved.
