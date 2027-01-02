# Video Player

How video playback works: Stash TV's `ScenePlayer` wraps Stash's ScenePlayer (via the stash-ui wrapper), which wraps Video.js — plus the many workarounds Stash's component requires.

**Read this when:** touching `ScenePlayer`, `MarkerPlayer`, Video.js setup/options/plugins, playback behaviour, or video-related DOM structure.

---

## Architecture

- `packages/tv-ui/src/features/playback/ScenePlayer/index.tsx` — our ScenePlayer wrapper component
- Stash's ScenePlayer (imported from `stash-ui/wrappers/components/ScenePlayer`) — wraps Video.js
- `src/features/playback/ScenePlayer/video.js/` — Video.js helpers (`allow-plugin-removal.ts`, `usePlayerManager.ts`, etc.)
- Feed playback is virtualized: `VideoScroller` renders multiple player instances, only visible slides mounted
- Global additions: hooks and middleware go on Video.js itself, one instance shared by every copy of our modules, so add them with `addVideoJsHook(key, …)` / `addVideoJsMiddleware(key, …)` (`video.js/global-additions.ts`), not `videojs.hook()` / `videojs.use()`. ⚠️ A module evaluated again (a hot reload in development, every boot in the integration tests) would otherwise add them again, and every copy would run on every player from then on. Under a key, only the copy added last runs
- Per-player setup: Video.js only offers global `beforesetup`/`setup` hooks, so `usePlayerManager` registers one of each at module level and dispatches to per-player callbacks (`playerBeforeSetupHook` / `playerSetupHook`), matched by the `data-player-id` on the player's container. ⚠️ A player's callbacks close over its component's props, so they're deleted when it unmounts. Otherwise every player ever shown would be kept in memory, and a later player given the same id would run them.

## How a slide is put together

`MediaSlide` says what's on a slide and hands each part what it needs. What each part does is in a hook or component of its own:

| Part                      | What it does                                                                                               |
| ------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `useMarkerClip()`         | A marker's stretch of its scene, and playing on into the whole scene ([below](#marker-clips))              |
| `usePlaybackRange()`      | [The part of a video played](#the-part-of-a-video-played)                                                  |
| `useCustomLoop()`         | [Looping part of a video](#looping-part-of-a-video)                                                        |
| `usePlaybackEnd()`        | What happens at the end of it: looping, or going on to the next slide                                      |
| `useAutomaticPlayback()`  | Playing the current slide's video, and pausing one that isn't, or that's covered                           |
| `usePlayerSettingsSync()` | Saving a volume or rate the player's changed to, and applying the subtitles setting                        |
| `SlideShortcuts`          | The shortcuts that act on the current slide, and the dialogs they open                                     |
| `SlideControlBar`         | What's added to the player's control bar: the names of the markers playing, the stream, the marker's scene |
| `ProgressBarPins`         | Where what's played starts and ends, on the progress bar                                                   |

What re-renders as the video plays is kept in small components (`PlayingMarkers`, `ProgressBarPins`), as rendering a whole slide is slow.

### The part of a video played

`usePlaybackRange()` works out where a slide starts and ends from the **Start Point** and **End Point** settings (`choosePlaybackStart()` and `choosePlaybackEnd()` in `src/features/playback/playback-range.ts`). A marker always starts at its start, and it and a preview play to their ends. A random start is one of the scene's markers, or if it has none, anywhere but its first and last 5%.

⚠️ It's chosen when the slide mounts and kept until a setting or the length of what's played changes. Not when the scene changes: its saved position is updated every few seconds as it plays, so starting from the latest would move the start along with the video.

## Getting the player

A slide's player is in the slide's state, so anything on a slide can get it without being handed it (`src/shared/hooks/usePlayer.ts`):

- **`usePlayer()`** gives the player, or null until it's ready and once it's disposed. It renders again when that changes, so an effect depending on it runs again for a new player: `ScenePlayer` remounts, with another player, when a scene's streams change.
- **`useGetPlayer()`** gives a function returning the player as it is now, for event handlers and timers. ⚠️ Don't use a player from `usePlayer()` in a callback that can run later: it may have been disposed since.
- **`useVideoElement()`** and **`useGetVideoElement()`** do the same for the element showing the video, which is replaced when it moves on or off a Chromecast.
- `MediaSlide` puts them there, with `useProvidePlayer()` as `ScenePlayer` makes the player.
- ⚠️ An effect's clean-up can run once the player's disposed, so check `isDisposed()` there before using it.

## Current-Player Tracking

Stash's components assume there's one player on the page, finding it by a fixed id. `packages/stash-ui/patches/scene-player-utils.ts` replaces the file they find it with (Stash's `ScenePlayer/util.ts`) by one that's told which player is current: `MediaSlide` calls its `setCurrentPlayer()` with its player while it's the current slide. So `getPlayer()` and `getPlayerPosition()` there, and the Stash components using them (e.g. the marker form, which starts a new marker at the current time), act on the current slide's video.

`usePlayerManager.ts` maps newly created Video.js players back to component instances by traversing up the DOM from the player's video element — there's no direct API for this.

---

## Known Stash ScenePlayer Quirks & Our Workarounds

All of these live in `ScenePlayer/index.tsx` unless noted. Understand them before touching playback code:

| Quirk in Stash's ScenePlayer                                                                                                                                                             | Workaround                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Steals focus on mount                                                                                                                                                                    | `videojs.hook('setup')` stubs `player.focus` to a no-op                                                                                                                                                                                                                                                          |
| Autoplays even when `autoplay=false`, if `initialTimestamp > 0`                                                                                                                          | Pass `initialTimestamp: 0` to the wrapped component and set `currentTime` ourselves once the player is created                                                                                                                                                                                                   |
| Starts from `resume_time` even when `initialTimestamp` is 0                                                                                                                              | Set `scene.resume_time = Infinity` to short-circuit its logic so `initialTimestamp` wins                                                                                                                                                                                                                         |
| Buggy `onComplete` handling periodically removes **all** `ended` handlers                                                                                                                | `disableBuggyOnEndHandling()` intercepts `player.on/off` to block its internal stub; our own `onEnded` prop attaches directly and only removes its own listener                                                                                                                                                  |
| Preview URLs aren't recognised as "direct streams" (hardcoded URL check) → seeking issues                                                                                                | Rewrite `/preview` → `/preview/stream` before the wrapped component processes streams, then wrap the player's `sourceSelector` to revert the URL before Video.js uses it                                                                                                                                         |
| `loop` option is immediately overwritten after init                                                                                                                                      | `keepLoop()` in `ScenePlayer` has `player.loop()` always set our own value. ⚠️ It used to be set again after 100ms, which came too early on a slow device, so videos stopped at their end instead of looping                                                                                                     |
| Sets the poster on every scene change (breaks our poster timing / last-frame poster)                                                                                                     | Stub `player.poster()` to a no-op; we control poster timing ourselves                                                                                                                                                                                                                                            |
| Throws on unmount from `vttThumbnails` plugin                                                                                                                                            | On dispose, stub the plugin's private `setupThumbnailElement`                                                                                                                                                                                                                                                    |
| Assumes various plugins exist; removing them errors                                                                                                                                      | `allow-plugin-removal.ts` adds stub implementations (e.g. `skipButtons`)                                                                                                                                                                                                                                         |
| Its `autostartButton` plugin adds a control bar button toggling Stash's own autoplay setting, saving it to Stash's config, and autoplays when it's on                                    | Removed in the `beforesetup` hook, its stub always off. Stash TV's own autoplay setting decides, passed as the `autoplay` prop for the current slide; `App.tsx` forces Stash's `autostartVideo` off and `MediaSlide` plays/pauses as slides become current (Stash's autoplay only acts once, when a scene loads) |
| Its `mediaSession` plugin takes over the browser's global media session handlers (play/pause/next/previous) when each player is ready, so every rendered slide's player would claim them | Removed in the `beforesetup` hook (stubbed, as ScenePlayer still calls `setMetadata`); we register our own only while in PiP (see "Picture-in-picture")                                                                                                                                                          |
| Its `techOrder` has every player load its video on a connected Chromecast                                                                                                                | Set to `["html5"]` in the `beforesetup` hook, the Chromecast only being added for the current slide's (see "Chromecast following the feed")                                                                                                                                                                      |
| Its `airPlay` and `chromecast` plugins add buttons to the control bar                                                                                                                    | Given `addButtonToControlBar: false` in the `beforesetup` hook; the `cast` action button replaces them (see "Casting")                                                                                                                                                                                           |
| Video.js merges `beforesetup` options, so plugin keys can't be deleted                                                                                                                   | `allow-plugin-removal.ts` replaces the `plugins` object with a string (unmergeable) in one hook, then rebuilds it (minus removed plugins) in a second hook                                                                                                                                                       |
| Playback rate cache not set correctly before ready                                                                                                                                       | Manually set `player.cache_.lastPlaybackRate` after `defaultPlaybackRate()`                                                                                                                                                                                                                                      |
| Taps don't produce click events on mobile (video.js#8950)                                                                                                                                | Listen for Video.js `tap` events and dispatch equivalent `MouseEvent('click')`                                                                                                                                                                                                                                   |

Also note:

- **No VR:** Stash TV leaves out Stash's VR player and its libraries, so a scene with Stash's "VR tag" plays as a flat video. Stash's ScenePlayer still calls a `vrMenu` plugin, so stash-ui's build gives it one that does nothing (`patches/scene-player-vrmode.ts`, see [stash-ui package](stash-ui-package.md)). VR is for Stash's own player, and plugins for it
- Only a **subset of `SceneDataFragment`** is passed to the wrapped ScenePlayer to reduce network requests — see the `scene` memo in `ScenePlayer/index.tsx`
- We define our own `onEnded` prop instead of the wrapped component's `onComplete` (optional + matches the standard HTMLVideoElement event name)
- Player options are injected/modified via `modifyPlayerSetupOptions` and the `optionsToMerge` /
  `onVideojsPlayerCreated` props
- ⚠️ **A new `scene` object re-renders the player but doesn't reload the video.** Slides get live data from the Apollo cache (see [media loading](docs/media-loading.md) § "Live item data"), so the scene object changes whenever anything about it does, including the play position Stash saves every few seconds. Stash's ScenePlayer only reinitialises the source when `scene.id` changes (its source effect bails out on `scene.id === sceneId.current`). Its other `scene`-dependent effects (markers, interactive) do re-run. Don't key the player on scene data: `MediaSlide` keys `ScenePlayer` on the scene ID and `sceneStreams` only, so a remount happens only when the streams really change (e.g. toggling preview-only)
- ⚠️ **Signed stream URLs change on every refetch.** Stash versions with signed URLs (stashapp/stash#6529) add `cid`/`expires`/`signature` query params that the server regenerates whenever it resolves `sceneStreams`. Stash's save-activity mutation (every 10s of playback, and on pause) evicts all cached `findScenes` results, so the feed query refetches and every scene on that page gets new URLs. The `sceneStreams` part of the key therefore comes from `getSceneStreamsKey()` (`src/shared/helpers/`), which drops those three params. Hashing the raw URLs remounted the player, so playback restarted every 10s. Since the player isn't remounted, it keeps the URL it loaded with, which expires after Stash's signed-URL TTL (24h by default)
- The browser's native PiP hover icon is disabled (`disablePictureInPicture`) as it interferes with our menu overlay. Our own PiP support works around this — see [Picture-in-picture](#picture-in-picture)

---

## Gestures

Tapping a slide's video plays, pauses and skips through it, and holding it opens [the hold list](#the-hold-list), to jump or to skim (play or rewind it at a speed until let go of). The hooks `MediaSlide` calls (in `src/shared/hooks/`), over pure helpers in `src/shared/helpers/` (`seek-speed.ts`, `jump-options.ts`, `hold-list-geometry.ts`):

- `useSeeking()`: the seek engine. `seek(speed)` seeks at a speed until `seek(null)`, showing it in the feedback overlay; `isSeeking()`. Used by all the inputs below.
- `useJumps()`: how far a tap skips, the jumps and rates the video offers, and jumping, all through the same code for what happens at the video's ends (see [Jumps and skim rates](#jumps-and-skim-rates)).
- `useHoldList()`: what the hold list does, worked by `useGestureControls()`.
- `useGestureControls()`: pointer input, with `@use-gesture/react`, on the video element, or on iOS on a `div` over it (iOS ignores `user-select: none` on a Video.js video, so a long press there selects text). Elsewhere a `div` under the video (`.gesture-backdrop`) takes gestures too, for the part of the player a video zoomed smaller than it leaves bare. The video stays the target, rather than an overlay as on iOS, so right-clicking it still gives the browser's video menu.
  - **Not while a thumbnail panel's open** (`globalState.thumbnailPanel`): a press on the video then is the panel's (its backdrop closes it). In Firefox, with a mouse or a pen, a click on the timeline frames' backdrop also played or paused the video, though the backdrop's over it and stops its presses (not reproduced in Playwright's Firefox), so the gesture ignores presses then too, however they arrive. See [thumbnail panels](thumbnail-panels.md).
  - ⚠️ **Which third a press is in goes by the player, not the picture.** The video's scaled by its [zoom](#zoom) about its middle, and a press's `offsetX` on it is in its unscaled coordinates, so it's mapped back through `--video-zoom`. Without that, a press on the right of a covering video landed in the picture's middle third and paused it.
- `useShortcutSeeking()`: the arrow keys and Space, or a gamepad's controls for them (see [keyboard shortcuts](keyboard-shortcuts.md)), [the jump and skim lists](#the-jump-and-skim-lists), and a gamepad stick direction or trigger bound to seeking, which seeks at a speed set by how far it's pushed or pressed (`analogSeekSpeed()`, see [gamepad](gamepad.md) § "Analog seeking").

- **Tap** (released within 250ms): the left third skips back, the middle plays/pauses, the right third skips forwards (`useJumps()`'s `skip()`: about a third of a short video, less for long ones, snapping to a nearby marker). Taps come from `pointerup`, as Video.js stops click events on touch devices. No feedback is shown. While a video is paused its big play button covers the middle third, but lets presses through to the video (`pointer-events: none`), where a tap plays it just the same and a hold opens the hold list. It's hidden while the hold list or jump list is open, and while a dialog is (`styled-big-play-button.css`): the guide (`GuideOverlay`, which pauses the video), an action button's side panel, an entity's popover. ⚠️ The rule hiding it is nested in the one showing it on a paused video: on its own it was outweighed by it, so it never hid.
- **Hold** (250ms or more, `holdDelay`), anywhere on the video: opens the hold list where it's held. The video plays on until it's dragged to something. A drag made before the hold registers counts.
- **Speeds**: from 0.1x up to 5x the video plays at that rate ("1.5x", play icon). Otherwise it's paused and its time is moved every 100ms ("10x", or "−4x" for rewinding, with a forward or backward icon, or a pause icon at 0), with the progress bar's thumbnail preview showing above 5 forwards or 2 backwards. Markers and previews have no thumbnails: their players get the `vttThumbnails` stub from `allow-plugin-removal.ts`, whose no-op methods the seeking calls. (It used to have only `src()`, so seeking fast threw on every time update, and letting go threw before the overlay was removed, leaving it stuck.)
- **Feedback**: the overlay shows the speed for as long as it's seeking and is removed straight away (not faded) when it ends.
- **Ending**: letting go restores the video's paused state and playback rate. ⚠️ While seeking, the video is played and paused directly on the `<video>` element and its `pause` events are kept from Video.js (then `handleTechPlay_`/`handleTechPause_` tell Video.js how it was left). Through the Video.js player instead, its big play button shows for as long as a seek pauses the video. It also means seeking bypasses the pause-loading middleware (see [Unloading videos that aren't current](#unloading-videos-that-arent-current)), which is fine as the current slide's video is always loaded. A seek's speed is never the user's playback rate: `MediaSlide` doesn't save rate changes while `isSeeking()`, so other slides keep the user's rate. Seeking never mutes, so mute isn't touched (muting during a hold used to be undone on release).
- **Slide changes**: a gesture belongs to its slide. If the slide stops being current while it's held (the video ended, a shortcut or scrolling moved the feed), the gesture ends there, its video is left paused, and the pointer does nothing more until it's lifted. Otherwise the overlay stayed up and the old slide kept seeking.
- **The ends of the video**: playing or skipping forwards to the end moves on to the next slide. A paused video never fires its own `ended` event, so skipping triggers it. Passing a clip's end timestamp (fixed or random play length) doesn't end the slide while held, as the player is scrubbing; it moves on after release. On a looping video, holding to skip stops at either end of the loop and says so ("End of loop reached"), but only when it started inside the loop: from outside it, it seeks on as on any video. Nor does it stop at the loop's start when it started there or less than 2 seconds past it (`SKIP_BACK_GRACE_SECONDS`), so letting go and holding again goes on past it, as tapping does (see [Looping](#looping)). The loop ends at the end timestamp or, for items without one (markers, previews), the end of the video. It stops just short of the very end because a looping video moved to its end jumps back to its start.
- **Scrolling**: a scroll in the first 250ms (a touch swipe through the feed) cancels the tap.
- **Mouse buttons and lost presses**: only the primary button makes gestures. A context menu opened during a mouse press (e.g. Ctrl+click on macOS) ends the press without a tap, and so does the window losing focus during any press. ⚠️ Otherwise a right-click counted as a tap, and since the context menu takes the release, the press became a hold that seeked until something else ended it. Touch presses ignore `contextmenu`, as a long press can fire one.
- **Cancelled presses**: a `pointercancel`, or the press losing its pointer capture (`lostpointercapture`), ends it without a tap. ⚠️ iOS cancels a touch that moves a little, taking it over to scroll, so its `pointerup` never comes. use-gesture doesn't tell the hook either: before the hold its drag hasn't started (`preventScroll` waits, and a slight vertical movement abandons it). The press used to be left waiting, its hold timer made it a hold, and the video kept seeking after the finger had lifted. In tests, a capture released straight after the press never took effect: capturing and releasing both wait for the pointer's next event.
- **Swiping sideways on the list left open**: ⚠️ the browser takes a quick touch over to scroll, cancelling the press, whichever way it goes. A `touchmove` listener stops it for one going sideways from an option; up or down still scrolls the feed.
- **Dragging off the video** (e.g. over the action buttons) doesn't end a hold: the pointer's captured once the list opens. use-gesture's drag is only there to stop the feed scrolling; where the pointer is comes from `pointermove` and letting go from `pointerup`.

### Jumps and skim rates

The hold list and the keyboard's lists offer the same jumps and rates, worked out from the length of what's playing (`src/shared/helpers/jump-options.ts`), so a short video isn't offered a jump longer than it.

⚠️ **Up is always more and down less**, in every list, like turning something up or down: jumps go from the biggest at the top to the smallest, and rates from the fastest to the slowest.

**Jumps** (`jumpOptions()`):

- **Percentages:** those of 20%, 10%, 5% and 1% of the video that come to more than 1.5 times the longest fixed jump.
- **Fixed lengths:** 5s always, and the longest two of 10s, 30s and 1m that are at most a quarter of the video.
- **One frame**, by the scene's frame rate (30 if Stash doesn't know it), to the middle of the frame, as a time on the edge between two can show either. It pauses the video.
- **Marker:** to the next marker, or back to the one playing (or the one before it, within 2 seconds of its start). With none that way, to the video's end or start. ⚠️ Only for a scene that has markers: never on a marker's slide, which is a marker already.

**Rates** (`skimRates()`): 1.5x, 2x and 4x, if the video lasts at least 2 seconds at them, then steps of about 3 times (10x, 30x, 100x…) up to one that goes through the whole video in around 5 seconds, rounded to one digit: 60x for 5 minutes, 400x for 30, 3000x for 4 hours. A preview-only scene is like any other short video, though taps on it still step between its segments.

**However far a jump goes**, `useJumps()` treats it as a tap's skip: past the end moves on to the next slide, or loops, and before the start goes to the previous one if it's there already.

**A jump or a skip never plays a paused video**, whatever it's made with: it stays paused, showing where it went. Skimming does play it, but only until it's let go of.

- ⚠️ Video.js keeps a poster over a video until it's first played, so with autoplay off a jump in one that hasn't been would look like it did nothing. `useJumps()` marks it as started (`hasStarted(true)`) once it's `seeked`, which hides the poster.

### The hold list

What holding the video opens. Each option's listed only once, as which side the pointer's on, or the skip button chosen, says which way to go. `useHoldList()` works it, `HoldList` (`src/features/playback/HoldList/`) draws it from `useJumpListState`'s `holdList` (`src/shared/state/jumpListState.ts`: a store of its own, as it changes with every move of the pointer, which mustn't re-render the slide), letting presses through to the video, and `hold-list-geometry.ts` has its shape, used for both.

**While it's held it's a list of speeds**, starting at 1x where the video was held:

- Sliding along it chooses a speed. To the right of the middle plays at it and to the left rewinds, until let go of, which leaves the video as it was before the hold. The middle is only 12px either way, and a bit less to come back into, so a finger resting on the edge doesn't flicker.
- In the middle it plays at 1x. The feedback overlay shows nothing there or on 1x, as the list says it already.
- It goes up, so up is more as in the other lists, or down where only that has room. With room for neither its rows get shorter, and if that's not enough (a phone on its side) some speeds between the first and last are left out, as 1x has to stay under the finger.
- Beside the speed it's on are a rewind and a fast forward icon (at 1x, a play icon each way), outlined, and solid for the way it's going. They're the same distance apart whatever the speed's width, as the middle is the same size for all of them.
- The other way from the speeds are **two skip buttons**, back and forward, as far from 1x as the next speed is, and only shown on 1x (or on one of them), as that's where they're reached from. Letting go on one changes the list to jumps that way.

**The jumps are left open to tap**, the smallest where the video was held (some are left out where there isn't room for all, like the speeds). Each jumps the way of the skip button that's solid, as many times as wanted. The buttons stay exactly where they were: tapping the other turns the jumps round. So does swiping a jump the other way (20px or more, straight away or after holding it), which jumps that way as well. A marker's row names the marker it goes to that way, as part of its label. With none that way it's a gap, so the rest don't move, and pressing it does nothing (not even close the list, as the last tap may have been what got rid of it). While a jump's held the feedback overlay says where it'd go, and sliding off it makes no jump. Past the skip buttons is an X: a press on it or anywhere else only closes the list, as does Escape. It also closes when the slide stops being current, the feed scrolls, a thumbnail panel opens or the keyboard's list does.

In [the guide](guide.md) § "Scaling the app" it's drawn bigger, to make up for the app being scaled down. The geometry takes that `scale` (`holdListScale()`: less where there isn't room), so what's pointed at still matches what's drawn.

⚠️ Don't give its rows Bootstrap's class names: `.row` has a negative margin, which put them 15px to the left of where they're pointed at.

### The jump and skim lists

The same jumps and rates for a keyboard, or a gamepad's buttons, as a list in the middle of the video while a key's held (a gamepad's stick or d-pad can open the jumps without one: see [gamepad](gamepad.md) § "Jumping with a stick or the d-pad"). `JumpList` (`src/features/playback/JumpList/`) draws it and `useShortcutSeeking()` works it. With the default keys:

- **Shift: the jump list**, starting on 5s. ↑ and ↓ choose (keys of their own: see [keyboard shortcuts](keyboard-shortcuts.md) § "Modifiers on their own"), and ← or → jumps that far, as many times as it's pressed. The marker's row names the marker either side.
- **Shift+Ctrl (⇧⌥ on a Mac): the skim list.** ← or → skims at the rate chosen while it's held. Letting go of Ctrl goes back to the jump list, whichever was pressed first.
- **Holding ← or →** alone still rewinds or plays at 2x (after 300ms; a tap skips). ↑ or ↓ while it's held opens a **list of speeds**: the rates and 1x, so ↑ is faster and ↓ slower. It works before the 300ms is up too. The skim list has replaced this: it still works, but isn't in the settings, help or guide.
  - **Pressing the other arrow** with that list open goes the other way at the same speed, whether it's pressed before letting go of the first or up to 250ms after. The list stays open for that long.
- Only the selected row has arrows, bold while their key's held. The list of speeds has only the arrow held.
- Any other key closes the jump and skim lists, as Shift was being held for that (typing `?`), as does the window losing focus.
- **They show for at least 400ms** (`doubleTapTime`), however quickly their key's let go of. That's how soon a second tap has to come to be a double tap, so the list never flashes off and on between the two.
- In [the guide](guide.md) § "Scaling the app" it's drawn bigger, up to what fits (`--most-scale`). ⚠️ That's with `scale`, as `MediaSlide.scss` sets the `transform` of everything over the player.

#### Keeping a list open

**Double tapping Shift** keeps the list open (`JumpList.keptOpen`), used the same way without anything held, until Shift's double tapped again, its close button's pressed or Escape is. That's timed from one press to the next, with nothing else pressed between.

- **The close button** looks like the hold list's (`CloseIcon`) and comes after the last option: ↓ reaches it and Enter presses it, or it can be clicked. ← and → do nothing on it. It takes up no room, so the options don't move as it appears. Enter isn't an action of its own, as it's what presses any button (`trigger.isEnter`, never in a text field or dialog).
- **Tapping Ctrl** (⌥ on a Mac) switches between the jump and skim lists. **Holding it** (for 300ms, or while using the list) shows the skim list only until it's let go of. Each list keeps what was selected in it.
- **Other shortcuts do what they always do** and leave it open. The window losing focus does too.
- **It moves to the next slide** with the feed, with what that video offers, as a jump past the end goes there. It's updated on `durationchange`, as a slide can become current before its video's length is known. The slide left keeps the list in the store for the next to take on (`updateKeptList()`).
- It's hidden while the hold list or a thumbnail panel is open, and comes back after.

Tests: `test/e2e/gesture-controls*.test.ts` and `test/e2e/keyboard-seeking.test.ts` (see [E2E tests](testing-e2e.md) § "Running E2E tests"), and `test/unit/helpers/{seek-speed,jump-options,hold-list-geometry}.test.ts`.

---

## Looping

A looping video (the `loop` button, or Stash's own "maximum loop duration" for short videos) loops between where it started (its start position: resume time, random start or a marker's start) and its end timestamp (fixed or random play length) or, without one, the end of the video. The `videojs-abloop` plugin does it: playing on to the end of the loop goes back to its start.

- **It loops on the first frame at the loop's end.** The plugin only checks on `timeupdate`, which browsers send about every 250ms, so it used to play up to that much past the end. The `frameAccurateLoop` plugin (`ScenePlayer/video.js/frame-accurate-loop-plugin.ts`) has it check on every frame shown too, through its own API (`loopRequired()` and `goToStart()`), so when and where to loop is still up to it. Its `timeupdate` check is what's left with no frames to go by (a tab in the background). It can't be subclassed, as the markers plugin is: it's one function, everything in it local.
- **Outside the loop it just plays.** A video scrubbed (or skipped) before the loop's start or past its end plays on from there, so a video started at a random point can still be watched from its beginning. It's `loopIfBeforeStart` and `loopIfAfterEnd` off: with them on, the plugin moved the video back to the loop's start the moment it played anywhere outside the loop, which read as the scrubber being broken. Played on past the loop's end, the video goes on to its own end and loops round from the start of the video (the `<video>`'s own `loop`), and from there plays into the loop again.
  - ⚠️ The plugin still loops a video that's less than a second past the loop's end (its `endMargin`, for a `timeupdate` that comes late), so a scrub to just past the end loops straight back.
- **Skipping back stops at the loop's start**, as it stops at the start of the video rather than going to the slide before: a tap on the left third that would go past it goes to it instead. A tap made at it, or less than 2 seconds past it (`SKIP_BACK_GRACE_SECONDS`, the same as at the start of the video, as the video plays on from it straight away), goes past it. Holding to rewind does the same (see [Gestures](#gestures)).
- **Skipping forwards past the loop's end** goes back to its start, as playing there would.
- **Skimming a loop goes round and round** for as long as it's held. ⚠️ On a slow device a marker's clip can end before the plugin has looped it, and is then played again by `usePlaybackEnd()`, which mustn't stop the skim: it once did, dropping it to 1x with the video still held.

Tests: `test/e2e/gesture-controls-looping.test.ts`, `gesture-controls-markers.test.ts`, and `test/unit/components/frameAccurateLoopPlugin.test.ts`.

### How the shortcuts that seek work

What the seek keys, the lists' keys and a gamepad's sticks do depends on what's held, what's open and how long ago each was pressed. That's all in one state machine, `shortcutSeeking()` (`src/features/playback/shortcut-seeking.ts`): given how things are, what's happened (a press, a release, a stick moving, a timer running out, the page losing focus) and what the video offers, it gives how things are now and what to do (seek, skip, jump, play or pause, start a timer). It does nothing itself, so what happens can be followed, and tested, without a video.

`useShortcutSeeking()` listens for the shortcuts and runs the timers, sending each as an event, and does what comes back. To change what a key does, change the state machine. Only a new kind of input or effect needs the hook changed.

- ⚠️ The list that's open is in `useJumpListState`, as `JumpList` draws it and other things change it (skimming with a stick closes it, and the next slide takes on one that's kept open). So the hook gives the state machine the store's each time, rather than the one it last returned.
- The state is shown in the store before the effects are carried out, as a jump can change slide.

Tests: `test/unit/hooks/useShortcutSeeking.test.tsx`, and `test/e2e/keyboard-seeking.test.ts` and `gamepad.test.ts` with a video.

### Looping part of a video

Holding the `loop` button opens a panel for looping only part of the video (`useCustomLoop()`), in place of looping all of it:

- **A marker:** the panel lists the markers covering where the video is, one without an end lasting [its default length](media-loading.md#marker-length). They're those where it was when the panel opened: kept up to date as the video played on, one could go from under the pointer. With none, the panel only offers a manual loop. Its loop follows edits to the marker, and ends if it's deleted.
- **Manual loop:** from 30 seconds before where the video is to 30 seconds after (less at the video's ends), with a pin on the progress bar at each end (`LoopPins`, `src/features/playback/LoopPins/`) to drag, anywhere along the bar. One dragged into the other pushes it along, 0.1 seconds ahead of it, and leaves it there. They're shared [pins](thumbnail-panels.md#pins), upright until they're less than a pin's width apart, when they lean away from each other so neither hides the other. Each says where it is, to a tenth of a second, while it's hovered over or dragged.

How it behaves:

- **It's the slide's own and isn't saved**, unlike the `looping` setting, so other videos aren't affected.
- **A tap on the button (or the `toggle-looping` shortcut) stops all looping**: the loop, and the `looping` setting if that was on too, so one tap always does it. So does choosing what's looping in the panel again, but that leaves the setting alone.
- **The video goes to the loop's start if it's outside it** when it's chosen, or once a pin's let go of. Otherwise it plays on from where it is. After that it's like any other loop: scrubbed outside it, the video plays on from there.
- **It takes the place of the start position and end timestamp** for everything to do with looping: skipping, seeking, and which timeline frames are greyed out.
- **At the very end of the video** the plugin can miss the loop's end, as the video ends between two `timeupdate`s. So the `<video>`'s own `loop` is off with part of it looping, and `handleOnEnded` goes back to the loop's start. ⚠️ It waits a microtask to, as the offset plugin moves the video to its clip's start straight after sending `ended`.
- **On a marker's slide**, times are kept as the scene's. A manual loop stays within the clip. Looping another marker that reaches outside the clip plays on into the whole scene, and going back to just the marker ends the loop.
- **Previews** have no markers to loop, and turning previews on or off ends a loop, as they're different videos.

⚠️ The pins listen for presses with native listeners, not React's: Video.js and the timeline frames listen on the progress control they're in, which React's handlers run after, so a press on a pin would scrub as well.

Tests: `test/e2e/custom-loop.test.ts`, and `test/unit/components/loopActionButton.test.tsx`.

---

## Timeline frames

Dragging up while scrubbing the progress bar raises a strip of frames from the video, then a grid. It hooks into Video.js's seek bar in two ways: it listens on the progress control with pointer capture (as `MediaSlide` stops `pointermove` leaving it), and once the drag pulls up the frames it ends the seek bar's scrub itself (with `videoWasPlaying` cleared, so Video.js doesn't play the video), so the rest of the drag doesn't move the video. See [thumbnail panels](thumbnail-panels.md) § "Timeline frames".

---

## Markers on the progress bar

A scene's markers show above its progress bar while it's hovered over: a bar for how long each lasts, stacked in layers where they overlap. The names of those playing show below it, each for as long as its marker lasts, whatever others start or end meanwhile. Stash's `markers` plugin makes them, and `src/features/playback/ScenePlayer/video.js/markers-plugin.ts` subclasses it with our changes. The subclass is registered as `markers` in place of Stash's, so Stash's ScenePlayer uses it without knowing.

- **Change how markers show in the subclass**, not by working around Stash's plugin elsewhere. Its private members are made protected when stash-ui is built (see [stash-ui package](stash-ui-package.md) § "Structure"). Call the overridden method with `super` and adjust what it made, rather than copying its body, and mark overrides `override`, so typecheck fails if Stash renames or removes what they override.
- **Layers:** the subclass sets `--marker-layer` on each range, and `--marker-layer-height` on the player, for `ScenePlayer.scss` to position ranges with, and to extend their invisible hitboxes down to the progress bar, so they don't disappear as the mouse moves up to one through a gap.
- **Short markers are widened** to 8px, or they'd be too thin to see in a long scene. Stash's layering goes by when markers start and end, so it's given widened ones as ending where they're drawn to, or they'd overlap. How long 8px is depends on the progress bar's width, so the ranges are drawn again, on new layers, when that changes.
- **Pressing a widened marker, or a dot, plays it from its start.** Pressing any other goes to where on the bar it was pressed, which on these can be outside the marker, so it would neither play nor be named. ⚠️ Markers never get a `click`: the progress bar captures the pointer as it's pressed, to scrub, so listen for `pointerdown` on the marker and `pointerup` on the window.
- ⚠️ **Give Stash's ScenePlayer a new scene object only when the scene changes.** It removes and remakes every marker for a new one, so they can't animate, and one that's hovered over is lost. Ours once made one on every render.
- **Fixes for Stash's plugin** in the subclass: Stash's ScenePlayer could add a scene's markers twice when its data changed (it adds them a frame later, without cancelling an earlier request), so adding a set clears any before it. And a marker's name disappeared as the mouse moved between its hitboxes, so it's shown again on `mouseover`. It also placed ranges for margins at the ends of the bar that ours doesn't have, up to 15px out.
- **A marker without an end** is shown as long as it plays for, [its default length](media-loading.md#marker-length). Our ScenePlayer gives it that end in the scene it passes to Stash's, which would show it as a dot otherwise.
- ⚠️ Dots are still used, for every marker: on a narrow screen (up to 576px), or with Stash's "show range markers" setting off, Stash's ScenePlayer shows them all with `addDotMarker()`.

### Touching the progress bar

Video.js seeks as soon as the bar's pressed, which leaves a finger no way to do what hovering does with a mouse: see the markers without moving the video. So `useProgressBarTouch()` takes touches on the bar before Video.js does (capturing `touchstart`), and gives it each one only once it's clear what it is:

- **A quick tap** (under 250ms, like the video's) seeks there, as the finger's lifted.
- **Moving along it** 5px or more scrubs, from the finger's place, even after holding it still. From there it's Video.js's own scrub.
- **Holding it still** does neither. A playing video plays on.
- **Dragging up** still raises the [timeline frames](#timeline-frames), which pause the video themselves, as no scrub has.

While the UI's auto-hidden a tap only brings it back, but holding and dragging work the same (see [state & config](state-and-config.md) § "UI visibility & auto-hide").

Whichever it is, the markers show from when the bar's touched until a while after it's let go (see [Showing markers while seeking](#showing-markers-while-seeking)). The bar's thicker while it's touched too, so holding it does something in a scene without markers.

⚠️ The knob, time and preview thumbnail only show at the finger once it's scrubbing. Any of them while the bar's only held looks as if the video has moved there, or will once it's let go.

- ⚠️ Nothing on the bar is hovered over by a finger: the touch is kept from the browser too (`preventDefault()`), so it doesn't follow it with mouse events, which made it seek again. Show things for touch with the player's `progress-bar-touched` class.
- ⚠️ **iOS makes the bar match `:hover` anyway**, from a touch on it, or just near it (so without the bar getting the touch), until something else is touched, which left the knob and markers showing once the finger was lifted. Chrome's touch emulation doesn't. The player has `using-touch` from a touch anywhere until a mouse moves: anything shown on the bar's `:hover` must not be with it.
- The visible bar is thin, so its touch area reaches 15px either side of it, over the row of times and marker names under it (but not a marker's scene button).
- ⚠️ Video.js leaves the time at the pointer (`MouseTimeDisplay`) out on iOS and Android, so the hook adds it.
- **Markers played from their start when pressed** (dots, and those drawn wider than they last) can't go by `pointerup`, which comes before it's known whether a touch was a tap. The hook triggers `progressbartap` on the player, with what was pressed, after seeking.

Tests: `test/e2e/progress-bar-touch.test.ts`.

### Showing markers while seeking

Markers also show while the video's moved through without the progress bar: seeking at a speed, or jumping (with a tap, the hold list, the keyboard's keys and lists, or a gamepad), or picking a [timeline frame](#timeline-frames). `useTimelineUse()` is told of each by `useSeeking()`, `useJumps()` and `TimelineFrames`, and by `useProgressBarTouch()` of a finger on the bar, and `MediaSlide` has the class `timeline-in-use` meanwhile.

- **They show at once, but hide with the same animation** as when the pointer leaves the progress bar.
- **They stay for as long as a seek lasts, then as long as the UI takes to auto-hide** (`uiAutoHideDelay`, but at least a second, or 3 seconds with that off), from the last jump or change of speed. Only opening a list doesn't show them.
- **The UI comes back for it if it was auto-hidden**, and doesn't auto-hide during a seek (`globalState.timelineUse`, see [state & config](state-and-config.md) § "UI visibility & auto-hide"). If the user hid the UI themselves, it and the markers stay hidden.
- Scrubbing with the progress bar keeps them shown even if the pointer leaves it (`.vjs-scrubbing`).

Tests: `test/e2e/progress-bar-markers.test.ts`, and `test/unit/hooks/useTimelineUse.test.tsx`.

---

## Marker clips

A marker plays its clip of the scene's video with the `videojs-offset` plugin (its `offset` options are set by `MediaSlide`). The plugin makes the player's `currentTime()` and `duration()` the clip's, so the progress bar and everything reading the time see only the clip.

- ⚠️ **The plugin doesn't move the video to the clip's start.** It only corrects the time on the first `timeupdate` after the video plays, so it used to show, and briefly play, the start of the whole scene first (issue #1). `ScenePlayer` sets where the video starts on the `<video>` element itself when it starts loading (its first `loadstart`): the clip's start plus `initialTimestamp`, which also covers a scene's own start position (resume time or random start). It can't use `player.currentTime()`: until the player is ready, that only moves the video once it can play, by when it has shown its first frame. ⚠️ That's enough for Chrome, but Firefox (and Safari, at least for a plain `<video>`) shows the scene's first frame anyway, so the video is also hidden until it gets there (see [Hiding the frames shown while loading](#hiding-the-frames-shown-while-loading)).
- **The scene's markers aren't shown on a marker's progress bar** (`markers={false}`): it's the clip's progress bar, so the scene's markers would be in the wrong places, and those past the clip's length missing.
- Looping: the plugin pauses at the end of the clip and goes back to its start but doesn't play again, so `MediaSlide` plays it again from an `ended` handler.

### Playing on into the whole scene

Beside a marker's name, under the progress bar, is the scene it's from and a button to play on into it (`MarkerScene`, `src/features/playback/MarkerScene/`). The scene's name is cut short where there isn't room, so the button's always there.

- **It carries on from the same frame**, without loading the video again: `setPlayedClip()` (`src/features/playback/ScenePlayer/video.js/played-clip.ts`) changes the stretch the offset plugin plays, so everything reading the time or length has the scene's. The progress bar is then the scene's.
- **The scene's markers show on the progress bar** while it's the scene's, as on a scene's slide. The slide's own marker is one of them, so it isn't marked any other way. The markers plugin is always loaded: `ScenePlayer`'s `markers` prop only decides whether Stash's ScenePlayer is given the scene's markers, which it updates without reloading the video.
- **The button then goes back to just the marker**, from its start if the video's been played or moved out of it.
- At the scene's end the feed moves on, as for a scene. Looping loops the scene.
- Swiping away and back carries on in the scene, as any slide does from where it was left. A slide scrolled far enough away to be removed starts with just the marker again.
- There's no button with only markers' previews playing, which have no more of the scene.

Tests: `test/e2e/marker-clips.test.ts`, and `test/e2e/gesture-controls-markers.test.ts` for gestures on a clip.

---

## Keeping the progress bar up to date

⚠️ **Video.js can leave the progress bar somewhere the video isn't after a seek while it's paused.** Its seek bar drops updates in two ways, relying on another to follow, which only happens while the video plays:

- `update` is throttled by ignoring any call within 30ms of the last, so the update for a seek that finishes quickly is lost.
- An update made while the last one is still waiting for its animation frame isn't drawn, but the bar's position is recorded as if it had been, so later updates to the same place do nothing either.

Pulling up the timeline frames showed it: ending the scrub and going back to where the video was are two updates in quick succession, and the knob was often left partway along the scrub. The `seekBarRedraw` plugin (`ScenePlayer/video.js/seek-bar-redraw-plugin.ts`) has the seek bar draw the latest update rather than the first, and updates it, unthrottled, each time a seek finishes.

Tests: `test/unit/components/seekBarRedrawPlugin.test.ts`, and `test/e2e/timeline-frames.test.ts` for the timeline frames.

---

## Hiding the frames shown while loading

⚠️ **Firefox always shows a video's first frame once it has loaded, before seeking to where it's meant to start**, and Safari has been seen doing the same with a plain `<video src="…#t=45">`, however the start is set: on the `<video>` element before it loads (as `ScenePlayer` does), once it has its metadata, or with a `#t=` media fragment in its URL. It fires `loadeddata` with frame 0 showing, then seeks, so a marker or a scene with a start position showed the start of its scene for a moment (around 0.4s). Chrome shows the frame at the start first, and so did Playwright's WebKit, despite what Safari did. No way of setting the time avoids it, including Video.js middleware on `currentTime`.

So the `hideStaleFrames` plugin (`ScenePlayer/video.js/hide-stale-frames-plugin.ts`) hides the `<video>` (the `hide-stale-frame` class on the player, `opacity: 0`) from each `loadstart` until a frame shown (`requestVideoFrameCallback`) is from within 0.5s of the video's current time. A seek yet to happen already shows as the current time, so Firefox's frame 0 doesn't count. The player's black background shows instead, or the poster. When the video is shown again it fires `videoshown`, and `player.videoHidden()` says whether it's hidden.

- It covers every load: the first, and the pause-loading plugin's reload of a video that was unloaded (below). A browser without `requestVideoFrameCallback` doesn't hide it.
- ⚠️ **Firefox sometimes stops calling a video's frame callbacks altogether**, even fresh ones and once it's visible again, while the video carries on playing. This was seen after the pause-loading plugin reloaded a video. Waiting only for a frame left the video hidden, showing black, for as long as it played, and with no play button, since Video.js rightly had it as playing. So it's also shown once it has played on 0.25s without seeking (`timeupdate` while neither paused nor seeking): those frames can only be from where it is. A frame callback asked for before a reload isn't trusted to come either, so each `loadstart` asks for one afresh.
- In Chrome the first frame shown is the right one, so it's shown straight away.
- To check which frames a browser shows, log each frame's `mediaTime` from `requestVideoFrameCallback` along with the video's `currentTime`. Screenshots are too slow to catch it.

Tests: `test/unit/components/hideStaleFramesPlugin.test.ts`, and `test/e2e/marker-clips.test.ts` that the video is shown once it plays (the E2E tests run only in Chromium, which doesn't show the stale frame).

---

## Unloading videos that aren't current

When a slide stops being current, `MediaSlide` calls `player.cancelLoading()` (`ScenePlayer/video.js/pause-loading-plugin.ts`) so the rendered slides around it stop downloading. It pauses the video, shows its current frame as the poster, then clears the video's `src`. Playing or seeking it through Video.js loads it again (the plugin's middleware calls `enableLoading()`). The frame stays as the poster until the video is playing and shown again (`videoshown`, see [Hiding the frames shown while loading](#hiding-the-frames-shown-while-loading)), so neither Firefox's first frame nor the black background shows in between. If it's moved while still paused (a [jump](#jumps-and-skim-rates)), the poster goes once it's there.

- ⚠️ **The source is unloaded a moment after `cancelLoading()`**, once the frame is showing as the poster. Enabling loading in the meantime calls the unload off, and hides the frame poster straight away, as the video still shows the same place. It used not to do either: going back to a slide straight after leaving it unloaded the video while it was current, stopping it, and later the poster (still fading in, and a few frames behind) showed over the playing video for a moment.
- ⚠️ Calling the `<video>` element's own `play()` bypasses the middleware, so it doesn't load an unloaded video ("The element has no supported sources").

---

## Moving to the next or previous slide

Moving from one slide to the next should go straight from one video to the other, with nothing between them. The next slide's video loads its metadata ahead of time (`preload`), so it usually has a frame to show before the slide is moved to.

- ⚠️ **A video that hasn't started is hidden only while there's a poster** (`ScenePlayer.scss`, for an iOS bug where the video shows over the poster). It used to be hidden whenever it hadn't started, and with autoplay on there's no poster, so the next slide's loaded frame was hidden until it played: the black background flashed up between the videos.

- **The slides either side of the current one are dimmed** (`MediaSlide.scss`), as their edges can show, e.g. under a mobile browser's controls. A slide scrolled to fades the dimming out over 1s as it becomes current, so it doesn't pop in, but one jumped to (an instant `scrollToIndex()`, as the shortcuts do) loses it straight away: `VideoScroller` gives that slide the `jumped-to` class, which turns the transition off. Scrolling to another slide clears it.
- ⚠️ The dimming's selector has `:not(.currentlyScrolling)`, but nothing sets that class: the fade comes from the slide becoming current part way through the scroll.

Tests: `test/e2e/next-slide.test.ts`.

---

## Zoom

How large a slide shows its video: one of five zoom levels. Tapping the `zoom` action button (or the `cycle-zoom` shortcut, `z`) changes to the next level the video offers, wrapping round, and says which in the feedback overlay ("Zoom level 3 - Fits window without cropping", from `useCycleVideoZoom()`); holding the button opens a panel of all five. The level picked is saved (`tvConfig.videoZoomLevel`, in Stash's config with the other settings). Logic in `src/features/playback/video-zoom.ts`, measuring in `useVideoZoom()` (`src/shared/hooks/`).

| Level | Size                                               | Offered when                                                  |
| ----- | -------------------------------------------------- | ------------------------------------------------------------- |
| 1     | Actual size: one video pixel to one device pixel   | it's at most 85% of the fit size                              |
| 2     | Between actual size and fit (their geometric mean) | level 1 is offered and fitting is at least 1.6 times its size |
| 3     | Fits the player without cropping                   | covering is at least 1.05 times its size                      |
| 4     | Between fit and cover (their geometric mean)       | covering is at least 1.6 times the fit size                   |
| 5     | Covers the player                                  | always                                                        |

- **A level a video doesn't offer isn't used for it, but stays saved.** The video uses the offered level nearest in size to the saved one (`resolveVideoZoomLevel`: by size, then place in the list, then the smaller), and the next video that offers the saved level uses it again. Actual size bigger than fitting counts as fitting when finding the nearest, so a large video saved at level 1 or 2 is fitted rather than covering.
- **The panel lists all five levels**, like the `resolution` button's: the level the video is shown at is highlighted (`primary`), the saved one has a pin, and those the video doesn't offer are greyed out. Choosing a greyed-out one still saves it, for the videos that offer it. The button is active while the video isn't covering (level 5, the default).
- **How it's shown:** the video (and its poster, and the screenshot shown before the player loads) is always `object-fit: contain`, then scaled by `--video-zoom`, which `MediaSlide` sets to the level's size relative to fitting. A `clip-path` keeps a scaled-up video within its player. ⚠️ A `clip-path` only hides what's outside, which still makes the page wider and gives it a horizontal scroll bar, so each slide also has `overflow: clip` (not `hidden`, which would make it a scroll container). Stash's player clips its own video (its `.video-wrapper`), but not the screenshot shown in its place while the feed scrolls (`loadingDeferredPreview`), so the page grew wider for a moment on each slide change. ⚠️ The video only eases into a new size (0.25s) just after the user picks a level (`useAnimateVideoZoom()`, which puts `zoom-animating` on the slide). Any other change, like the window being resized, shows straight away: easing into each new size while the window was dragged made the video lag behind it. ⚠️ For that, the player's new size is rendered in the frame it's laid out in: `useVideoZoom()` renders it with `flushSync` from its ResizeObserver's callback, which runs after layout and before paint. React otherwise rendered it after the frame was painted, so each frame showed the player's new size at its old size's scale, and dragging a wide window narrow quickly showed the video nearly fitted for a moment before it caught up. (`useResizeObserver()` passes the observer's entries to tell its calls apart: its first call is in a layout effect, where `flushSync` can't render and React warns.) The hook notices the level change while rendering, not in an effect, so the transition is on in the same render as the new scale. A render later, the scale would already have changed without it. The slide shares its zoom with its buttons through its `mediaItemState` (`videoZoom`, kept in step with the `values` prop).
- **Sizes:** the video's size is its scene file's until the player loads the stream, then the stream's (`videoWidth`, updated on `resize`), as a transcoded stream can be smaller than the file. It fits in and covers the player (`player.el()`), not the slide itself, though the player fills its slide. ⚠️ Stash's style makes a portrait video's player (`.VideoPlayer.portrait .video-wrapper`) leave room below it for Stash's nav bar (`max-height: calc(100vh - 4rem)`). `ScenePlayer.scss` overrides it; before it did, covering a portrait video left a black bar at the bottom of the slide. Both are measured with `offsetWidth`/`offsetHeight`, which the viewport rotation doesn't change. A video turned sideways (see [Rotation](#rotation)) is fitted by its height for its width.
- ⚠️ Before the player's measured, or for a scene file without a size, every level is offered at the fit size.

- Gestures go by where a press is across the player, whatever the zoom (see [Gestures](#gestures)).

Tests: `test/unit/helpers/video-zoom.test.ts`, `test/unit/components/zoomActionButton.test.tsx`, `test/e2e/zoom.test.ts`.

---

## Rotation

A slide's video can be turned by quarter turns on its own, for a video recorded sideways, with the `rotate` button (its `target: "video"` setting, or its hold panel; see [action buttons](action-buttons.md) § "Rotate Button"). The whole page is turned by the viewport rotation instead (see [state & config](state-and-config.md) § "Viewport rotation").

- **Only for that slide:** `MediaSlide` keeps it in its own state and shares it with its buttons through its `mediaItemState` (`videoRotation`: the rotation and its setter). It's gone once the slide's unmounted.
- **How it's shown:** the video (and its poster, and the screenshot shown before the player loads) is turned by `--video-rotation` before it's scaled by `--video-zoom`, about its middle. Turned sideways, the slide gets `video-sideways` and its box is the player's height by its width, centred (`--video-frame-width`/`--video-frame-height`, the player's size from `useVideoZoom()`), so that turned it fits the player. Zoom then works out its levels for the turned video's size, and the zoom's `clip-path` (in the box's own coordinates) still keeps it within the player.
- **Gestures** map a press on the turned, scaled video back to where it is across the player (`pressAcrossPlayer()` in `useGestureControls`), so tapping the left of the screen still seeks back.

Tests: `test/unit/components/rotateActionButton.test.tsx`, `test/e2e/viewport-rotation.test.ts`.

---

## Picture-in-picture

The `picture-in-picture` action button (and the `p` shortcut) puts the current slide's video into the browser's PiP window, and PiP then follows the feed. Helpers live in `src/features/playback/picture-in-picture.ts`, hooks in `src/features/playback/usePictureInPicture.ts`.

- **Support:** the button hides itself unless `document.pictureInPictureEnabled` is true. That's false on Firefox Android, Android WebView, Firefox before 153, and when a permissions policy blocks PiP.
- **`disablePictureInPicture`:** every player has it set (see above), and it also blocks `requestPictureInPicture()`. Video.js 7 then returns `undefined` instead of a promise. `enterPictureInPicture()` clears it just before the request and restores it when that player fires `leavepictureinpicture`. ⚠️ Don't restore it any earlier: setting it while the video is in PiP closes the PiP window.
- **User gesture:** entering PiP from nothing has to come straight from a click or keypress handler. So the button and the shortcut call `togglePictureInPicture()` synchronously, not through state and an effect.
- **Not-yet-loaded video:** if the first request fails for a video that isn't playing (typically no metadata yet: never played, or unloaded by the pause-loading plugin), `togglePictureInPicture()` plays it, waits up to 5s for `loadedmetadata`, and retries once. The retry relies on the click's transient activation still being valid (about 5s in Chrome and Firefox), hence the timeout. If PiP still can't start, the button opens its side panel asking the user to play the video first; the `p` shortcut only logs the failure. A failed request restores `disablePictureInPicture` straight away.
- **Following the feed:** `useFollowPictureInPicture()` (called by every `MediaSlide`) moves PiP to the current slide's player when it becomes current (or its player is created) while another video is in PiP. Moving PiP needs no user gesture: the spec only requires one when nothing is in PiP yet. `document.pictureInPictureElement` goes straight from the old video to the new one, so `usePictureInPictureActive()` never sees a gap. If a browser refuses the hand-off anyway, PiP is closed so it isn't left showing the previous, now paused, video.
- ⚠️ **The new video must have metadata:** browsers refuse PiP for a video at `readyState` `HAVE_NOTHING` (`InvalidStateError`), which is common for a slide that has only just become current. The hand-off waits for `loadedmetadata`; until then the PiP window keeps showing the previous video. For the same reason, a slide that stops being current while its video is in PiP defers `cancelLoading()` (which clears the video's `src` and would close PiP) until that video leaves PiP.
- **Media Session:** while a video is in PiP, the current slide registers `nexttrack` / `previoustrack` handlers (calling `goToItem`), which Chromium shows as buttons in the PiP window. They're only registered while in PiP so OS media keys don't drive the feed otherwise. Stash's ScenePlayer `mediaSession` plugin, which would register handlers for every player, is removed for this reason. The handlers are global; hand-over between slides relies on both slides' `isCurrentVideo` changing in the same commit (see [keyboard shortcuts](keyboard-shortcuts.md) § "Rating shortcuts" for the same pattern).
- **Hidden page:** PiP is usually watched with the tab in the background, where a smooth scroll may never finish. `VideoScroller.scrollToIndex` therefore always scrolls instantly while `document.hidden`. Otherwise auto-advance would move `currentIndex` but not the virtualizer's rendered window, and slides beyond the overscan buffer would never mount.

---

## Casting

The `cast` action button plays the current slide's video on another device, with AirPlay or a Chromecast. It replaces the buttons Stash's player adds to the control bar. `useCastMethods()` (`src/shared/hooks/`) gives the ways there are to cast.

- **Support:** the button hides itself unless there's a way to cast, so it goes by each one's own signs:
  - **AirPlay:** the browser has `WebKitPlaybackTargetAvailabilityEvent` (Safari, and every browser on iOS), and hasn't said there are no devices. It needs no Stash setting, though Stash's own button does. ⚠️ Safari only looks for devices for a video with a `webkitplaybacktargetavailabilitychanged` listener on the video element itself, and Video.js replaces that element when it changes tech, so the hook listens to the new one on `loadstart`.
  - **Chromecast:** the plugin has found devices. It needs Google's Cast API, which only works in Chromium browsers. `App.tsx` loads it, unless Stash's "Enable Chromecast" interface setting has been turned off (never having set it counts as on, as in Stash's ScenePlayer). ⚠️ ScenePlayer is told the setting's off, as it would load the API again for every slide, each time replacing the one the Chromecast is connected with. The config it's given is memoised in `App.tsx`, as it redraws a scene's markers (which vanish for a frame) whenever the config's `ui` is a new object.
- **Choosing:** with one way to cast, pressing the button opens the browser's device picker. With both, it opens a side panel to choose between them. The pickers also stop casting, so the button does the same while casting, with its icon filled in.
- **User gesture:** the pickers have to be opened straight from a click handler, so the button calls `openPicker()` synchronously.
- What's known about devices is shared by every slide (`useCastDevices`), so a new slide's button shows straight away. Whether AirPlay is in use is each video's own.
- ⚠️ Whether AirPlay carries on from one slide's video to the next is up to Safari.

### Chromecast following the feed

A connected Chromecast plays the current slide's video, moving on with the feed. There's one Chromecast session for the page, controlled by whichever player's video is on it (`src/features/playback/chromecast.ts`), and `useFollowChromecast()` (called by every `MediaSlide`) says whose that is.

- **Only the current slide's player can use it.** Stash's ScenePlayer puts the Chromecast first in every player's `techOrder`, and its plugin then plays any video that loads while it's connected there, including a slide's loaded ahead. So players start with `["html5"]`, and `takeChromecast()` adds the Chromecast to the current one's.
- ⚠️ **The old player lets go before the new one takes over, and before it's paused.** Both control the same TV, so pausing a player still on it pauses the next one's video. `useFollowChromecast()` therefore has to be called before the effect that pauses a slide's video, and `takeChromecast()` makes whoever has it let go first, as effects run in slide order, whichever way the feed moves.
- ⚠️ **Not with `player.src()`:** Video.js only changes what's playing a video a moment after it. `reloadTech()` does it straight away with the player's private `src_()`. It also clears `changingSrc_`, which Video.js otherwise leaves on for long enough that a `play()` straight after could never happen. The plugin's own reloading on connecting and disconnecting (`_reloadTech`) is replaced for the same reasons.
- **Where it starts:** where the video had got to, or its start position. It's given to the Chromecast as a time in the whole scene, so a marker plays its clip.
- **The TV isn't stopped in between:** the last video plays on until the next one has loaded.
- The plugin disconnects 10s after a video ends. Moving on from it calls that off, and a looping video is played again, as the Chromecast doesn't loop.
- ⚠️ **There's no `<video>` element while it's on a Chromecast**, and coming back makes a new one. `ScenePlayer`'s `refVideo` is then the plugin's element, so taps and holds on it still work. Listen to the player rather than the `<video>` for anything that should work while casting.
- `completeChromecastTech()` adds the methods Video.js calls that the plugin's tech lacks. Without them, changing `preload` or `loop` while casting threw, taking the feed down.
- ⚠️ The tests use a stand-in for Google's Cast API, so they don't cover how a real Chromecast behaves.

---

## Source Selection

Stash's ScenePlayer hands the scene's streams to the Video.js `sourceSelector` plugin (`source-selector.ts` in stash-ui): `setSources()` loads `sources[0]` as the default, and its control-bar menu switches between them. Stash TV hides that menu (CSS + the `controlBar.children` override in the `beforesetup` hook) and drives the plugin directly instead:

- `src/features/playback/ScenePlayer/video.js/source-selector-access.ts` — typed access to the plugin's runtime shape. Its `menu`/`items`/`selectedSource` are TypeScript-private in Stash's declarations but stable at runtime; the file re-applies the shape once, at its access boundary (`as unknown as`), rather than patching stash-ui.
- Reading streams: `getVideoSources(player)` / `getSelectedVideoSource(player)` — or `useSceneStreamSelection()` (`src/shared/hooks/`), a hook wrapping them that re-reads on `loadstart`. The current stream indicator in the control bar (`.right-controls`, rendered by `MediaSlide`) and the resolution action button both use it.
- Applying preferred resolution: `useSyncPlayerWithPreferredStream()` owns the source-switch workflow for slide-level propagation.
- Switching: `switchSceneStream(player, source)` performs a paused-state-preserving source swap: it updates the plugin menu selection, loads the new source, restores `currentTime` on `canplay`, and only calls `play()` if the player was already playing. This avoids starting playback on preloaded offscreen slides when preferences are applied. `switchSceneStream(player, source)` is a thin alias used by UI code. Sources passed here must come from `getSceneStreamOptions` for the same player (matching is by reference).
- `ScenePlayer/index.tsx` wraps `player.sourceSelector` (`addSourceSelectorWrappers`): its `setSources` interception reverts preview URLs (see quirks table) and moves the user's `preferredStreamLabel` (tvConfig, set by the resolution action button) to the front of the list so the plugin loads it as the default. Before that it puts the rest in order for [the screen's size](#streams-and-the-screens-size). Applying the preference by _playing_ the stream instead would start playback on preloaded adjacent slides.
- ⚠️ When a stream won't play, the plugin loads the next one, but plays it only if the player was made to autoplay or has already played. A video whose first stream failed just as its slide was gone to would stay paused, so the same wrapper has it play whenever the video was meant to be playing. `player.paused()` can't tell it that, as loading a stream pauses the player without a `pause` event.

### Preferred Stream Propagation Across Rendered Slides

The resolution action button generally only updates `tvConfig.preferredStreamLabel`; the exception being if the video
is out of sync with the preferred stream.

- `MediaSlide` used `useSyncPlayerWithPreferredStream(enabled)`; the hook applies changes via `switchSceneStream(...)`.
- Scope: apply to the current slide and rendered next slides only (`index >= currentIndex`) _at the moment the preference changes_; rendered previous slides are intentionally left unchanged.

⚠️ Components displaying stream state should refresh on the player's `loadstart` event — source switches (manual selection, error fallback, new scene) don't emit anything more specific.

⚠️ Stream labels come from the Stash server (`internal/manager/scene.go`): "Direct stream", an optional "MKV", then "{MP4|WEBM|HLS|DASH} {4K (2160p)|Full HD (1080p)|HD (720p)|…}". Persist labels, not URLs — labels are stable across scenes, URLs are per-scene. In scene/marker preview mode `sceneStreams` is replaced by a single synthetic "Direct stream" entry, so stream UIs see exactly one option there.

---

## Loading feedback

When the current video isn't playing, a message under the spinner says why, as far as we can tell, with buttons for what can be done about it. It's in `src/features/playback/LoadingFeedback/`:

- `LoadingMonitor` (`loading-monitor.ts`) watches one player, checking it every 500ms.
- `getLoadingMessage()` (`loading-message.ts`) picks the message from what it's found. It knows nothing of the player.
- The other files each work out one of the signals below.

**Never state a guess as a fact.** A message is only as definite as what's behind it: "is" when it's certain, "probably" or "seems" when the evidence is good, and otherwise no cause at all.

- It's only for the current video, while it's meant to be playing: not while paused, casting or in a background tab. But the monitor listens from when the player's made, as the next slide's video may have loaded, or failed, before it's gone to.
- ⚠️ **Whether it's stuck is judged by whether its position moves**, not by the player's events. Not every browser says it's waiting while it first loads, and Stash's player fires `pause` and `seeking` itself when it loads a stream from a new place.
- Moving the video (a seek, skim, jump or loop) or changing its stream starts the wait again, and what was measured before is dropped, as Stash often has to restart the conversion. Seeks to where the video already is don't count: browsers and Stash's player make them as it starts.
- Video.js's own error text is hidden. It would also flash up as each stream is tried.
- **Previews** are presented as the scene's direct stream, but with the original file's details. So for them no speed is noted, no reason is given, and no lower quality is offered.

### Loading messages

| When                             | What it says                                                                                                   |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Waited 3s                        | That it's converting or preparing, that the connection seems slow, or only that it's still loading             |
| 5s                               | The same, with buttons                                                                                         |
| 10s                              | The same, and that it's taking a while                                                                         |
| Stopped twice within 30s         | That Stash can't convert it fast enough, that it's arriving too slowly, or only that it's loading too slowly   |
| Too slow for 12s                 | That Stash can't convert it fast enough, or only that it's loading too slowly                                  |
| Waited 3s with 5s or more loaded | That the device seems to be struggling                                                                         |
| 4s, for a slow seek              | That the [browser is slow to get there](#videos-that-are-slow-to-seek), or that the quality's being lowered    |
| Played 2s without a new frame    | That the [browser isn't showing a picture](#videos-that-are-slow-to-seek), or that the quality's being lowered |
| 12s, past the start              | The same as before, with a button to play from the start                                                       |
| It won't play                    | [Why it failed](#when-a-video-fails)                                                                           |

- While the original's being seeked the first message waits until 4s, when it's known whether that's what's slow. The device isn't blamed then, however much is loaded.
- **Converting** is said only if the stream needs work from Stash, and either its chunks were slow to start or the connection is known to be fast enough. The reason the video needs converting ("WMV videos usually need converting…") goes under it, if the direct stream was missing or wouldn't play.
- **A waiting message goes once the video moves.** The one for a video that keeps stopping stays until it's played smoothly for 10 seconds or is dismissed, or its buttons would keep vanishing.
- A message stays for at least 2 seconds before another replaces it.

### Videos that are slow to seek

Some browsers take seconds or minutes to get to part of some videos, though the server and connection are fine. As videos start from their saved position by default, that can be every time one's opened.

- **The known case is Firefox on Macs with HEVC.** It only starts decoding from IDR keyframes, and many files have one at the start and then only CRA ones ("open GOP"). So it reads through the file and decodes from the start: 20s rather than 50ms in a 10-minute test video (Firefox 162), and minutes in big ones. Every later seek in it is as slow.
- **It's told by what the browser says, not by which browser it is or what's in the file** (`slow-seek.ts`). After 4s of seeking, either it has what's needed there (it has stopped loading, or has 3s past there), or more keeps arriving and none of it's for there. Over a slow connection, a good file had some of what's there within 3s, even at 50KB a second. Only the direct stream is judged, as the others load differently.
- ⚠️ **In an MKV, Firefox gives up on the picture instead.** It reads on to the end of the file (30s for 570MB), then says it's there and plays on with the sound and a black picture. That's at once if the rest of the file is short or already loaded, so there may be no slow seek to notice. `seeking`, `readyState` and `currentTime` all look fine, and there's no error. The sign is that `getVideoPlaybackQuality().totalVideoFrames` stays the same for the first 2s of playing (`checkForNoPicture()`). It's then treated as a slow seek is, going back to where the picture was lost.
- ⚠️ **Frames aren't counted in Safari**, which was seen to report none for 40s of a video that was showing.
- **A stream that Stash re-encodes avoids it**, as it starts with a keyframe wherever it's started from. ⚠️ One that's only repackaged doesn't: it never played. `getLighterStream()` (`lighter-stream.ts`) picks a re-encoded MP4, up to 1080p, or HLS if there's none (Safari).
- **It switches by itself only if a weak server should start soon and keep up**, and asks otherwise. That's worked out from the codec, size and frame rate, with numbers timed on a 4-core Xeon E3-1280 with no graphics chip. It takes no account of 10-bit colour, a very high bitrate or a busy server. It also asks first if the original was picked by the user, or was gone back to as the other stream wouldn't play.
- **The one it asks about** is the sharpest that most servers should keep up with: 1.4 times what that one could manage, but no lower than 480p. If the server's been seen not to [keep up](#videos-that-fall-behind) lately, both go by what it managed instead.
- ⚠️ **`playSceneStreamFrom()` switches it, not Stash's menu**, which has Stash convert it from the start first, and only then from the right place. It also drops the start position that Video.js keeps until the video can play, which would move the new stream to 0.
- **Play from the start makes the player again**, as Try again does, but ignoring its start position. ⚠️ Setting `currentTime` to 0 can wait for the seek that's stuck (36s in a 2GB file). It isn't offered for a slow seek in a marker's clip, whose start is as slow to get to.
- ⚠️ **Playwright's Firefox (153) doesn't show the problem**: it can't decode such a file at all. Use an installed Firefox on a Mac.

### Originals that Safari can't play

Safari can't play some types of file, such as MKV. Other browsers turn one down as soon as they see its start, but Safari downloads all of it first: 20s and 691MB over a fast network, each time it's opened, before Stash's player goes on to HLS. Stash says the direct stream is an MP4 whatever it is, so nothing stops it being tried.

- **`skipUnplayableOriginal()` (`skip-unplayable-original.ts`) fails it straight away**, with the error Safari would end up giving, so everything after that is as it was.
- ⚠️ **The file's type isn't enough to go by**, as Stash sends an MP4 transcode in its place if it's generated one. So it asks for one byte of the direct stream and looks at the `Content-Type`. If that can't be had, Safari's left to try.
- ⚠️ **Only in Safari's engine** (which every browser on iOS uses). `canPlayType()` isn't relied on elsewhere, as others turn a file down quickly anyway, and may play one they say they can't.

### Streams and the screen's size

There's no point in Stash converting a video to more than the screen can show, so `getSharpestUseful()` (`screen-size.ts`) limits it to the smallest size that fills the screen, in the screen's own pixels. A size 85% of that counts, so 720p does for a 1366×768 screen.

- **It's used wherever we choose the converted stream**: for a [slow seek](#videos-that-are-slow-to-seek), a video that [falls behind](#videos-that-fall-behind), the lower quality offered, and the order Stash's player tries streams in when one won't play (`orderStreamsForScreen()`). Otherwise a phone would be sent a 4K MKV converted at 4K.
- **Never for a stream the user picked**, nor for one that isn't re-encoded, which costs the server little.
- It's for whichever way up the video is bigger, as a phone can be turned. So a portrait video on a desktop may get more than it needs.
- Zooming a video to cover the screen can show fewer of its lines, larger. That isn't allowed for.

### Videos that fall behind

A converted video plays badly if it arrives slower than it plays. `KeepingUp` (`keeping-up.ts`) notices, for streams that Stash re-encodes.

- ⚠️ **The browser doesn't say.** In Firefox the picture freezes or drops most of its frames while `currentTime` creeps on and `readyState` stays at 4. So it goes by how far the video got over the last 12s of playing: less than 80% of what it should have is too slow. Pausing, seeking and hiding the tab start that again, and the time it takes to start playing doesn't count.
- ⚠️ **Stash sends an MP4 it's converting in blocks of about 250 frames** (8s at 30fps), and Firefox stops in the last block until the next comes, with seconds of it left in `buffered`. So that much is taken off what's loaded (`getPlayableAhead()`), or the device would be blamed.
- **How fast it arrives is timed from one block to another.** Going by all that came since it started playing gave over 1 for a server that managed 0.7, as the first blocks came close together.
- **If we chose the quality** (for a [slow seek](#videos-that-are-slow-to-seek)), it goes on by itself with the sharpest that should keep up at that speed, from the same place. With none, it offers the original from its start.
- **If the user did**, it's theirs to change: it only says so, and the lower quality offered is one that should keep up, if any would.
- **Stash is only blamed if the connection's known to be fast enough**, as a slow one looks the same.
- **What the server managed is kept for an hour** (`server-speed.ts`, in memory), to start the next video with something easier. It isn't noted if the connection's slow or another slide is loading. It's in the same terms as the estimates: how much work the stream is, times how fast it came.

### What Stash does to each stream

`getStreamWork()`:

| Stream                          | What Stash does                                                                                    |
| ------------------------------- | -------------------------------------------------------------------------------------------------- |
| Direct stream                   | Sends a file as it is                                                                              |
| MKV                             | Repackages the video and converts the audio                                                        |
| MP4 or WebM, with no named size | Repackages H.264 (MP4) or VP8 and VP9 (WebM), and re-encodes anything else                         |
| MP4 or WebM, with a named size  | The same if the video's **longer** side is within the size's shorter one, and otherwise re-encodes |
| HLS, DASH                       | Always re-encodes                                                                                  |

- ⚠️ So a named size usually means re-encoding, even at the video's own size: "MP4 Full HD (1080p)" of a 1920×1080 H.264 file is re-encoded.
- ⚠️ **"Direct stream" isn't always the original.** Stash sends a transcode it's generated if it has one. If the size of the video playing isn't the file's, no speed is worked out from the file's bitrate.
- Safari is only offered the direct stream, HLS and DASH.

### Chunk timings

Stash doesn't answer a request for an HLS or DASH chunk until it's converted. So the browser's own timings of the request (`PerformanceObserver`) tell converting from a slow connection: the wait for the first byte is the server's, and the download after it the connection's. This is the only sign of a slow conversion in Safari, whose own player fetches the chunks. It works there on both macOS and iOS.

- A wait counts as converting only above 500ms, as Stash hands chunks out every 200ms. A download is slow if it takes longer than the chunk's 2 seconds of playing. It's judged by the last three chunks, and needs at least two.
- ⚠️ Timings of 0 mean the browser hid them, as the stream is from another origin. They're unknown, not instant.
- ⚠️ Safari doesn't give a response's status, so a chunk of under 1,000 bytes is taken to be an error's text.
- ⚠️ **Don't use the bandwidth `@videojs/http-streaming` reports.** It counts the wait as part of the download, so a slow conversion looks like a slow connection.
- A chunk's timings come only once it's arrived, so they don't explain the first wait. MP4 and WebM are one long download, so have none.

### How fast the connection is

Noted for the whole feed from what's downloaded anyway (`connection-speed.ts`): how fast the direct stream's buffer grows, times the file's bitrate, and the size of each chunk over its download time.

- ⚠️ **The speed of a video that's playing well is only a minimum**, as browsers stop loading once they've enough. It can show that the connection's fast enough, but never that it's slow. Only a direct stream that ran out, or a slow chunk, shows that, and neither counts while another slide is loading too.
- It's forgotten after 5 minutes, when the browser goes offline, or when it says the kind of network changed (Safari doesn't).
- What a converted stream needs is worked out from its chunks. Until there are some, it's taken to be twice the original's bitrate.

### When a video fails

`findFailureCause()` works out why.

- ⚠️ **Never repeat a request for a converted stream or a chunk to find out why it failed.** It can start another conversion, or stop and restart the one that's running. Only one byte of the direct stream and the HLS or DASH playlist are asked for.
- The direct stream gives 404 if the file's missing. No other stream says so.
- A playlist's 503 means that Stash has no cache folder set, or isn't converting videos at the moment.
- ⚠️ **A failed chunk is no error to the player**, in any browser: it asks for it again forever. So the video has failed once a chunk has failed twice and what was loaded before it has run out. One that took Stash's 15 second limit timed out.
- ⚠️ **A failed HLS playlist clears the player's error** just after it's raised, with another `loadstart`. So the `error` event is listened for, rather than reading `player.error()` later.
- While Stash's source selector is going on to the next stream, the video hasn't failed: its `error` listener runs before ours, so by then the selected stream has changed.
- ⚠️ **A stream can fail before its `loadstart`**: an HLS playlist's error often comes first on a slow device. So which stream is being tried is noted when the one before it fails, not only at `loadstart`, or the last stream's failure looks like going on to another and the video's said to be loading for ever.

### The buttons

- **Skip** isn't shown on the last item.
- **Try 720p** (or the next size down) is shown only if it may help: not for a video that's only being repackaged, unless the connection's slow, as a smaller size has to be re-encoded. It's for this video only, and doesn't change the preferred stream. ⚠️ Stash's source selector stops trying other streams once one's been picked, so if this one fails the monitor goes back to the one before.
- **Keep my place, lower quality** and **Play from the start** are for [videos that are slow to seek](#videos-that-are-slow-to-seek). The second is also shown after 12s of any other wait past the video's start.
- **Try another version** picks a stream in another format.
- **Try again** makes the player again, through an attempt number in `ScenePlayer`'s `key`, and carries on from the same place. ⚠️ Picking the same stream again does nothing.

---

## Working with the Player

1. Our ScenePlayer wraps Video.js (via Stash's) — customise via the props above or Video.js plugins/options, not by editing Stash's component
2. Current player tracked via `VIDEO_PLAYER_ID` (see above); query playback time with `getPlayerPosition()`
3. Changes to which plugins load go through the `beforesetup` hooks — see `allow-plugin-removal.ts` first
