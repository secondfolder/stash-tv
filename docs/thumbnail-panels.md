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
- `onVisibleRangeChange` says which tiles are in view, and the handle's `scrollToIndex()` / `middleIndex()` move and read the scroll.

## Feed overview

`FeedOverview` (`src/components/FeedOverview/`), rendered once by `FeedPage`, fixed over the feed. It replaces the browser's scroll bar, which is hidden.

### The handle

- A small handle on the right edge (the left with `leftHandedUi`). Its height on the screen is the current position in the channel. It's shown only while the UI is (`useUiVisible().shown`), fading with it.
- Positions are counted without collapsed ones (`shownPositions()`): they have no slide, so they aren't somewhere you can be (see [media loading](media-loading.md) § "Collapsed positions").
- **Dragging it up or down** shows a bubble with the thumbnail, title and position you'd land on. Letting go jumps there (`jumpToPosition()`), loaded or not (see [media loading](media-loading.md) § "A feed with gaps"). The bubble fetches what it shows once the pointer has been still for 0.15s, rather than every page passed.
- **Tapping it** opens the strip. **Dragging it into the screen** pulls out the panel.
- **Hit areas:** the handle takes presses in an area 24px wide and 28px taller than the handle, so it's easy to grab. Where it's level with an action button, it covers that button's outer edge. A pull can also start anywhere along a 12px strip on the edge (`.feed-edge`), even with the UI hidden. That strip stops short of the control bar, so it doesn't cover the progress bar's end. It has `touch-action: pan-y`, so a vertical swipe on it still scrolls the feed, and only horizontal drags reach it. It's left out with forced landscape, where it isn't certain `pan-y` follows the rotated page's axis.
- ⚠️ On Android, a swipe in from an edge with gesture navigation is the system's Back, which a page can't override. Pull from the handle there.
- **While the panel's open** the handle is its scroll thumb: narrower (16px), at the position in the middle of the panel, and dragging it scrolls the panel through the whole channel.

### Strip and grid

- **The strip** is one column of thumbnails, centred on what's playing. The video keeps playing beside it, dimmed. **The grid** fills the screen, with a header showing the channel, the position, a thumbnail-size slider and ×.
- **Thumbnails** are each item's screenshot (`mediaItemThumbnail()`: a scene's `paths.screenshot`, a marker's `screenshot`), read live from the cache with `useLiveMediaItem`. They have nothing written on them. With a mouse, hovering shows the title. The playing item is outlined. A position that isn't loaded shows a placeholder, and the panel fetches the positions in view once it's been still for 0.15s, so flinging through the grid doesn't fetch every page passed.
- **Holding a thumbnail** (0.4s) plays its preview clip in it, muted and a little larger (a scene's `paths.preview`, a marker's `preview`), until it's let go. Moving more than 8px first cancels it, as that's a scroll, and so does the pointer leaving it. The click that comes with letting go of a hold doesn't count as a tap. The browser's long-press menu and text selection are turned off on thumbnails.
- **Tapping a thumbnail** plays it and closes the panel. A "Playing #n" chip appears once the playing item's scrolled out of view, and scrolls back to it.
- **Thumbnail size:** the slider sets `tvConfig.feedOverviewThumbnailSize`, a fraction of the screen's shorter side, so the same setting suits each device it syncs to. It sets the strip's width as well as the grid's columns.
- **The grid pauses the video it covers.** `MediaSlide` reacts to `thumbnailPanel`, as it does to the guide, and plays the video again when the grid closes if it was playing and the slide's still current. It waits 0.2s first, as picking a thumbnail moves the feed a moment after the grid closes.
- **Closing:** ×, dragging it back, tapping a thumbnail, or the channel changing (or the feed emptying, which unmounts the overview).
- **While the grid's open** the handle runs below its header, clear of its ×.

- **Its pointer:** the handle and the edge strip take the pointer (`setPointerCapture`) as soon as they're pressed: they're small, and a quick drag leaves them before it's clear which way it's going. The panel takes it only once a drag across it starts, so a tap on a thumbnail is still the thumbnail's. ⚠️ The click that comes with letting go of a drag lands on whatever's under the pointer, often a thumbnail, so a click within 0.1s of a drag ending is ignored.

Tests: `test/unit/helpers/thumbnail-panel.test.ts` (layout), `test/integration/feed-overview.test.tsx` (the grid's thumbnails, playing one, closing on a channel change), and `test/e2e/feed-overview.test.ts` for the gestures, with real layout. `E2E_SCREENSHOT_DIR=<dir> yarn test:e2e test/e2e/feed-overview.test.ts` also saves screenshots of each level, to check how it looks.

## Related docs

- [Media loading](media-loading.md): the feed with gaps the overview jumps through
- [State & config](state-and-config.md): `thumbnailPanel` and the size settings
