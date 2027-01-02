# Refactor plan

**Date:** 2026-12-29
**Based on:** the [architecture review](2026-12-29-architecture-review.md) (finding IDs below are its) and the user's decisions on it
**Checked against:** `76ef03087` (develop)
**Status:** complete (2026-12-30), on `refactor/architecture`, not merged

## Goal

Make Stash TV safe to save settings in, quicker to swipe through, and easier to add to, without changing how it looks or works except where a step says so.

## What was decided

| Question                      | Decision                                                                                                                                                                                                                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| How settings are saved        | One module owns the config in Stash                                                                                                                                                                                                                                             |
| When settings can't be loaded | Wait until they've loaded. If loading fails, show an error. Having none saved yet (a new user) isn't a failure                                                                                                                                                                  |
| How much to restructure       | Feature folders throughout                                                                                                                                                                                                                                                      |
| `MediaSlide`                  | Take parts out of it, then add `usePlayer()`                                                                                                                                                                                                                                    |
| The feed's window             | 200 positions. The feed's handle must still cover every item, and jumping anywhere must load the videos there                                                                                                                                                                   |
| Download size                 | Leave it. Stash already gzips the app, so minifying isn't worth it (decided 2026-12-30). The VR player stays, as VR support is coming back. _(2027-01-02, Claude, at the user's request: no longer so. VR was dropped entirely, and is left to plugins for Stash's own player)_ |
| Formatting                    | Format everything with Biome, using `.editorconfig` (decided 2026-12-30)                                                                                                                                                                                                        |
| The pie menu, Storybook       | Remove both                                                                                                                                                                                                                                                                     |
| Stash's patches               | Tell the patch which player is current                                                                                                                                                                                                                                          |
| Keyboard seeking              | Make it a state machine (decided 2026-12-30)                                                                                                                                                                                                                                    |
| Icons                         | FontAwesome and `react-bootstrap-icons` are both fine, so there's nothing to replace (decided 2026-12-30)                                                                                                                                                                       |
| Stopping to check             | Don't. Carry on to the end, noting each thing that would have been checked under "To check with the user" (decided 2026-12-30)                                                                                                                                                  |
| Everything else               | Included, with Biome rather than ESLint                                                                                                                                                                                                                                         |

## Target structure

```
packages/tv-ui/src/
  app/             App, the feed page, VideoScroller and MediaSlide: what puts the features together
  features/
    channels/      channel config, lists, drafts, choosing a filter, FilterEditor, channel settings
    feed/          the feed's list and position, live items, feed overview
    playback/      ScenePlayer, seeking, jumps, looping, zoom, casting, timeline frames
    scene-info/    the info panel and entity popovers
    action-buttons/
    input/         shortcut actions, keyboard, gamepad, and their settings
    search/
    guide/
    settings/      the panel, its section picker, and sections no feature owns
  config/          settings' types, defaults, migrations, and saving them
  shared/          components, hooks and helpers used by several features
  base/            constants, logging, transient global state, the Apollo client
```

**What may import what:** `app` → `features` → `shared` → `config` → `base`. Only downwards.

- A feature may import another feature, as long as no two import each other.
- A setting's type and default live in `config/` if the config needs them, even when one feature uses them. Today these are the info panel's default layout, the zoom levels and the gamepad presets.

I tried this layout against the real imports. After placing a few files by what uses them, three pairs still import each other:

| Pair                                       | Settled by         |
| ------------------------------------------ | ------------------ |
| `channels` ↔ `feed`                        | Step 10            |
| `config` ↔ `shared`                        | `base/`, in step 9 |
| `guide` ↔ `playback` (one import each way) | Step 17            |

The `action-buttons` and `settings` folders each hold a registry that imports from many features. That's fine while no feature imports the registry back.

## Rules for every step

- Each step is its own branch and leaves `develop` releasable. Nothing waits on a long-lived branch.
- **A commit that moves files changes nothing but paths.** Use `git mv` so history follows.
- A change in behaviour gets its own step or commit, and says so.
- A bug fix starts with a failing test.
- The docs a step makes wrong are fixed in that step.
- Run the tests nearest the change while working, and the full suites before merging. Always use the package's scripts (`yarn test`): calling `vitest` directly misses a Node flag the tests need.
- Check for other sessions' work in the same files before a step that moves them.

🔒 marks a step in an "ask first" area of `AGENTS.md`. The decisions above cover it, except where it says to ask.

## Order

| Step                                      | What                                                       | Settles                 | Risk   |
| ----------------------------------------- | ---------------------------------------------------------- | ----------------------- | ------ |
| **A. Fix what users can hit**             |                                                            |                         |        |
| 1                                         | Never save over settings that didn't load 🔒               | C1 (part), bug 1 (part) | Low    |
| 2                                         | Fix the smaller bugs                                       | Bugs 2–5, 7 and 8       | Low    |
| 3                                         | Redraw only what changed                                   | A1                      | Low    |
| 4                                         | A feed window of 200                                       | B1                      | Low    |
| **B. Clear the ground**                   |                                                            |                         |        |
| 5                                         | Remove the pie, Storybook and dead code                    | D2, H2, H6              | Low    |
| 6                                         | Fix the test set-up timeouts                               | H5                      | Low    |
| 7                                         | Add Biome                                                  | H3                      | Low    |
| 8                                         | Format the code with Biome                                 | H3                      | Low    |
| **C. Restructure, one feature at a time** |                                                            |                         |        |
| 9                                         | `base/` and `config/`, with one owner for saving 🔒        | C1, C2, bug 1           | Medium |
| 10                                        | `channels/` and `feed/`                                    | B2, S1                  | Medium |
| 11                                        | Take parts out of `MediaSlide`                             | A2 (part)               | Medium |
| 12                                        | `usePlayer()`                                              | A2                      | Medium |
| 13                                        | Tell Stash's patch the current player 🔒                   | G1                      | Medium |
| 14                                        | Share the panels' drag code                                | E1, bug 6               | Medium |
| 15                                        | Keyboard seeking as a state machine, then move `playback/` | D1, S1                  | Medium |
| 16                                        | Action button definitions, then move `action-buttons/`     | F1                      | Low    |
| 17                                        | Move the remaining features                                | S1                      | Low    |
| **D. Keep it that way**                   |                                                            |                         |        |
| 18                                        | Enforce the import rules                                   | S1, H3                  | Low    |
| 19                                        | Halve `AGENTS.md`                                          | H4                      | Low    |

Steps 1–8 don't depend on each other, apart from step 3 being easier after 1, and 8 needing 7. Do 8 before part C, so files are formatted before they move. In part C, 9 comes first, then 10. 11–15 go in order, and 16 can go any time after 9. You can stop after any step.

## Steps

### 1. Never save over settings that didn't load 🔒

**The most urgent step.** Today one failed request at startup leads to every setting and channel being replaced with defaults.

- **Changes** (`store/tvConfig.ts`, `helpers/stash-config-storage.ts`, `App.tsx`):
  - Loading has three outcomes: loaded, nothing saved yet, or failed. Failed covers a failed request, saved settings that can't be read, and a migration that throws.
  - Nothing shows until it's known, as now.
  - If it failed, show the "Error loading configuration" screen the app already has, with a Retry button. That screen only covers Stash's own configuration today, not the separate request for Stash TV's settings.
  - If the settings loaded but can't be read, retrying won't help, so the error also says they can be reset from Stash's plugin settings.
  - `set` does nothing when the value hasn't changed.
- **Must not change:** a new user still gets the defaults and the guide.
- **Tests first:** the request failing; unreadable settings; a migration throwing; no saved settings; then in each failure, that nothing is sent to Stash. An E2E test that fails the request, swipes, and finds the settings untouched.
- **Done when:** those pass, and a swipe saves nothing (it's 2 saves now, and 11 for the mute key).
- **Docs:** [state & config](../state-and-config.md) § "The `tvConfigLoaded` Guard", which says the config falls back to defaults.
- **To undo:** revert. The saved format doesn't change.

### 2. Fix the smaller bugs

One commit each, with a failing test first. They were found by reading, so if a test won't fail, record that and drop it.

| Bug                                                     | Fix                                                                        |
| ------------------------------------------------------- | -------------------------------------------------------------------------- |
| 2. A rating of 11 becomes 110                           | Treat 11 as the numbers above it are treated, and remove the `console.log` |
| 3. The five taps for developer options stop working     | Use a click handler on the title, not a listener added once                |
| 4. The settings' backdrop uses an old "can close" value | Include it in the callback's dependencies                                  |
| 5. Pinning the last unpinned button unpins them all     | Handle there being no unpinned button                                      |
| 7. Frames that failed to load count as none             | Don't cache a server error. Keep caching a 404, which means there are none |
| 8. "Reset" in Stash's plugin settings finishes early    | Return the promises, and show an error if it fails                         |

Bug 6 is in step 14, as the same code is replaced there.

### 3. Redraw only what changed

- **Changes:**
  - `useMediaItemState` takes a selector, and all its callers use one.
  - `useCustomLoop` returns the same object until something in it changes.
  - `ActionButtonStack`, `SceneInfo` and the CRT effect's filter are memoised.
- **Must not change:** anything visible. Watch for something that no longer updates: the o-counter, an open folder, looping, zoom, and buttons while timeline frames are open.
- **Tests:** the existing action button, info panel and timeline frames suites, plus the E2E suite, which the trial didn't run. Add a test that a swipe stays under a set number of slide child renders.
- **Done when:** a swipe is around 1,000 component renders (about 8,000 now).

### 4. A feed window of 200

- **Changes:** `FEED_WINDOW_SIZE` in `helpers/feed-window.ts`.
- **Must not change:** the feed's handle covers every item in the channel, and jumping anywhere loads the videos there. Neither depends on the window: the handle is sized and placed from the channel's full length, and a jump outside the window moves it. The browser's own scroll bar, which would show only the window, is hidden.
- **Tests:** in a channel of several thousand, jump to the middle and the end with the handle, and with Home and End, and check the right video plays. Swipe past the window's edge in both directions.
- ⚠️ **Try it on a real iPhone before merging.** The window now moves about every 50 swipes rather than rarely, and each move scrolls the page. If a jump shows, try 500.
- **Docs:** [media loading](../media-loading.md) § "The feed's window".

### 5. Remove the pie, Storybook and dead code

Three separate commits:

1. **The pie:** `JumpMenu`, `useJumpMenu`, `jump-menu-geometry`, `useStickJumpMenu`, its developer option, tests and docs. Keep what the hold list shares with it (`hold-menu.ts`, parts of `jumpMenuState`). Drop the saved option with a migration.
2. **Storybook:** the stories, their packages and scripts, and its mentions in `README.md` and `AGENTS.md`.
3. **Dead code:** the unused exports and packages in H6, and `globalState`'s leftover imports. One shared check for reduced motion.

🔒 Declaring the packages used but not listed (H6) must keep the exact versions installed now, Stash's versions of React and Apollo included. Check `yarn.lock` resolves nothing new.

### 6. Fix the test set-up timeouts

- **Changes:** generate `mock-stash`'s demo media in Vitest's global set-up, not a hook with a 15-second limit. For the integration tests, find what the 60-second hook in `harness.tsx` waits on before changing any limit.
- **Done when:** both suites pass on a fresh checkout while the Mac is busy.

### 7. Add Biome

Linting only here: its formatter stays off until step 8, so fixes to the code aren't mixed with formatting. It runs in CI and as `yarn lint`. I tried these on a copy of the code:

| Rule                                                     | Reports now                                                          | Plan                                                                                                                                |
| -------------------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Reading a store without a selector (a small custom rule) | 10                                                                   | On from the start. Step 3 fixes them                                                                                                |
| `useImportType`                                          | 302                                                                  | Fix automatically, then on                                                                                                          |
| `noUnusedImports`                                        | 98                                                                   | Fix automatically, then on                                                                                                          |
| `noImportCycles`                                         | 131, but **2** once type imports are marked                          | On, with an exception for `useMediaItems` ↔ `useMediaItemFilters` until step 10                                                     |
| `useHookAtTopLevel`                                      | 23                                                                   | Go through them. Several are hooks called only if a slide's store exists, which a hook returning null outside a slide would replace |
| `useExhaustiveDependencies`                              | 354, or 288 once told that `useLatest` and `useGetterRef` are stable | On for new files. Fix a feature's warnings as it's restructured                                                                     |
| `noUndeclaredDependencies`                               | not counted                                                          | On after step 5                                                                                                                     |

⚠️ **Don't fix dependency warnings automatically.** Some lists leave things out on purpose, and adding them can restart an effect, such as one that sets up the player. Each is either fixed by hand or gets an ignore comment with its reason.

### 8. Format the code with Biome

- **Changes:**
  - Turn on Biome's formatter with `useEditorconfig`, so indentation and line endings come from `.editorconfig`, and other tools and editors follow the same rules.
  - Set `lineWidth` to 120 in `biome.json`. ⚠️ Biome 2.6.12 ignores `max_line_length` in `.editorconfig`, so it can't go there.
  - Add `yarn format`, and have CI fail on unformatted code.
  - Leave out `packages/stash-ui/stash`, `packages/stash-ui/patches`, and anything generated or built.
- **Why 120:** it's nearest to how the code is written now. On a copy, it changed 574 files (26,000 lines added, 19,000 removed). A width of 80, Biome's default, changed 640 (50,000 and 23,000).
- **One commit with only the formatter's output,** apart from the one with its configuration. List it in `.git-blame-ignore-revs`, so blame skips it.
- **Run it until nothing changes:** at a width of 80, a second pass changed 7 more files.
- **Pick the moment:** it conflicts with any unmerged branch, so merge or finish those first. An open branch can be brought across by formatting it too before merging.
- **Not covered:** Markdown and YAML.
- **Tests:** typecheck, a build, and the full suites.
- **Done when:** `biome format` reports nothing, and CI checks it.

### 9. `base/` and `config/`, with one owner for saving 🔒

1. **Move** the constants, logging, `globalState` and Apollo client into `base/`.
2. **Split** `tvConfig.ts` in `config/`: types and defaults, migrations, storage, and the store. One helper gives all three stores their typed `set` and `get`.
3. **Make `getApolloClient()` return one client.** Today the app and the config storage each make their own, with separate caches.
4. **One owner for the config in Stash:**
   - Saves go one at a time, in order.
   - Each reads the config fresh, applies only the settings that changed, and saves it.
   - The subtitle language and the reset go through it too.
   - A failed save is retried with the next one, and the user is told.

- **Must not change:** the saved format, which settings stay on the device, and every existing migration.
- **Tests first:** the four cases I reproduced (C1): a failed load, two devices, the subtitle language, and a slow save. Keep the migration tests as they are, bar their imports.
- **Known limit:** two devices saving in the same instant can still collide, as Stash can't update part of a config.
- **Also update:** the website's demo and `tv-plugin`, which import from these files. `tv-plugin` must still not load the store.
- **To undo:** revert. The format is unchanged, so an older version still reads what this one saved.

### 10. `channels/` and `feed/`

1. **Resolve the channel once,** in a plain module with a store: channel or preview → filter. `useMediaItemFilters()` becomes a read-only hook with selectors.
2. **The feed listens to that,** and resets once when the filter changes. Its list, pagination and use of Apollo's cache stay as they are.
3. **Break the cycle:** channel code asks the feed for its position through the feed's store, never the other way round.
4. **Move** both features' files, with the channel settings, filter editor and list editor going to `channels/`.

- **Must not change:** startup, previews going back to where the feed was, temporary channels, and opening Stash's queue.
- **Tests:** these paths have thorough integration tests. Add one that changing channel resets the feed exactly once.
- **Done when:** there are no runtime import cycles.

### 11. Take parts out of `MediaSlide`

One commit each, without changing behaviour:

| New piece               | What it takes                                        |
| ----------------------- | ---------------------------------------------------- |
| `usePlaybackRange`      | Start and end points, and random starts              |
| `usePlayerSettingsSync` | Volume and rate, between the player and the settings |
| `PlayingMarkers`        | The names of the markers playing now                 |
| `SlideShortcuts`        | The slide's shortcut listeners                       |

- **Tests:** add unit tests for `usePlaybackRange`, which couldn't be tested on its own before.
- **Done when:** `MediaSlide` is under about 500 lines, and each piece can be described in a sentence.

### 12. `usePlayer()`

- **Changes:** the slide's store holds its player as state: null until it's ready, and again once it's disposed. Move callers from `playerRef` and `playerReady` a few at a time, then remove both, and the state kept only to force a render.
- **Start with one real case** (`useFollowPictureInPicture`), as I haven't trialled this design. If it needs workarounds, stop and rethink.
- **Must not change:** event handlers still need the player as it is _now_, so give them a getter beside the hook.
- **Tests:** the E2E playback, seeking, gestures and picture-in-picture suites. Check swiping fast, when players come and go quickest.
- **Docs:** [video player](../video-player.md).

### 13. Tell Stash's patch the current player 🔒

- **Changes:** `scene-player-utils.ts` gets a function that tv-ui calls with the current player, in place of watching the page for class names. Remove the unused rating shortcuts from `stash-tv.patch`, and the unused `useTagsEdit`. Move the rating wrapper's slider version into tv-ui, so stash-ui no longer imports from it.
- **Depends on** step 12.
- **Tests:** add one covering what uses the patch, creating a marker at the current time, before changing it. Then run against every supported Stash version.
- **Docs:** [stash-ui package](../stash-ui-package.md), with the wrappers rule reworded as in G1.

### 14. Share the panels' drag code

- **Changes:** `usePanelDrag()` beside `usePanelPull()`, used by `FeedOverview` and `TimelineFrames`. A press that doesn't become a pull lets the panel finish settling (bug 6). Then split `useTimelineFrames()` and `usePullFromProgressBar()` out of `TimelineFrames`.
- **Must not change:** each panel's own rules for what counts as a pull, a scroll or a jump.
- **Tests first:** bug 6. Then both panels' E2E suites, and try both by hand on a phone.

### 15. Keyboard seeking as a state machine, then move `playback/`

1. **The state machine** (`useShortcutSeeking.ts`): a plain module that takes the state and an event (a key pressed or let go of, a timer running out, a stick moved, focus lost), and returns the next state and what to do (seek, skip, jump, show a list, start a timer). The hook only turns shortcuts and timers into events, and carries out what comes back.
   - **Must not change:** any timing or behaviour, for keys or gamepads.
   - **Tests first:** unit tests of what it does now, written against the current hook, that then pass on the new one. The E2E keyboard seeking and gamepad suites stay as they are.
2. **The move:** only moves, about 55 files. It waits until 11–14 have settled what the files are.

### 16. Action button definitions, then move `action-buttons/`

- **Changes:** each definition says what its default config is, and whether it can be deleted or put in a folder. That replaces the `switch`, its four casts, and the checks for particular types in `ActionButtonSettings`. Reordering saves once, on letting go.
- **Must not change:** saved button configs.
- **Done when:** adding a button means its own file and one line in the registry. Then move the folder.

### 17. Move the remaining features

`scene-info/`, `input/`, `search/`, `guide/`, `settings/`, then what's left to `shared/` and `app/`. One commit each. Also:

- Settle `guide` ↔ `playback` by having playback register its demonstrations through a store in `base/`.
- Move `SideDrawer` to Framer Motion, in its own commit, and drop React Spring. Compare them frame by frame, as how the drawer moves must not change.

**What moves touch besides imports,** counted before starting: 131 test files import from `src/`, 9 mock a path in it, `docs/` and `AGENTS.md` mention paths 139 times, and four other packages import from it. ⚠️ A `vi.mock` of an old path doesn't fail, it just stops mocking, so check all nine by hand.

### 18. Enforce the import rules

- **Changes:** Biome's `noRestrictedImports` for each layer, tried already and working. Remove any exceptions left from step 7, and turn on `useExhaustiveDependencies` everywhere.
- **Done when:** an import going up fails CI, with no exceptions left.

### 19. Halve `AGENTS.md`

- **Changes:** keep the commands, conventions, warnings and the table of docs. Move the hook list, feature list and component tree into the docs they repeat. Describe the new structure and import rule.
- **Must not lose** any warning. List them before and after, and compare.
- **Done when:** it's about 3,000 words (6,056 now), and the docs tests pass.

## Left out, and why

| What                                | Why                                                                                                                                                                                                                              |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dropping the VR player              | VR support is coming back _(2027-01-02, Claude, at the user's request: no longer so, and it was dropped)_                                                                                                                        |
| Minifying                           | Stash gzips the app as it sends it: 10.85 MB becomes 2.18 MB, checked on a real server. Minifying would save about 0.6 MB more per new version, with no faster start-up, and make reported errors unreadable without source maps |
| Code splitting                      | It adds requests and complicates updates, for little gain                                                                                                                                                                        |
| A playback controller outside React | `usePlayer()` should be enough, and leads towards it if not                                                                                                                                                                      |
| Replacing FontAwesome               | Either icon set is fine: they look alike                                                                                                                                                                                         |

## Deviations during implementation

All 2026-12-30, by Claude, unless they say otherwise.

- **One branch, not one each:** as the steps run without stopping, they're commits on `refactor/architecture`, in order, none pushed. Each can still be merged or reverted on its own.

- **Step 9, one behaviour the plan didn't mention:** a setting kept on the device no longer sends anything to Stash. Every change used to save there, whichever setting it was.
- **Step 9, a smaller query:** settings are read with a query for this plugin's config alone, not Stash's whole configuration, as each save now reads them again. It's kept out of Apollo's cache: there, every save would have redrawn all that uses Stash's configuration.
- **Steps 11 and 12 swapped:** the slide's player went into its state first, so the parts taken out of `MediaSlide` could get it for themselves. `usePlayer()` needed no workarounds. Hooks and buttons call it rather than being handed the player.
- **Step 11, more parts than the four planned:** those four left `MediaSlide` at about 750 lines. `useMarkerClip`, `useAutomaticPlayback`, `usePlaybackEnd`, `SlideControlBar`, `ProgressBarPins` and `useMountLogging` came out too, in one commit rather than one each, as they were cut from the same few effects.
- **Step 11, less redrawing:** the names of the markers playing were the slide's state, so all of it was drawn again as the video passed each one. Now only the names are.
- **Step 11, two slips found by the tests and fixed:** the info panel was being redrawn with every slide, and the timeline frames opened over the progress bar, as the slide now has its player sooner than it was measured. The limit on redrawing is tighter than before (1,500 component renders a swipe).
- **Step 14, a little more shared:** the guide's demonstration of the timeline frames came out too (`useTimelineDemo()`). Stopping the click after a drag is the panel's job alone now, not the feed overview's as well.
- **Step 15, how it was checked:** the old and new versions were run against each other on 12,000 random sequences of keys, and did the same every time.
- **Steps 15 to 17, where a few things went:** the zoom levels and the info panel's default layout are in `config/`, as the config needs them. `config/` may import _types_ from features, which the plan didn't foresee. The channels and the info panel's editor each keep their state in a store of their own rather than in `globalState`, which can't know features' types.
- **Step 16, reordering lists:** the settings were saved for every place an item was dragged past. The shared list now saves once, on letting go, so this applies to channels as well as action buttons.
- **Step 16, a bug fixed on the way:** adding a second "create marker" button didn't start with its defaults on if the first was in a folder.
- **Step 17, the settings drawer's animation:** measured frame by frame against the spring it copies. Framer Motion follows it as closely as React Spring did.
- **Step 18, dependencies:** of the reports, most are fixed. The rest are lists that are right as they are, each with its reason beside it. `useStableCallback()` was added for effects that call something without needing to run again for it.
- **Step 18, two rules are tests:** Biome can't tell a type's import from any other, or whether two features import each other, so `packages/repo/test/layers.test.ts` checks those.
- **Step 19, shorter than planned:** about 2,200 words rather than 3,000. The structure and the plugin have docs of their own ([architecture](../architecture.md), [plugin](../plugin.md)).

## To check with the user

Things that would have been stopped for, with what was done instead.

1. **Step 1, settings kept on the device:** if the few settings in the browser's own storage can't be read, they're ignored rather than shown as an error. Only things like the page's rotation and thumbnail sizes are lost.
2. **Step 4, trying it on a real iPhone:** not done, as it needs a person with one. In a channel of a few hundred videos or more, swipe past the 150th and watch for a jump. If there is one, set `FEED_WINDOW_SIZE` to 500.
3. **Step 5, the pie:** anyone who'd chosen it in the developer options now gets the hold list. With it went the pie's use from a gamepad's stick, which now only skims.
4. **Step 5, Storybook:** removing it deletes `CommandPalette.stories.tsx`, which has uncommitted changes in the main checkout. Merging will conflict there. The other uncommitted changes (`CommandPalette`, `ShortcutRecorder`, the gamepad test and others) will conflict with the formatting and the moves.
5. **Step 5, commented-out code:** I removed a disabled experiment in `ScenePlayer` that held back setting the time until the video's metadata had loaded. It's in the history if it was wanted.
6. **Step 8, open pull requests:** #18 and #14, both from AnonTester, will conflict with the formatting and the moves. [Linting](../linting.md) § "Formatting" says how to bring a branch across.
7. **Step 9, telling someone a save failed:** a toast like Stash's own errors, once, until a save works again. The changes are saved with the next one.
8. **Step 9, resetting from Stash while Stash TV is open elsewhere:** the open app's next change now saves the defaults plus that change. Before, it put back every setting that had been reset.
9. **Step 14, trying both panels on a phone:** not done, for the same reason as the iPhone check. Pull the feed overview and the timeline frames in and out, and scroll them. Nothing in this plan has been tried in real Safari.
10. **Step 16, dragging a pinned action button above one that isn't pinned:** it's now unpinned when it's let go, rather than while it's dragged.
11. **Step 17, opening the settings while they can't be closed:** closing them while the feed is empty now opens them again at once. Before, the app took them to be closed while they were still showing.
