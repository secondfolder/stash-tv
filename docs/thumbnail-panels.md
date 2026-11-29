# Thumbnail panels

Two panels pull out of the screen to show thumbnails: the **feed overview** from the screen's edge, showing the channel's videos, and the **timeline frames** from the progress bar, showing frames from the current video. They share a panel component and its layout, and they work the same way: pulled a little they're a strip, pulled further a grid, and let go they settle on the nearest level.

**Read this when:** touching `src/components/FeedOverview/`, `src/components/ThumbnailPanel/`, `src/helpers/thumbnail-panel.ts`, the timeline frames, or the browser's scroll bar (which the overview replaces).

---

## Levels

A panel is **closed**, a **strip** (one line of thumbnails) or the **grid** (filling the screen). Its extent (how far it's pulled out: its width from a side edge, its height from the bottom) follows the finger while it's dragged. When it's let go it settles on the nearest level (`snapLevel()`), easing there over 0.22s. Dragging it back the other way goes down a level, or closes it.

Which panel is open, and at which level, is `globalState.thumbnailPanel`: `{ kind: "feed", level }`, `{ kind: "timeline" }` or `null`. Only one is open at a time: opening one closes the other. While either is open the UI doesn't auto-hide (`useUiAutoHide`).

## Layout

`src/helpers/thumbnail-panel.ts` (pure):

- **Columns:** a column is added whenever another thumbnail of the chosen size fits (`columnsFor()`). The thumbnails then stretch to fill the width, so they grow as the panel widens until the next column fits.
- **The strip** is one thumbnail across: the feed overview's is one column, scrolling down; the timeline's is one row, scrolling along. Its extent is the thumbnail's size plus padding (`stripExtentFor()`), so a smaller size makes a narrower strip too.
- **Tile positions** (`tilePosition()`) are worked out from the layout, not measured, so a tile's place in any layout is known whether it's rendered or not. The layout leaves room before the first row for a header (`leadingSpace`).

## The panel

`ThumbnailPanel` (`src/components/ThumbnailPanel/`) is the panel both features render. Each feature has its own gestures for opening and resizing it, and passes in the extent, the layout and how to render a tile.

- ⚠️ **jsdom has no layout**, so the virtualizer would measure the panel as empty and render no tiles: where the measured size is zero, the panel uses the size its props give it.
- **Virtualised** with `@tanstack/react-virtual`, as `VideoScroller` is: one virtual item per row (or per tile in a horizontal strip). Only tiles near the view are rendered. Tiles are positioned with `left`/`top`, leaving `transform` for the animation below. Tiles have `data-tile-index`, never `data-index`, which `VideoScroller` watches for its slides.
- **Keeping its place:** whenever the extent, the layout or the focused tile changes, the panel scrolls so that a tile stays where it was on screen along the scroll axis. That's the focused tile (the one playing, or the frame being scrubbed to) if it was in view, otherwise the tile that was in the middle. A panel pulled out of the bottom measures from the bottom edge, so as it grows upwards the earlier rows fill in above. With `followFocus` (the timeline), a new focused tile is put where the old one was, so the strip slides under a scrub.
- **Moving between layouts:** when the column count or the axis changes, every tile moves in a straight line from where the old layout had it to its new place (0.24s, the Web Animations API). A tile rendered for the first time part way through, scrolled into view by the change, comes from where the old layout would have had it, for the time that's left, rather than popping in. Turned off with `prefers-reduced-motion`.
- **Scrolling** is the browser's own, so touch gets momentum. The panel allows native panning only along its scroll axis (`touch-action`), so a drag across it reaches the feature's handlers, which resize it.
- **Pinching** it (`onPinch`) changes the thumbnails' size: two fingers, or a trackpad's pinch, which browsers send as a wheel event with Ctrl held. Its own listeners, not React's, as React's wheel listeners are passive and can't stop the page zooming. Each feature passes the factor on to its size setting.
- `onVisibleRangeChange` says which tiles are in view, and the handle's `scrollToIndex()` / `middleIndex()` move and read the scroll.

## Feed overview

`FeedOverview` (`src/components/FeedOverview/`), rendered once by `FeedPage`, fixed over the feed. It replaces the browser's scroll bar, which is hidden.

### The handle

- A handle on the right edge (the left with `leftHandedUi`). Its height on the screen is the current position in the channel.
- **Its length** follows how many items there are (`handleLength()`): the whole track for one item, half of it for two, then shorter as the channel grows, towards a minimum of 48px it approaches on a log scale (`HANDLE_MIN_LENGTH + (half − HANDLE_MIN_LENGTH) × 2 / (1 + log₂ n)`). It's the same in the strip and the grid, where it's the scroll thumb.
- **It's sized for a finger:** an 8px bar taking presses 36px wide (28px while the panel's open) and 8px above and below it. With a mouse, hovering slides it out to 22px with a chevron pointing into the screen, to show it opens something. It's shown only while the UI is (`useUiVisible().shown`), fading with it.
- Positions are counted without collapsed ones (`shownPositions()`): they have no slide, so they aren't somewhere you can be (see [media loading](media-loading.md) § "Collapsed positions").
- **Dragging it up or down** shows a bubble with the thumbnail, title and position you'd land on. Letting go jumps there (`jumpToPosition()`), loaded or not (see [media loading](media-loading.md) § "A feed with gaps"). The bubble fetches what it shows once the pointer has been still for 0.15s, rather than every page passed.
- **Tapping it** opens the strip. **Dragging it into the screen** pulls out the panel.
- **Hit areas:** where the handle is level with an action button, its hit area covers the button's outer half. A pull can also start anywhere along a 12px strip on the edge (`.feed-edge`), even with the UI hidden. That strip stops short of the control bar, so it doesn't cover the progress bar's end. It has `touch-action: pan-y`, so a vertical swipe on it still scrolls the feed, and only horizontal drags reach it. It's left out with forced landscape, where it isn't certain `pan-y` follows the rotated page's axis.
- ⚠️ On Android, a swipe in from an edge with gesture navigation is the system's Back, which a page can't override. Pull from the handle there.
- **While the panel's open** the handle is its scroll thumb: at the position in the middle of the panel, and dragging it scrolls the panel through the whole channel.
- **A tab** sits on the strip's inner edge, in the middle, with a chevron pointing into the screen: tapping it opens the grid, and dragging it pulls the panel like the handle. It's there until the panel fills the screen.

### Strip and grid

- **The strip** is one column of thumbnails, centred on what's playing. The video keeps playing beside it, dimmed. **The grid** fills the screen, with a header showing the channel, the position, a thumbnail-size slider and ×.
- **Thumbnails** are each item's screenshot (`mediaItemThumbnail()`: a scene's `paths.screenshot`, a marker's `screenshot`), read live from the cache with `useLiveMediaItem`. They have nothing written on them. With a mouse, hovering shows the title, large (1.15rem) and up to two lines. The playing item is outlined. A position that isn't loaded shows a placeholder, and the panel fetches the positions in view once it's been still for 0.15s, so flinging through the grid doesn't fetch every page passed.
- **Holding a thumbnail** (0.4s) plays its preview clip in it, muted and a little larger (a scene's `paths.preview`, a marker's `preview`), until it's let go. Moving more than 8px first cancels it, as that's a scroll, and so does the pointer leaving it. The click that comes with letting go of a hold doesn't count as a tap. The browser's long-press menu and text selection are turned off on thumbnails.
- **Tapping a thumbnail** plays it and closes the panel. A "Playing #n" chip appears once the playing item's scrolled out of view, and scrolls back to it.
- **Thumbnail size:** the slider sets `tvConfig.feedOverviewThumbnailSize`, a fraction of the screen's shorter side, so the same setting suits each device it syncs to. It sets the strip's width as well as the grid's columns. Pinching the panel does the same.
- **The grid pauses the video it covers.** `MediaSlide` reacts to `thumbnailPanel`, as it does to the guide, and plays the video again when the grid closes if it was playing and the slide's still current. It waits 0.2s first, as picking a thumbnail moves the feed a moment after the grid closes.
- **Closing:** ×, dragging it back, tapping a thumbnail, or the channel changing (or the feed emptying, which unmounts the overview).
- **While the grid's open** the handle runs below its header, clear of its ×.

- **Its pointer:** the handle and the edge strip take the pointer (`setPointerCapture`) as soon as they're pressed: they're small, and a quick drag leaves them before it's clear which way it's going. The panel takes it only once a drag across it starts, so a tap on a thumbnail is still the thumbnail's. ⚠️ The click that comes with letting go of a drag lands on whatever's under the pointer, often a thumbnail, so a click within 0.1s of a drag ending is ignored.

### Keyboard and gamepad

The `feed-overview` shortcut action (`v` by default, and mappable to a gamepad control like any other) shows the strip, then the grid, then closes it. While it's open:

- `next`/`previous` (↓/↑) move the selection a row (one thumbnail in the strip), and `seek-forwards`/`seek-backwards` (→/←) one thumbnail. The selection starts at what's playing, is outlined white, and is scrolled into view.
- `play-pause` (Space) plays the selection and closes the panel.
- The handlers that usually take those actions stand aside (see [keyboard shortcuts](keyboard-shortcuts.md) § "Where shortcuts live"), so the feed doesn't move and the video doesn't seek or pause underneath.

Tests: `test/unit/helpers/thumbnail-panel.test.ts` (layout), `test/integration/feed-overview.test.tsx` (the grid's thumbnails, playing one, closing on a channel change, the shortcut), and `test/e2e/feed-overview.test.ts` for the gestures, with real layout. `E2E_SCREENSHOT_DIR=<dir> yarn test:e2e test/e2e/feed-overview.test.ts` also saves screenshots of each level, to check how it looks.

## Timeline frames

`TimelineFrames` (`src/components/TimelineFrames/`), rendered by each `MediaSlide` (it does nothing unless its slide is current). Left out for preview-only items, whose preview has no sprite.

- **Opening:** while scrubbing the progress bar, dragging up more than 12px raises a strip of frames from the bar, centred on the scrub. Sideways movement still scrubs (Video.js's seek bar does that, as ever), and the strip slides under the outlined frame (`followFocus`). Dragging further up wraps the strip into a grid of the whole video: the scrubbed frame stays where it was on screen, and the earlier frames fill in above it. It only opens from a scrub.
- **Letting go** settles on the nearest level. Closed, it was an ordinary scrub: the video plays from where it was let go. Open, it stays open and the video stays paused.
- **Closing without picking a frame goes back** to where the video was before the scrub, playing again if it was playing: × in the grid's header, or dragging the strip, or the grid's header, back down. While it's open a tick on the progress bar (`.timeline-origin-tick`) marks that spot. **Picking a frame** plays from it. The slide stopping being current, or the feed overview opening, closes it without going back.
- **Frames** come from the scene's sprite sheet and its thumbnails VTT (`paths.vtt`), parsed by `parseThumbnailsVtt()` (`src/helpers/thumbnails-vtt.ts`): each cue a time range and a part of the sprite (`#xywh=`). The VTT is fetched once per scene, when its slide becomes current (the browser usually has it cached already, from the bar's preview). Stash gives `paths.vtt` even when no sprite was generated, so a failed or empty fetch means there are no frames, and dragging up from the bar is just a scrub. Each tile shows its part of the sprite as a scaled `background-image`.
- **Markers:** a marker item shows only the frames within its clip, with the times in the clip's own (as its progress bar is).
- **Each frame shows its time.** A frame with one of the scene's markers in it gets an amber top edge, matching the marker ticks on the bar, and hovering adds the marker's name. When the slide plays only part of the scene (a fixed or random play length), frames outside that part are dimmed and can't be picked.
- **Size:** a slider in the grid's header sets `tvConfig.timelineFrameSize`, like the overview's but separate, and so does pinching the panel. A strip is one frame tall, so a smaller size makes a shorter strip too.
- **Its place:** the panel is in the slide (over its action buttons), resting on the top of the video's control bar, so the progress bar stays in view below it. Both are measured by layout (`offsetTop`), which forced landscape's rotation doesn't change.

How it hooks into the progress bar:

- ⚠️ **`MediaSlide` stops `pointermove` leaving the progress control** (so a scrub doesn't drag the side panel). So `TimelineFrames` listens on the progress control itself, and takes the pointer there (`setPointerCapture`) as it's pressed, so the moves keep coming once the pointer's left the bar. Video.js's seek bar scrubs on the compatibility mouse events, which follow the pointer's capture and still reach the document, where it listens.
- ⚠️ **Video.js plays the video when a scrub ends, if it was playing when it started** (the seek bar's `videoWasPlaying`). Left open, the panel clears that on `pointerup`, which comes before Video.js's `mouseup`, so the video stays paused, rather than playing for a moment and being paused again.
- The press is recorded before Video.js's own `mousedown` moves the video, so the time and whether it was playing are from before the scrub.
- The progress bar's own preview thumbnail is hidden while the panel's open (`timeline-frames-open` on the player), as it would show over the frames.
- **While it's open, `MediaSlide`'s end-timestamp check is off**, so a video paused past the slide's end timestamp doesn't move the feed on.
- The feed overview's handle hides while it's open, as it would cover the grid header's ×.

Tests: `test/unit/helpers/thumbnails-vtt.test.ts`, and `test/e2e/timeline-frames.test.ts` for the gesture, going back, picking a frame and an ordinary scrub.

## Related docs

- [Media loading](media-loading.md): the feed with gaps the overview jumps through
- [State & config](state-and-config.md): `thumbnailPanel` and the size settings
