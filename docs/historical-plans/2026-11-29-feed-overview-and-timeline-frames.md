> Frozen implementation plan, written 2026-11-29 before implementation, after interactive mockups were reviewed. Deviations are marked inline.

# Feed overview and timeline frames

## Context

The browser's scroll bar shows how far through a channel the user is. It doesn't fit the rest of the UI, and it shifts the layout when it appears. Mockups of eight alternatives were reviewed, and the user picked a filmstrip that pulls out into a grid. Two interactive prototypes then settled the design. One is for the feed ("feed overview"). The other applies the same gesture to the current video's progress bar ("timeline frames").

### Feed overview (decided)

- **Handle:** a small handle on the right edge (the left with the left-handed UI) replaces the scroll bar. Its height on the screen is the current position in the channel. It's shown only while the UI is, fading with it.
- **Jump:** dragging the handle up or down shows a bubble with the screenshot, title and position you'd land on. Letting go plays that item straight away.
- **Strip and grid:** dragging the handle, or anywhere on that edge, into the screen pulls out a strip of thumbnails one column wide, centred on what's playing. The video keeps playing, dimmed, beside it. Pulling further widens it into a grid: a column is added whenever another thumbnail fits. The playing item stays where it was while the others move to their new places in straight lines. At full width a header shows the channel, the position, a thumbnail-size slider and ×. Letting go settles on the nearest level (closed, strip or grid). Dragging the other way goes down a level.
- **Hit areas:** a pull starts from a thin strip along the edge (about 16px) or a larger area around the handle (44px wide, taller than the handle). Only the handle's area jumps on a vertical drag. Elsewhere on the edge a vertical drag scrolls the feed as normal. While the panel is open the handle's area narrows to 16px and the edge strip is off.
- **While open:** the handle becomes the panel's scroll thumb, so dragging it still moves through the whole channel. A "Playing #n" chip returns to the playing item once it's scrolled away. Thumbnails have nothing written on them; with a mouse, hovering shows the title. Holding a thumbnail plays its preview clip in place. Tapping a thumbnail plays it and closes the panel. In the grid the video is covered, so it pauses, and it resumes on close unless something else was picked.
- **Size:** the slider sets one size for the strip's width and the grid's columns, saved with the settings. Pinching the grid does the same.
- **Loading:** the grid is virtualised with `@tanstack/react-virtual` over the channel's full count. The pages in view are fetched, and unloaded thumbnails show placeholders until they arrive. So a jump can go anywhere.
- **Keyboard and gamepad:** a new shortcut action opens the strip, then the grid, then closes it. While it's open, the navigation actions move a selection and play-pause plays it.

### Timeline frames (decided)

- **Opening:** while scrubbing the progress bar, dragging up raises a strip of frames from the bar, centred on the scrub. Sideways movement still scrubs, and the strip slides under the outlined frame. Dragging further up wraps the strip into a grid of the whole video. The scrubbed frame stays where it was and earlier frames fill in above it. It opens only from a scrub for now.
- **Letting go:** it settles on the nearest level. If it's closed, the video plays from the scrub, as now. If it's open, it stays open and the video stays paused.
- **Closing without picking** (×, dragging the strip or the grid's top bar down) returns the video to where it was before the scrub. A tick on the bar marks that spot while the panel's open. Tapping a frame plays from it.
- **Frames** come from the scene's sprite and VTT, which the bar's thumbnail preview already uses. Every frame shows its timestamp. Frames with a marker get an amber top edge, and hovering adds the marker's name. When the slide plays only part of the scene, frames outside it are dimmed. A marker item shows the frames within its clip.
- **Size:** a slider in the top bar sets the size for the strip and the grid, saved separately from the feed overview's.

## Plan

> Revised the same day after a review against the code, before implementation started. What changed is listed in "Changes after review" at the end. The sections below already include those changes.

### 1. A feed with gaps (`useMediaItems`)

The feed currently holds one contiguous run of refs from the top. It becomes a list of **positions** that mirrors the server's list.

- `positions: (FeedEntry | undefined)[]`, as long as the server's `count` once the first page arrives. `undefined` means not loaded. A `FeedEntry` is a loaded item's `MediaItemRef`, or a **collapsed** entry (`{ collapsed: "unplayable" | "duplicate" }`).
- **Collapsed positions** keep the server's positions lined up without showing anything:
  - Unplayable markers (start past their scene's end) are collapsed, where they used to be dropped. That's what kept feed positions from matching the server's. The `skippedIds` offset correction goes.
  - So are duplicates: an item already loaded in another position. That happens when the server's list changed under the feed, as sorts by play count or last played do while you watch. The item keeps its first position.
  - A collapsed position has no height in `VideoScroller`. It's never current, and moving to the next or previous slide, by any means, steps over it, as dropped items were before.
- **Fetching ranges:** `requestRange(from, to)` fetches the pages covering the missing positions in a range, using the user's `pageSize` for every fetch, so pages always line up. An in-flight page isn't fetched again. Results are placed by absolute position, `(page - 1) * perPage + i`, after allowing for deletes made since the request was sent: each one before the result's offset moves it back one. The same id already in the same position is left as it is. A failed fetch leaves its positions unloaded, so the next request for them tries again.
- **Total changes:** a fetch reporting a larger `count` grows the list with unloaded positions. A smaller one trims only unloaded positions past the last loaded one, never a loaded item.
- **Deleting** splices the position out, lowers the total, and records the delete for results still in flight.
- **Feed start** (`startFeedAt`) is unchanged: its first fetch gets the first `withinFirst` items, placed at positions 0 and on.
- **Media modifier (dev option):** a modifier works on a list of whole items, which gaps don't fit. While one is set, the feed loads in order as now, and the overview's grid covers only what's loaded.
- **`maxMedia`** truncates the positions.
- **API:** `useMediaItems()` returns `positions` (the list above, with the modifier and `maxMedia` applied), `requestRange(from, to)`, `removeMediaItem`, and `startIndex`/`clearFeedStart` as now. `mediaItems` and `loadMoreMediaItems` go. `FeedPage` and `SettingsTab` move to a `useFeedStatus()` that selects only the length and the loading and error flags, so the grid's fetching doesn't re-render them. *(Deviation, 2026-11-29, Claude: not done. They read `positions` from `useMediaItems()` like before. Neither renders anything costly, and `VideoScroller`, which does, is memoised with no props, so a page arriving re-renders it only through its own subscription.)*
- **Current position and jumps** live in the feed store too: `VideoScroller` writes `currentPosition`, and `jumpTo(position)` sets a jump request that `VideoScroller` carries out.
- Retaining and releasing refs is unchanged.

### 2. `VideoScroller` on positions, with a window

- `currentIndex` becomes an absolute position. `data-index`, `MediaSlide`'s `index` and `currentIndex` props, and `CrtEffect`'s `STV-n` are absolute positions.
- **A window of positions:** the scroller lays out at most `FEED_WINDOW` positions (2000) as one tall block. With every position laid out, a big channel would exceed the tallest element browsers allow: about 17.9 million px in Firefox, and about 33.5 million px in Chrome and Safari. At about 1000px a slide, that's 17,900 slides in Firefox. `feedWindow(total, position, size)` (pure, `src/helpers/feed-window.ts`) gives `[start, end)`. The window moves only for a jump outside it, or when the current slide gets within 50 of its edge with more beyond, after scrolling stops. Moving it scrolls the page instantly by the same amount in a layout effect, so nothing visibly moves. Most channels fit in one window and it never moves. The tests use a small window to exercise moving it.
- The IntersectionObserver reads each slide's `data-index` when its callback runs, not from a map built when the slide was first observed, since a delete changes the index of the slides after it without remounting them. Nothing else in the page may have `data-index`, since the observer looks for it everywhere.
- **Layout:** each position's offset is its count of non-collapsed positions before it in the window, times the slide height. When that offset changes for the current slide (a position before it collapsed, or the window moved), a layout effect scrolls instantly by the same amount, so the current slide stays put on screen. Slides' style objects are cached by offset, so memoised slides don't re-render when an unrelated page arrives. Only positions in the window get `dummy-video-item` elements, never more than 2000.
- **Unloaded positions** render a placeholder slide: dark, with a spinner, or "Couldn't load" and a retry after a failed fetch. It has `data-index` and scroll snapping like any slide.
- ⚠️ **The current-player patch** (`stash-ui/patches/scene-player-utils.ts`) notices a slide becoming current only by its class changing. A slide that mounts already current, as one does when its page arrives after a jump, would never be noticed. Changing the patch is ask-first, so `MediaSlide` adds a `mounted` class in an effect instead, which changes the class straight after mounting.
- **Loading:** where it called `loadMoreMediaItems()` near the end, it now calls `requestRange(current - 2, current + 5)` whenever the current position changes.
- **Jumping:** `VideoScroller` carries out the feed store's jump request: it moves the window if needed, scrolls instantly, sets the current position and requests that range.

### 3. No browser scroll bar

The page's scroll bar is hidden (`scrollbar-width: none` and `::-webkit-scrollbar`), including on forced landscape's scrolling body. What made room for it goes too: the `scrollbar-gutter: stable` rule for open dialogs, `Modal`'s `--fixed-right-padding`, and `Feed.scss`'s allowance for it.

### 4. Shared panel pieces

- `src/helpers/thumbnail-panel.ts` (pure, unit tested): columns for an extent and a thumbnail size; the level to snap to (closed, strip or full) for an extent; tile positions for a layout; and the scroll offset that keeps a given item where it was when the layout changes.
- `src/components/ThumbnailPanel/`: the shell both panels use. It renders:
  - the header (title, position or time, size slider, ×)
  - a scroll container whose tiles are virtualised with `useVirtualizer`. It's vertical over rows for the feed's strip and every grid, and horizontal for the timeline's strip.
  - the move between layouts: the focused item's offset in the viewport is kept, and each rendered tile animates (Web Animations API, 0.24s) from where the old layout had it to its new place. The old place is computed from the old layout, so tiles that weren't rendered before come in from where they would have been, rather than popping in.
  - **Props:** `edge` ("right", "left" or "bottom"), `count`, `extent` (controlled), `stripExtent`, `fullExtent`, `size` and `onSizeChange`, `focusIndex`, `stripAxis` ("vertical" or "horizontal"), `renderTile(index, layout)`, header content, and handlers for resizing.
  - The edge-specific gestures stay in the two features.
- **Sizes** are saved as a fraction of the viewport's shorter side, so a size synced through Stash's config suits each device. The keys `feedOverviewThumbnailSize` and `timelineFrameSize` are stored in Stash's config like most settings. Pinching the grid changes the size.
- **Only one panel is open at a time.** `globalState.thumbnailPanel` holds which: `"feed"` or `"timeline"`, with the feed's level. Opening one closes the other.
- **UI auto-hide** doesn't hide the UI while a panel is open (another blocker in `useUiAutoHide`).
- **Both panels close** when the channel or filter changes.

### 5. Feed overview (`src/components/FeedOverview/`)

- Rendered once by `FeedPage`, `position: fixed`. It's in the rotated root when forced landscape is on, as the other overlays are.
- **The handle and edge strip:** *(Deviation, 2026-11-29, Claude: they take pointer capture as soon as they're pressed, not after the direction lock. A quick drag left the 24px handle before it was decided, so its moves went to the video.)* The handle has `touch-action: none`. The edge strip is 12px wide, inside the safe-area inset. It stops short of the control bar so it doesn't cover the progress bar's end. It has `touch-action: pan-y`, so vertical swipes on it still scroll the feed natively and only horizontal drags reach it. A direction lock after 5px decides between pull and jump (handle) or pull and nothing (edge strip). They're hidden with the UI (`useUiVisible().shown`), but the edge strip keeps working while the UI is hidden.
  - With forced landscape, the edge strip is left out and only the handle pulls, as it isn't certain that `pan-y` follows the rotated root's axis.
  - The handle's hit area is 24px wide, not the prototype's 44px, so it covers less of the action buttons (40px wide, about 13px from the edge). Where the handle is level with a button it still covers that button's outer 11px.
  - On Android, a swipe in from an edge with gesture navigation is the system's Back, which a page can't override.
- **The jump bubble** reads the position's live item if it's loaded. Otherwise it shows "loading…" and requests that position's page, debounced. Letting go calls `requestFeedJump()`.
- **Tiles** read live data with `useLiveMediaItem` (a scene's `paths.screenshot`, a marker's `screenshot`). They show a placeholder until loaded, have the title as their `title` and a hover label, and outline the playing item. The panel requests the visible range, debounced by 150ms so flinging through the grid doesn't fetch every page passed.
- **Holding a tile** (400ms) plays its preview clip (scene `paths.preview`, marker `preview`) muted in the tile, enlarged, until released. A release after a hold doesn't count as a tap.
- **The grid pauses the current video.** `MediaSlide` reacts to `globalState.thumbnailPanel`, as it does to the guide overlay, and remembers whether the video was playing. Closing resumes it if the same item is still current.
- **Keyboard and gamepad:** a `feed-overview` shortcut action (Display group, `v` by default) cycles closed → strip → grid → closed. While it's open, `next`/`previous` move the selection by a row, `seek-backwards`/`seek-forwards` by a column, and `play-pause` plays the selection. The help gets a row.
  - `onShortcut`'s `preventDefault()` doesn't stop other listeners, and does nothing for gamepads. So the existing handlers for those actions (`VideoScroller`'s next and previous, `useShortcutSeeking`'s seeking and play-pause, and analog seeking) return early while a panel is open.
- **Mirrored** on the left with `leftHandedUi`.

### 6. Timeline frames (`src/components/TimelineFrames/`)

- Rendered by `MediaSlide` for the current slide, inside the slide, above the control bar. *(Deviation, 2026-11-29, Claude: rendered by every slide, doing nothing unless it's current. The panel is portaled into the slide element, not the player's, so it's over the action buttons, which otherwise sat over the grid.)* It's left out for preview-only items and for scenes with no sprite.
- **Frames:** `parseThumbnailsVtt(text, vttUrl)` (pure, unit tested) gives `{ start, end, image, x, y, w, h }` for each cue. The VTT is fetched once per scene. For a scene the browser usually has it cached from the bar's preview, but markers have no bar preview. Stash gives `paths.vtt` even when no sprite was generated, so a failed or empty fetch is what means there are no frames: dragging up then does nothing. Each tile shows its part of the sprite as a scaled `background-image`.
- **Markers:** frames are in scene time. For a marker item, the frames within its clip are shown, and times are mapped to the player's clip time (minus the clip's start).
- **The gesture:**
  - A `pointerdown` on the progress control records the time before the scrub and whether the video was playing. Video.js's seek bar keeps handling the horizontal scrub.
  - The progress control then takes pointer capture, and listens for `pointermove` itself. *(Deviation, 2026-11-29, Claude: a press is tracked even before the frames have loaded. Ignoring it left a scrub straight after a slide became current unable to raise them.)* `MediaSlide` stops `pointermove` from leaving the progress control, so a window listener would never hear it. Upward movement past 12px becomes the panel's height.
  - On `pointerup`, which comes before Video.js's compatibility `mouseup`, it snaps. If it ends open, the seek bar's `videoWasPlaying` is cleared, so Video.js doesn't play the video on mouseup. The video stays paused, with no play-then-pause.
  - The progress control already has `touch-action: none` (Video.js's CSS).
  - The bar's own thumbnail preview hides once the strip shows.
- **Frames outside the part played** (dimmed) can't be picked. While the panel's open, `MediaSlide`'s end-timestamp check is off, so the video paused past the end doesn't move the feed on.
- **Closing:** closing without picking seeks back to the original time and resumes if it was playing. Picking a frame seeks to it and plays. The slide stopping being current, or the feed overview opening, closes it without seeking.
- **The bar's tick:** a tick on the progress control shows the original time while it's open.

### 7. Tests

- **Unit:**
  - feed placement: placing pages, duplicates, total changes, deleting, contiguous mode
  - `feedWindow`
  - the thumbnail panel's layout helpers (columns, snapping, anchoring)
  - `parseThumbnailsVtt`
  - the panel shell: header, slider and close, rendered with given sizes
  - `useUiAutoHide`'s new blocker
- **Unit, also:**
  - the timeline frames' tiles: times, marker edges and dimmed frames, from parsed frames and props *(Deviation, 2026-11-29, Claude: not done. The tiles only render once the gesture opens the panel, which needs pointer capture jsdom doesn't have. The gesture, going back and picking are covered by E2E tests instead, and the VTT parsing by unit tests.)*
- **Integration (mock-stash):**
  - a jump past what's loaded fetches that page and makes it current
  - scrolling back from there loads the gap
  - deleting with gaps keeps every item reachable
  - an unplayable marker is stepped over
  - the overview grid's tiles show loaded items and tapping one moves the feed. jsdom gives the virtualizer no size, so it gets an `initialRect`
  - the shortcut cycles the levels, and the video doesn't seek or pause under it
  - timeline frames load the scene's VTT from mock-stash *(Deviation, 2026-11-29, Claude: covered by the E2E tests, which load it from mock-stash, rather than an integration test.)*
- **E2E (Playwright, real layout):**
  - the handle's position and its jump
  - pulling to the strip and then the grid
  - the playing item staying put as columns change
  - the grid pausing and resuming the video
  - the timeline: drag up from a scrub, then pick a frame or close and go back
  - the page has no scroll bar
- Moving the window is tested with a small window size (a test-only override).

### 8. Docs

- **New `docs/thumbnail-panels.md`**, covering both panels and the shared shell, with a row in `AGENTS.md`'s table.
- **Updated:**
  - `media-loading.md`: a feed with gaps, the window, collapsed positions and how navigation steps over them, the memory kept by the grid's fetches
  - `video-player.md`: the timeline frames' hooks into the seek bar, and the `mounted` class for the current-player patch (§ "Current-Player Tracking")
  - `state-and-config.md`: the new keys and `globalState` fields
  - `keyboard-shortcuts.md`: the new action
  - `AGENTS.md`: notable features, hooks and the component hierarchy

### Commits

Commit after each step, with the docs and tests for that step in the same commit:

1. the plan itself, and the feed with gaps and the window (refactor), including stepping over collapsed positions and moving `FeedPage` and `SettingsTab` over
2. hiding the scroll bar, the handle and its jump
3. the panel shell and the feed overview's strip and grid *(Deviation, 2026-11-29, Claude: 2 and 3 were one commit. The handle's pull needs the panel, and a handle that could only jump was a step no one would use.)*
4. holding a thumbnail for its preview
5. timeline frames
6. the keyboard and gamepad action

## Changes after review

A review against the code, before implementation, found these. The sections above already include them.

- **Unavailable slides → collapsed positions.** The first draft showed a slide for unplayable markers and duplicates. A slide with no video never ends, so it would have stopped a lean-back feed. And duplicates are common with sorts that change as you watch, such as play count or last played. Both now collapse to nothing, and navigation steps over them, as the feed did before.
- **One page size.** The draft fetched gap fills 40 at a time. Pages of different sizes overlap, which makes tracking in-flight pages harder, and a sort with ties might not order them the same way across page sizes.
- **Deletes during a fetch.** A page requested before a delete and answered after it would have been placed one position too late. Deletes are now recorded and allowed for.
- **The timeline gesture.** `MediaSlide` stops `pointermove` from leaving the progress control, so the draft's window listener would never fire: it now uses pointer capture. Clearing Video.js's `videoWasPlaying` stops it playing the video, where the draft paused it again afterwards, which played then paused.
- **Shortcuts while a panel's open.** `preventDefault()` doesn't stop other listeners, and does nothing for gamepads, so the existing handlers return early.
- **The current-player patch** missed slides mounting as current. That's worked around in tv-ui, since changing the patch is ask-first.
- **Smaller hit areas:** the edge strip is narrower, stops short of the control bar, and is left out with forced landscape. The handle's area is narrower.
- **Simpler state:** the current position and jumps live in the feed store, not `globalState` and an event emitter.
- **Also:** both panels close on a filter change; the scroll bar's dead code goes; the slide's end check is off while the timeline panel's open; dimmed frames can't be picked; `MediaSlide` does the pausing for the grid; markers' frames are fetched without relying on the bar's preview.
