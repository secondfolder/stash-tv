# State Management & Configuration

**Read this when:** touching any Zustand store (`src/config/`, `src/base/globalState.ts`, `src/shared/state/`, a feature's own), adding a config option, or changing how settings persist.

---

## Stores

| Store                                      | Persistence                                 | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------ | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tvConfig.ts`                              | Hybrid (Stash plugin config + localStorage) | User preferences & plugin settings: volume, subtitles, playback rate, CRT effect, UI layout, the scene info panel's layout, the feed overview's thumbnail size and the timeline's frame size and step (each device's own, see [thumbnail panels](thumbnail-panels.md)), page size, channels, the last things picked in the search (`recentSearches`, see [search](search.md)), the keyboard shortcuts the user has changed ([keyboard shortcuts](keyboard-shortcuts.md)), what a gamepad's controls do (`gamepadMapping`) and whether one's been used (`gamepadUsed`, see [gamepad](gamepad.md)), dev options                                                  |
| `globalState.ts`                           | None (transient)                            | UI toggles: settings panel and its open section (`settingsSection`, see [settings panel](settings-panel.md)), scene info, whether a shortcut's key is being recorded (`recordingShortcut`), whether the guide's hidden the app (`appHidden`), Stash's rating system for matching shortcuts (`ratingSystem`), the current slide's media item (`currentMediaItemId`), which slide's UI is auto-hidden (`uiIdleMediaItemId`), whether the last press brought it back (`pressWokeUi`), which thumbnail panel is open (`thumbnailPanel`, see [thumbnail panels](thumbnail-panels.md)), `tvConfigLoaded` flag                                                        |
| `mediaItemState.tsx`                       | None (one store per slide, via context)     | Per-slide state: its player ([video player](video-player.md) § "Getting the player"), open action-button folder, the o-count the slide was shown with, the slide's element, the zoom it shows its video at, its timeline frames (whether they're open, and opening them, for the `timeline-frames` button). ⚠️ `MediaItemStateContextProvider`'s `initialValues` are only read on mount: they're the slide's starting values, and the o-counter button relies on `preIncrementOCounterValue` not following the live count. What the slide works out as it renders (`videoZoom`) is copied into the store with `useProvideMediaItemState()` whenever it changes |
| Feed store (`features/feed/feed-store.ts`) | None                                        | Feed pagination state — see [media loading](media-loading.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `features/channels/channelsState.ts`       | None (transient)                            | The temporary channels (`temporaryChannels`), unsaved edits to channels' filters (`modifiedChannels`), the channel being edited (`channelFilterEditor`) and how a list is shown (`itemListView`) — see [channels](channels.md)                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `sceneInfoEditorState.ts`                  | None (transient)                            | The scene info panel's layout being edited, and what its editor's pills show — see [scene info panel](scene-info-panel.md) § "Customising the panel"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `gamepadState.ts`                          | None                                        | Kept by `useGamepad()`: whether a gamepad is connected, whose names its controls have, and the controls held down — see [gamepad](gamepad.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

Every store except `gamepadState` (written only by `useGamepad()`, with setters of its own) exposes the same typed `set` / `get` / `setToDefault` / `getDefault` API, made by `typedActions()` (`src/base/typed-actions.ts`). Setting something to what it is already does nothing.

⚠️ **A store's update is rendered on its own, before React state set in a passive effect.** Zustand's stores update components through `useSyncExternalStore`, whose updates React 18 always renders synchronously. State set in a `useEffect` isn't, so changing a store and React state together from an effect renders twice, with the store's change but not the state's in between. Where that in-between render matters, change them from an event handler or a `useLayoutEffect`, whose updates are rendered together (e.g. a folder in the action button stack closing as the scene info panel opens: in between it was neither open nor closing, which stopped it ever closing).

State that one feature owns goes in a store of the feature's, not `globalState`, which is for what the whole app shares (it's in `base/`, which can't know the features' types).

⚠️ **A store mustn't import from a component, even a type, if that component imports the store.** The cycle broke type inference for tvConfig's `create()` (a long "not assignable to `StateCreator`" error in `tvConfig.ts`, nowhere near the import), when `globalState.ts` took the `SettingsSection` type from the settings' section list, whose components read tvConfig. Define such types in the store and have the component check itself against them.

### The Typed Setter Pattern (critical)

Store mutations go through the typed setter methods, never direct state modification:

```ts
// ✅ CORRECT — use the typed setter (type-checks the value and, for tvConfig, routes persistence correctly)
const { set, get } = useTvConfig(useShallow((state) => ({ set: state.set, get: state.get })));
set("volume", 0.5);
set("volume", (prev) => Math.min(prev + 0.1, 1));
const current = get("volume");

// ❌ WRONG — calling Zustand's setState directly bypasses type safety and the
// guard below
useTvConfig.setState({ volume: 0.5 });
```

### Reading a store: always with a selector

⚠️ **Pass every store hook a selector of just what the component reads**, never call it bare. That's these stores and every other Zustand store in the app too (`useFeedback`, `useShownFilterState`, the channel drafts…): `useTvConfig(state => state.volume)`, or for several values `useTvConfig(useShallow(state => ({ volume: state.volume, set: state.set })))` (`useShallow` from `zustand/react/shallow`). Called bare (`const { volume } = useTvConfig()`), the selector is the whole state, which is a new object after every `set` of anything, so the component re-renders on every change to the store: destructuring only picks what's read after subscribing. Every slide read globalState bare, so each swipe (which sets `currentMediaItemId`) re-rendered every slide and the whole feed page. Outside React, read with `useTvConfig.getState()`.

The slide's own state (`useMediaItemState`) takes one too, and won't work without. `useOptionalMediaItemState` is the same for what's also shown outside a slide, such as in the settings, where it gives null.

Values a slide puts in its state must stay the same object until something in them changes, as `useCustomLoop()`'s does, since a new one redraws everything reading it. For the same reason what's biggest in a slide (`ActionButtonStack`, `SceneInfo` and the CRT effect's filter) is memoised, so give it stable props. Together these took a swipe from about 8,600 component renders to 900. An E2E test (`feed-renders.test.ts`) fails if it climbs back.

⚠️ A memoised component doesn't render again when a ref's contents change. Something a slide's parts need as it changes, like its player, belongs in the slide's state rather than a ref.

### Effects and their dependencies

Biome checks every hook's dependency list (`useExhaustiveDependencies`), as a value left out is read as it was when the effect last ran. ⚠️ Don't apply its fix without thinking: adding what it asks for makes the effect run again whenever that changes, which can restart playback, a scroll or an animation. When an effect mustn't run again for something it reads:

- For what it **calls**, wrap that in `useStableCallback()` (`src/shared/hooks/`): always the same function, running the latest render's code. For a value, `useLatest()` from `react-use`. Biome's told both are stable in `biome.json`, as it is of `useGetPlayer()`, `useGetVideoElement()` and `usePlayerManager()`'s `playerRef`: add any other hook whose result never changes there.
- When a dependency is only there to **run it again** (a panel's title changing means measuring it again), or only that may, put `// biome-ignore lint/correctness/useExhaustiveDependencies: ` and the reason above the hook.

### The `tvConfigLoaded` Guard

🚫 Never modify global state before `tvConfigLoaded` is true. `globalState`'s setters warn and no-op if called pre-init; `App.tsx` renders nothing until the config has loaded.

⚠️ `tvConfigLoaded` doesn't mean Stash's own configuration (`GQL.useConfigurationQuery()`, provided to Stash's components and ours through `ConfigurationProvider`) has loaded. They're separate requests, and either can fail on its own. Stash's components (`ScenePlayer`, `TagSelect`, its selects and ratings…) read the configuration with `useConfigurationContext()`, which throws outside a provider, so as in Stash's own app `App.tsx` mounts the provider and the feed only once the configuration has loaded. Until then it shows a loading indicator, or Stash's "Error loading configuration" message, with a Retry button (`ConfigurationError`), if the request failed. Inside the feed the configuration is always there: read it with `useConfigurationContext()` too.

### When the settings can't be loaded

Loading tvConfig ends one of three ways:

- **Loaded:** `tvConfigLoaded` is set.
- **Nothing saved yet,** for a new user: the same, with the defaults.
- **Failed:** `tvConfigLoaded` stays false and `globalState.tvConfigError` says why. The app shows `ConfigurationError` instead of the feed. Retry loads them again (`reloadTvConfig()`). Its `kind` is `request` if Stash couldn't be asked, or `unreadable` if what's saved isn't a config or a migration threw. Trying again won't fix that, so the error also says how to reset the settings.

⚠️ **Never treat a failure as having nothing saved.** Carrying on with the defaults would show the wrong settings, and once replaced everything in Stash, channels included, at the first swipe. So `loadPluginConfig()` throws rather than returning nothing, and nothing can be set while `tvConfigLoaded` is false.

The settings kept on the device (below) are the exception: if they can't be read they're ignored, as they're few and easily set again.

---

## Hybrid Storage

`tvConfig`'s settings each have one of three homes, which `createSettingsStorage()` (`src/config/storage.ts`) puts together as they load and splits as they're saved:

- **The plugin's config in Stash,** together under one key (`app-state`): everything by default. Syncs preferences across devices.
- **A key of its own in that config:** `separatelySavedSettings` in `src/config/settings.ts`. Only `subtitleLanguage`, from before there was an `app-state`.
- **The device** (localStorage, under `app-state-local`): `deviceSettings` in `src/config/settings.ts`, currently `viewportRotation`, `fakeGamepad` (a pretend gamepad for trying gamepad support, see [gamepad](gamepad.md) § "Trying it without a gamepad") and the thumbnail panels' sliders (`feedOverviewThumbnailWidth`, `timelineFrameWidth`, `timelineFrameStep`: what suits a phone doesn't suit a desktop).

⚠️ **Moving a setting to the device carries its value over only on the devices that load before the first one saves.** Loading merges the homes (the device's winning), so a moved setting's value still in Stash is loaded and kept on the device at the next change. But saving to Stash drops it from there, so devices loading after that get the default.

Temporary channels and unsaved edits to channels' filters aren't in tvConfig at all: they're channelsState's `temporaryChannels` and `modifiedChannels`, which are never persisted (see [channels](channels.md) § "Temporary channels").

⚠️ **Every `set` that changes a setting kept in Stash asks Stash for the config and saves it**, and every `set` re-renders everything whose selector reads that setting, which for many settings is every slide. For a setting changed continuously (a slider dragged, a pinch), keep a local draft and save it once it's still with `useDraftValue()` (`src/shared/hooks/`), as the thumbnail panels' sizes do: setting it on every step made the panel jerk.

⚠️ **Not all config keys persist to the same backend.** Check `deviceSettings` before assuming where a key lives. Changing which backend an existing key uses can affect users' saved settings — ask first.

### Saving to Stash

Stash can only save a plugin's config as a whole, so whoever saves it decides what everything in it is. `src/config/plugin-config.ts` is the only thing in the app that does:

- **`changePluginConfig(change)`** takes a function from the config as it is to how it should be. Before each save the config is read again from Stash, so only what was changed here changes, and what another device has saved since is kept.
- **One save at a time, in order.** Changes made while one's under way are saved together in the next.
- **A failed save** keeps its changes and tries them again with the next one. The user's told once (`globalState.configSaveError`, shown by `SettingsSaveError`), until a save works.
- **`pluginConfigSettled()`** resolves once there's nothing being saved. Wait for it before reloading the page, or in a test before reading what's saved.

The storage hands it only the settings that differ from those last loaded or saved. If Stash has none, the rest are saved as their defaults, so what's saved always has every setting (the migrations rely on it). If what's in Stash is from an older version, it's migrated as it's read. If it's from a newer one, it keeps its version, so that version's migrations don't run twice.

These were all bugs, when the subtitle language and the rest were saved by separate code and every save wrote every setting: each undid the other's changes, a second device undid the first's, and a slow save could land after a newer one.

⚠️ Two devices saving in the same instant can still undo each other: Stash has no way to change part of a plugin's config.

The plugin (`tv-plugin/main.tsx`) saves the config too, from Stash's own pages, with code of its own, as it mustn't load the app's client.

**Resetting every setting** empties the plugin's config in Stash: "Reset all Stash TV settings" in Stash's plugin settings (`tv-plugin/main.tsx`, which says it's done, or why it failed, once Stash has answered, and works when the saved settings can't be read), and **Reset All Settings** in the app's Developer Options (`resetPluginConfig()`). Neither touches the settings kept on the device. In the app, it then reloads, to start again with the defaults.

## Adding a New Configuration Option

1. Add to the `TvConfig` type in `src/config/settings.ts`
2. Add a default value in the `defaults` object
3. Decide where it's kept — add it to `deviceSettings` only if device-specific
4. Create a UI control in the settings panel, in its section's component (`src/features/settings/sections/`, see [settings panel](settings-panel.md))
5. Read it in components with a selector, `useTvConfig(state => state.newOption)` (see § "Reading a store: always with a selector")
6. Add tests for the new config option (see [Testing](docs/testing.md))

## UI visibility & auto-hide

Two things decide whether the UI (everything marked `hide-on-ui-hide` / `dim-on-ui-hide`, the Video.js control bar, the action button stack's folders) shows:

- `tvConfig.uiVisible`: the user's own choice, toggled by the `ui-visibility` action button and persisted. The button's state follows this alone.
- `globalState.uiIdleMediaItemId`: transient, set by `useUiAutoHide()` (called once by `FeedPage`) to the current slide's media item (`globalState.currentMediaItemId`, kept up to date by `VideoScroller`) when the user has been idle on it, with a mouse or a touch screen, for `tvConfig.uiAutoHideDelay` seconds (default 3; 0 "immediately"; -1 turns it off). Set in Settings → UI → **Auto-hide UI**. The timer always waits at least 100ms (`MOUSE_STOPPED_MS`), so "immediately" means once the mouse has stopped: every mouse move restarts the timer, so a timer of 0 would flicker the UI and cursor (which hides at once) between moves. It can hide while the mouse moves slowly, which is fine, as it never hides with the mouse over the UI. After a touch it waits at least a second (`TOUCH_LEAST_MS`), as a finger can't rest over the UI to keep it, so there'd be no time to press anything.

⚠️ Anything that shows or hides UI reads `useUiVisible(mediaItemId).shown` (`uiVisible` and not that slide being the idle one; without an id, the current slide), never `uiVisible` directly, or it won't fade with the rest. `MediaSlide` adds `hide-controls` from it, plus `ui-idle` while auto-hidden, which hides the cursor too and sets how long the fade out takes from the delay (`--ui-idle-transition-duration`, set by `useUiAutoHide()`: 0.1s for "immediately", 0.3s for 1 second, 1s for longer, against 0.15s when the user hides the UI), so a short delay doesn't leave the UI lingering. The UI comes back at the usual speed, since `ui-idle` is removed as it does. Both durations come from `--ui-toggle-transition-duration` (set on `:root` in `globals.scss`).

⚠️ UI in a portal outside the slide (e.g. an open action-button folder, a react-bootstrap `Overlay`) isn't reached by the slide's `hide-controls` rules, so it needs its own fade: add `ui-idle` to it from `useUiVisible().uiIdle` and transition opacity over `--ui-toggle-transition-duration`, as `.folder-contents-popover` does. Toggling only `visibility` makes it vanish while everything else fades.

How auto-hide behaves:

- **Mouse and touch.** With a mouse, the timer runs from when it last moved or pressed; with a finger (or pen), from when the last one down is lifted, wherever it was. Someone who's only used a keyboard or gamepad keeps the UI, as nothing says they're looking for the video alone. A mouse `pointermove` where the pointer didn't move is ignored: browsers send them when what's under the pointer changes, like the UI fading.
- **Per slide.** Only the slide that was current when the timer ran out is hidden, so a slide that becomes current (e.g. the feed moving on when a video ends) starts with its UI shown instead of fading it in, and the timer starts again for it. A slide change doesn't show the previous slide's UI: it would fade back in as it scrolls away.
- **Any interaction shows it again:** moving the mouse, a touch (a nudge of the feed does, without pausing the video), a press, a key, the scroll wheel, or seeking or jumping through the video however it's done (`globalState.timelineUse`, see [video player](video-player.md) § "Showing markers while seeking"). Each restarts the timer.
- **It doesn't hide** while the mouse rests over a control or panel (`UI_CONTROLS_SELECTOR` in `src/base/constants`), while the current video is paused or being seeked through, or while Settings, the guide, a Bootstrap modal (`body.modal-open`), the scene info panel's editor or a thumbnail panel is open. Action-button side panels, open folders, entity popovers and the scene info panel itself (`UI_PANELS_SELECTOR`) stop it on a touch screen, where they may be being read, but with a mouse only resting it on them does. These are checked when the timer runs out rather than watched: each blocker goes away through an interaction (which shows the UI and restarts the timer) or the video playing (which restarts the timer).
- **A press that wakes the UI only wakes it,** if it lands on a control: its click is swallowed, and a touch's `pointerdown` too, so it can't start a hold or drag on something that couldn't be seen. Presses on the video still do what they do.
- **The progress bar is the exception:** while it's hidden a tap on it only wakes the UI, but it can still be held or dragged (see [video player](video-player.md) § "Touching the progress bar"), as those show where they are as they go. `globalState.pressWokeUi` tells it which kind of tap it was.
- ⚠️ **Auto-hidden controls are transparent, not `visibility: hidden`** (unlike when the user hides the UI), so a finger where one was lands on it rather than on the video under it, which would pause or skip. Tests check their opacity, as Playwright counts them as visible.
- **The progress bar hides with everything else, and only then.** It used to dim by itself after 5 seconds, from Video.js's own inactivity timeout, which also let touches through the dimmed bar to the video. `styled-big-play-button.css` undoes that timeout, so with auto-hide off the bar stays bright and touchable.

Tests: `test/unit/hooks/useUiAutoHide.test.tsx`, and `test/e2e/ui-auto-hide.test.ts` for the CSS (fading, the cursor, and what a touch lands on).

## Fullscreen

- Whether the page is fullscreen isn't in any store: the browser is the source of truth, as it can enter and leave fullscreen without the app (Esc, Android's back gesture). Render from `useFullscreenActive()` (`src/shared/hooks/`), which follows `fullscreenchange`; elsewhere call `isFullscreenActive()` (`src/shared/helpers/fullscreen.ts`).
- `toggleFullscreen()` switches from whatever the browser's state is, and is what the `fullscreen` button and the `toggle-fullscreen` shortcut call. ⚠️ Call it directly in the handler of a press: browsers refuse fullscreen without one. If refused, nothing changes and the button stays inactive.
- ⚠️ It was once a flag in `globalState`, copied to the browser but never back, so leaving with Esc left the button active and the next press did nothing.
- The browser's own fullscreen (F11, or the green button on a Mac's window) isn't included: the page isn't told of it through the Fullscreen API and can't leave it.

## Viewport rotation

`tvConfig.viewportRotation` (0, 90, 180 or 270: degrees clockwise) turns the whole page, for watching on a phone lying on its side, or a screen mounted on its side. It was "forced landscape" until it could turn either way: turning an already landscape screen makes it portrait. It's device specific (localStorage). Set by the `rotate` button (see [action buttons](action-buttons.md) § "Rotate Button") and the `toggle-viewport-rotation` shortcut (`o`: 90° anticlockwise, or back).

- **How:** `useViewportRotate(rotation)` (called by `App`) turns `<html>` with a CSS transform (`useViewportRotate.css`) and makes everything that measures the page or a pointer see the turned page: `window.innerWidth`/`innerHeight` and the root's and body's `clientWidth`/`clientHeight` (swapped, only for a quarter turn), pointer and touch positions, and `getBoundingClientRect()`. The maths for each turn is in `src/base/viewport-rotation.ts` (`rotatePoint`, `rotateMovement`, `rotateRect`), unit tested; whether it all fits together is only checked in a real browser (`test/e2e/viewport-rotation.test.ts`).
- **Classes on `<html>`:** `viewport-rotated` for any turn (the page is then positioned absolutely and its body scrolls, so the feed uses an element virtualizer), `viewport-sideways` for a quarter turn (swapping the `--x-unit-*`/`--y-unit-*` viewport units and the page's size) and `viewport-rotated-<degrees>` for each turn's transform and safe insets. ⚠️ Style for a rotated page with these, never `@container` on `<html>` (see AGENTS.md § "Things that catch people out").
- **Safe insets follow the turn:** `--safe-inset-*` are the screen's `env(safe-area-inset-*)` for whichever side of the screen each of the page's sides is on.
- **The guide scales the page the same way:** `useViewportRotate()`'s second argument is where to show it (a scale and offset), alone or with a turn, and `<html>` gets `viewport-scaled` (and `viewport-rotated`, as its body scrolls). See [guide](guide.md) § "Scaling the app".
- **Arrow keys turn with it** (see [keyboard shortcuts](keyboard-shortcuts.md) § "Matching"); a gamepad's don't (see [gamepad](gamepad.md)).
- A slide's video can be turned on its own instead (see [video player](video-player.md) § "Rotation").

## Behind the status bar

In Safari on an iPhone the viewport starts below the status bar, but from iOS 26 what's scrolled off the page's top still shows behind it. The same goes for some apps on the home screen (below). So there the slides start higher up, and the current video carries on behind the status bar, rather than the end of the previous one showing there.

- **How:** a slide is `--status-bar-room` taller than the viewport, and the feed rests that far down it: `VideoScroller` adds it to where it scrolls to, and each slide's `scroll-margin-top` takes it off where it snaps. It's 0 everywhere else, in landscape (an iPhone has no status bar then), and with the page turned or in the guide.
- **With the page turned** (see [Viewport rotation](#viewport-rotation)) in an app on the home screen, the whole page starts higher up instead: it's `--turned-status-bar-room` taller than the viewport, and `useViewportRotate()` keeps the window scrolled that far down it. That room counts as a safe inset (`--safe-inset-*`), so buttons stay clear of the status bar. ⚠️ Placing the page above the top of the window without scrolling doesn't do: only what's been scrolled off shows behind the status bar. Something scrolls the window back to 0 just after the app loads upside down, so it's put back on every `scroll`, except while a field's typed in, when iOS scrolls to keep it above the keyboard. Not in Safari, nor in the guide, where the strip stays black.
- ⚠️ **Nothing fixed is painted there**, and a visible fixed (or sticky) element at the top of the page has iOS paint the whole strip its colour instead of the page (see [thumbnail panels](thumbnail-panels.md) § "Feed overview"). So the settings drawer's own box is `visibility: hidden` (what's in it isn't), and its backdrop, and a copy of its background, are in the page rather than fixed over it: `.settings-underlay`, as tall as the whole feed, so they're there wherever it's scrolled to. The video carries on beside the drawer, dimmed as the rest is.
- **In Safari:** `markBehindStatusBar()` (`src/base/status-bar.ts`, called as the app starts) sets `data-behind-status-bar` on `<html>` for Safari 26 or later on an iPhone, and `useViewportRotate.css` then gives `--status-bar-room` a height.
- ⚠️ **Safari doesn't say how tall the status bar is** (`env(safe-area-inset-top)` is 0, and no measurement of the window tells it apart from the toolbars'), so it's the tallest iPhone's, or 20px on those with a home button. Too much only goes off the top of the screen, putting the video a few pixels high. Too little would show the previous slide.
- **As an app on the home screen** there are two kinds, which iOS decides between when the icon's added, and keeps to until it's removed and added again (measured on iOS 27.3, on a screen 874px high):

  | Icon saved                                                                                    | Viewport                   | `100svh` | `100lvh` | `env(safe-area-inset-top)` |
  | --------------------------------------------------------------------------------------------- | -------------------------- | -------- | -------- | -------------------------- |
  | with `apple-mobile-web-app-status-bar-style` `black-translucent`, which `index.html` asks for | from the top of the screen | 812px    | 874px    | 62px                       |
  | without it                                                                                    | from below the status bar  | 812px    | 874px    | 0px                        |

  So `100lvh` is always the whole screen, and the room is `100lvh - 100svh - env(safe-area-inset-top)`: 0 for the first kind, and exactly the status bar's height for the second. `useViewportRotate.css` works it out, and takes it off `--y-unit-large` so that a slide is still `100lvh` high.
- ⚠️ With `black-translucent` iOS starts the app a status bar short too (`innerHeight` 812), and only grows it to the whole screen once the page is taller than that. Anything meant to fill the screen has to be sized with `100lvh`, not `100dvh` or `100%`. WebKit's bugs [313800](https://bugs.webkit.org/show_bug.cgi?id=313800) and [301994](https://bugs.webkit.org/show_bug.cgi?id=301994) follow this and the blur over the top of the screen, and it's changed between iOS versions: measure again rather than trusting the table on a new one.
- ⚠️ A slide's own top isn't on the screen then: place something at the top of a slide `var(--status-bar-room)` down. Things placed from its bottom are unaffected.
- What colours those strips when the page doesn't is in [thumbnail panels](thumbnail-panels.md) § "Feed overview".

## Migrations

The persist `version` (`TV_CONFIG_VERSION`, in `src/base/constants`, which the website's demo library saves its starting config with) and the steps in `src/config/migrations.ts` upgrade users' saved config. Bump the version and add a step whenever a key is renamed or reshaped. Each step is covered in `test/unit/config/tvConfig-migration.test.ts`.

⚠️ The storage's `getItem` must hand back the version saved beside the state (Stash's, else the device's). Until v7 it read it from inside the state, so the version was always 0 and every step ran on every load. That went unnoticed because each step only touched keys that were already gone. v7 changes a value that's still valid afterwards, so running it again would break the setting.

- v1: `audioMuted` → `volume`, the `mute` button → `volume`
- v2: `actionButtonsConfig` → `actionButtonStackConfig`
- v3: `currentFilterId` + `isRandomised` → `channels` (see [channels](channels.md) § "Migration")
- v4: `letterboxing` → `videoZoomLevel`, the `letterboxing` button → `zoom`
- v5: `feedOverviewThumbnailSize` (a fraction of the screen's shorter side) → `feedOverviewThumbnailWidth` (px), worked out on the screen the config's first loaded on after the update, so that device keeps its size (others get the default, as it's kept in localStorage) (see [thumbnail panels](thumbnail-panels.md) § "Columns and grid")
- v6: `forceLandscape` → `viewportRotation` (on → 270, the old 90° anticlockwise turn), the `force-landscape` button → `rotate`, and the `toggle-landscape` shortcut action → `toggle-viewport-rotation`, in the user's keyboard shortcuts and custom gamepad mapping (see [Viewport rotation](#viewport-rotation))
- v7: `uiAutoHideDelay` 0 (off) → -1, as 0 became "immediately" (see [UI visibility & auto-hide](#ui-visibility--auto-hide))
- v8: each channel source's `randomise` removed: a randomised "all" source gets a random sort in its `filterOverride`, a Stash filter's is dropped (see [channels](channels.md) § "Migration")
- v9: `otherFiltersExpanded` removed, as the channel settings' collapsible "Add channel from filter" became the "Add channel" dialog (see [channels](channels.md) § "Adding a channel")
- v10: someone who's used a gamepad with the standard preset keeps it as it was (see [gamepad](gamepad.md) § "Changing a preset")
- v11: `holdMenu` removed, with the pie it chose

A gamepad preset changed in a way that would upset people used to it gets a step too, moving them onto a custom mapping of the old one with `keepOldPreset()` (see [gamepad](gamepad.md) § "Changing a preset").

## Why These Decisions

- **Zustand (not Redux):** less boilerplate, better TypeScript ergonomics at this scale
- **Hybrid storage:** Stash config syncs preferences across devices; localStorage holds device-specific settings (e.g. the viewport rotation)
- **Typed setters:** type safety + automatic persistence routing

## Related docs

- [Testing](docs/testing.md) — How to test config persistence and state management
- [Media loading](docs/media-loading.md) — Media pagination via accumulator store
- [Release process](docs/release-process.md) — Versioning and deployment flow
