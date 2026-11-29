# Thumbnail panels

Two panels pull out of the screen to show thumbnails: the **feed overview** from the screen's edge, showing the channel's videos, and the **timeline frames** from the progress bar, showing frames from the current video. They share a panel component, its layout, its header, its tab and its backdrop, and how they're pulled about, so they work the same way: pulled a little they show a line of thumbnails, pulled further more lines of them, up to a grid filling the screen, each held by a rubber band, and let go they settle on the nearest.

**Read this when:** touching `src/components/FeedOverview/`, `src/components/ThumbnailPanel/` (or its header, `ThumbnailPanelHeader`, and tab, `ThumbnailPanelTab`), `src/components/EdgeTab/`, `src/hooks/usePanelPull.ts`, `src/helpers/thumbnail-panel.ts`, the timeline frames, or the browser's scroll bar (which the overview replaces).

---

## Levels

A panel's extent is how far it's pulled out: its width from a side edge, its height from the bottom. Its levels (`PanelStop`s) are closed, each number of lines of thumbnails that fits short of filling the screen (`PanelLines`), and the **grid** filling it. While it's pulled it's held to the nearest by a rubber band (see "Rubber banding"), and when it's let go it settles there, easing over 0.22s. Dragging it back the other way goes down a level, or closes it.

- **The feed overview's lines** are columns of thumbnails, each the size set, and its grid fills the screen's width.
- **The timeline's** are rows: one is a **strip** of frames, scrolling along, and more are rows of the grid, as many as there are frames for, which scrolls up and down. Its grid fills the slide's height above the control bar.

`usePanelPull()` (`src/hooks/usePanelPull.ts`) keeps a panel's extent for both: the extent of the lines it's set to, easing there when they change (and straight there when the thumbnails' size changes them, as that's dragged), or while it's pulled, the pull held to the nearest level, easing over the band's give. Each feature has its own gestures, calling its `startPull()`, `pull()` and `endPull()` (which says which level it was let go nearest), and keeps its own lines: the feed overview's in `globalState`, the timeline's in its own state.

Which panel is open is `globalState.thumbnailPanel`: `{ kind: "feed", columns }` (a number of columns, or `"grid"`), `{ kind: "timeline" }` or `null`. Only one is open at a time: opening one closes the other. While either is open the UI doesn't auto-hide (`useUiAutoHide`).

Both stay inside the screen's safe area (`--safe-inset-*`, in px from `useSafeInsets()`, which reads them off an element padded by them). The feed overview's tiles are inset from the edge it pulls out of, and its top and bottom, and once it fills the screen from the other side too. The timeline's are inset from both sides, and its grid stops short of the top's.

## Layout

`src/helpers/thumbnail-panel.ts` (pure):

- **Columns in a grid:** a column is added whenever another thumbnail of the chosen size fits (`columnsFor()`). The thumbnails then stretch to fill the width, so they're within half a column of the size chosen.
- **The timeline's strip** is one row of frames below the header (`stripLayout()`). While it's pulled about its row stays centred between the header and the bottom (`spreadAcross()`).
- **Tile positions** (`tilePosition()`) are worked out from the layout, not measured, so a tile's place in any layout is known whether it's rendered or not. The layout leaves room before the first row for a header (`leadingSpace`).
- **Lines of a set size:** `acrossFor(lines, size, leadingSpace)` is how far that many lines take, with the room before them (the padding, or a header) and the padding and gaps (both 6px, so they're evenly spaced). The feed overview's levels are its columns' widths, so its thumbnails stay the size set however many columns are out, and the grid's stretch a little to fill the screen. The timeline's are its rows' heights below the header, so a smaller size makes a shorter strip too.
- **Spread across the panel:** while the feed overview's panel is wider or narrower than its level (being pulled about, or settling), its columns keep their size, centred and evenly spaced: the room more or less is shared between the spaces either side of and between them (`spreadAcross()`). With no room for any space they're centred, the outer ones cut off equally.

### Rubber banding

Dragging something between set places, the feed overview's columns and its handle's items, moves it as if a rubber band held it to the nearest (`rubberBandBetween()`, and `rubberBandToWhole()` for whole numbers): it moves less than the pointer, and less and less the further it's pulled, up to 45% of the way to half way to the next place. Once the pointer's nearer the next place it gives way, and goes all the way there, so a drag moves as it goes rather than sitting still and then jumping. It's held back only once the pointer's carried on past a place, in the way it's heading (the last direction it moved at least 1px), so heading back the other way it's held back towards the place it's leaving. Past the last place it's held back as if there were another as far beyond it.

## The panel

`ThumbnailPanel` (`src/components/ThumbnailPanel/`) is the panel both features render. Each feature has its own gestures for opening and resizing it, and passes in the extent, the layout, how to render a tile, its header, and its tab's and backdrop's handlers.

- **Its frame** (`.thumbnail-panel-frame`) is the area it comes out into, holding its backdrop, the panel and its tab: all of the feed overview's (the screen), and for the timeline the slide above the video's control bar (`frameStyle`). The panel is on the frame's edge, and the tab is placed from it.
- **A backdrop** covers what's beside the panel, as the settings' does (`SideDrawer`'s `.settings-overlay`): black at 0.5, at an opacity of up to 0.2, reached as the first line comes out, so it's as dark however big the thumbnails are. Tapping it closes the panel.

- ⚠️ **jsdom has no layout**, so the virtualizer would measure the panel as empty and render no tiles: where the measured size is zero, the panel uses the size its props give it.
- **Virtualised** with `@tanstack/react-virtual`, as `VideoScroller` is: one virtual item per row (or per tile in a horizontal strip). Only tiles near the view are rendered. Tiles are positioned with `left`/`top`, leaving `transform` for the animation below. Tiles have `data-tile-index`, never `data-index`, which `VideoScroller` watches for its slides.
- **Laid out from its edge:** the tiles are laid out from the edge the panel pulls out of, as wide as the layout has them (`across`). The feed overview spreads its layout across the panel's width (above), so its tiles fill it.
- **Its edge line** is a shadow outside it, not a border, so it takes no room from the tiles laid out to its width.
- **Keeping its place:** whenever the extent, the layout or the focused tile changes, the panel scrolls so that a tile stays where it was on screen along the scroll axis. That's the focused tile (the one playing, or the frame being scrubbed to) if it was in view, otherwise the tile that was in the middle. A panel pulled out of the bottom measures from the bottom edge, so as it grows upwards the earlier rows fill in above. With `followFocus` (the timeline), a new focused tile is put where the old one was, so the strip slides under a scrub.
- **Moving between layouts:** when the column count or the axis changes, every tile moves in a straight line from where the old layout had it to its new place (0.24s, the Web Animations API). A tile rendered for the first time part way through, scrolled into view by the change, comes from where the old layout would have had it, for the time that's left, rather than popping in. Turned off with `prefers-reduced-motion`.
- **Scrolling** is the browser's own, so touch gets momentum. **Dragged with a mouse or a pen** (anything but a finger: `pointerType !== "touch"`) along its scroll axis (past 5px, more along it than across) it scrolls too, carrying on when let go moving and slowing down (`FLING_FRICTION`), until a wheel or a touch takes over. A drag the browser cancels doesn't fling: Safari scrolls with an Apple Pencil itself, cancelling the pointer as it does. The click that comes with letting go of a drag is stopped, so it isn't a tap on the tile it lands on. Its own native listeners on the scroll element, which takes the pointer once a drag starts. The panel allows native panning only along its scroll axis (`touch-action`), so a drag across it reaches the feature's handlers, which resize it.
- **Pinching** it (`onPinch`) changes the thumbnails' size: two fingers, or a trackpad's pinch, which browsers send as a wheel event with Ctrl held. Its own listeners, not React's, as React's wheel listeners are passive and can't stop the page zooming. Each feature passes the factor on to its size setting.
- `onVisibleRangeChange` says which tiles are in view, `onScrollChange` how far it's scrolled and how far it could be (for a scroll thumb), and the handle's `scrollToIndex()` / `scrollToFraction()` / `middleIndex()` move and read the scroll.
- ⚠️ **`scrollToIndex()` animates the scroll itself** (0.3s, ease-out; instant with `prefers-reduced-motion`). The browser's smooth scrolling (`scrollTo({ behavior: "smooth" })`) never moved the panel, though it works on a plain element in the same page: something in the panel cancels it straight away.
- **The header** (`ThumbnailPanelHeader`, both panels'): on the left the title (the channel, or the video's) and where in it (the position, or the time), and on the right the size slider (at most 160px). It has no ×: a panel's closed by dragging it back, or as each feature says. It wraps onto more lines when it's narrow, the slider staying on the right, and the title cut short if it's too long for a line of its own. It reports its height, and the panel leaves that much room for it above the tiles. The slider's presses stop at it, so dragging its knob doesn't resize the panel.

### The tab

`ThumbnailPanelTab` (`src/components/ThumbnailPanelTab/`, placed by `ThumbnailPanel`) sits on the panel's inner edge, in the middle, sticking out of it, the feed overview handle's swell in shape (an `EdgeTab` out of the panel's edge, as long as its buttons, 44px each, and 14px either side), in two halves. It comes 28px out of the panel, twice as far as the handle's swell from its bar, so its sides curve over 22px rather than 14px, to be as gentle. Its buttons share all of its length, curved ends included, so hovering over one highlights all of its half of the shape, never part of a curve. Its chevron's centred on its half with only part of the curved end counted (padded by two thirds of `--tab-curve`).

- **Its halves:** one with a chevron pointing into the screen, opening the panel right out to the grid, and one pointing back out, closing it. Dragging either pulls the panel, a line at a time. Upright on the feed overview's side edge, they're one above the other; lying on the timeline's top edge, side by side.
- **With the grid filling the screen** the tab's inside the panel, against the screen's other edge (inside its safe area), over the tiles and the header, with only the half closing it. The timeline's hangs from the top of its grid, so its header leaves room for it above.

## Feed overview

`FeedOverview` (`src/components/FeedOverview/`), rendered once by `FeedPage`, fixed over the feed. It replaces the browser's scroll bar, which is hidden.

### The handle

- A handle on the right edge (the left with `leftHandedUi`). Its height on the screen is the current position in the channel.
- **Its length** follows how many items there are (`handleLength()`): the whole track for one item, half of it for two, then shorter as the channel grows, towards a minimum of 48px it approaches on a log scale (`HANDLE_MIN_LENGTH + (half − HANDLE_MIN_LENGTH) × 2 / (1 + log₂ n)`). That's while the panel's closed: open, it's the panel's scroll thumb (below).
- **It's sized for a finger:** an 8px bar taking presses 36px wide (28px while the panel's open) and 8px above and below it. With a mouse or a pen, hovering swells the middle of the bar out to 22px (56px of it, or the whole handle if it's shorter), revealing a chevron pointing into the screen, to show it opens something. It's one shape (`HandleBar`, drawn by `EdgeTab`: an SVG path), its swell's sides curving out of the bar, so the bar itself grows rather than a tab sliding out over it. The swell animates in JavaScript (0.16s), so it's drawn as a path rather than with CSS.
- **`EdgeTab`** (`src/components/EdgeTab/`) draws that shape, so the handle and the panels' tab (see "The tab") match: a strip along an edge (a side edge, or lying along the top or bottom) (8px for the handle, none for the tab) whose middle swells out, its sides S-curves out of the strip or the edge, over 14px along it (`curveLength`), with what it holds (the chevron, the tab's buttons) over the swell's straight middle (or as long as `contentLength`), cut to its shape (`clip-path`), so a button's hover doesn't poke out past its curves. Its fill and outline are styled by whoever uses it. It's shown only while the UI is (`useUiVisible().shown`), fading with it.
- Positions are counted without collapsed ones (`shownPositions()`): they have no slide, so they aren't somewhere you can be (see [media loading](media-loading.md) § "Collapsed positions").
- **Dragging it up or down** shows a bubble with the thumbnail, title and position you'd land on. The handle's held to that item by a rubber band (see "Rubber banding"), easing over to the next (0.12s), so it moves as it's dragged even when the items are far apart. Letting go jumps there (`jumpToPosition()`), loaded or not (see [media loading](media-loading.md) § "A feed with gaps"). The bubble fetches what it shows once the pointer has been still for 0.15s, rather than every page passed.
- **Tapping it** opens a column. **Dragging it into the screen** pulls out the panel.
- **Hit areas:** where the handle is level with the current slide's action buttons, its hit area stops short of them (a notch cut out of it with `clip-path`), so a button can be pressed right to its edge. Only `.handle-hit` takes the pointer and is notched: what the handle shows isn't, so the handle's swell on hover goes over the buttons. Where they are is measured from their bounding boxes (`useActionButtonsBeside()`; forced landscape remaps those, and the slides are placed with transforms, which offsets leave out) as the page or the stack scrolls, the window resizes, or the UI's transitions end. It isn't measured while the handle's dragged, which has the pointer already. A pull can also start anywhere along a 12px strip on the edge (`.feed-edge`), even with the UI hidden. That strip stops short of the control bar, so it doesn't cover the progress bar's end. It has `touch-action: pan-y`, so a vertical swipe on it still scrolls the feed, and only horizontal drags reach it. It's left out with forced landscape, where it isn't certain `pan-y` follows the rotated page's axis.
- ⚠️ On Android, a swipe in from an edge with gesture navigation is the system's Back, which a page can't override. Pull from the handle there.
- **While the panel's open** the handle is its scroll thumb, below the panel's header: as long as the part of the panel in view is of the whole (at least 48px), where the panel's scrolled to, and gone if everything fits. Dragging it scrolls the panel, keeping the spot it was grabbed under the pointer.

### Columns and grid

- **Pulling the panel out** adds columns of thumbnails, each the size set, held to each number of columns by a rubber band, and settling on the nearest when let go. Pulled out past the last column that fits short of the screen's width it's **the grid**, filling the screen. The columns move to their new places as their number changes (see "Moving between layouts").
- **One column** is centred on what's playing. The video keeps playing beside the columns. The grid covers it.
- **The backdrop** (see "The panel") covers what's beside the columns, and tapping it closes them.
- **The header** (see "The panel") shows the channel, the position and the thumbnail-size slider, however many columns are out. The scroll thumb runs below it.
- **Thumbnails** are each item's screenshot (`mediaItemThumbnail()`: a scene's `paths.screenshot`, a marker's `screenshot`), read live from the cache with `useLiveMediaItem`. They have nothing written on them. With a mouse, hovering shows the title, large (1.15rem) and up to two lines. The playing item is outlined. A position that isn't loaded shows a placeholder, and the panel fetches the positions in view once it's been still for 0.15s, so flinging through the grid doesn't fetch every page passed.
- **Holding a thumbnail** (0.4s) plays its preview clip in it, muted and a little larger (a scene's `paths.preview`, a marker's `preview`), until it's let go. Moving more than 8px first cancels it, as that's a scroll, and so does the pointer leaving it. The click that comes with letting go of a hold doesn't count as a tap. The browser's long-press menu and text selection are turned off on thumbnails.
- **Tapping a thumbnail** plays it and closes the panel.
- **What's playing, scrolled out of view,** is marked on the scroll bar (`.playing-marker`): a pin on its side, its round head holding a play icon and its point on the bar (mirrored with the left-handed UI, the icon still pointing forwards), where the thumb's middle would be with it in the middle of the panel. It fades in (0.2s) as it goes out of view and out as it comes back, staying where it is, as that doesn't depend on the scroll. Tapping it scrolls back to it.
- **Thumbnail size:** the slider sets `tvConfig.feedOverviewThumbnailSize`, a fraction of the screen's shorter side, so the same setting suits each device it syncs to. The panel keeps its number of columns, getting wider or narrower, unless they no longer fit, when it's the grid. In the grid it sets how many columns fit. Pinching the panel does the same.
- ⚠️ **The size is saved once it stops changing** (`useDraftValue()`, 0.4s after the last change), and shown from a local copy until then. Setting tvConfig writes the whole config to Stash and re-renders everything reading it, every slide included, which on every step of a drag made the panel jerk. The panel's width follows the size straight away, rather than easing there, as its columns don't change.
- **The grid pauses the video it covers.** `MediaSlide` reacts to `thumbnailPanel`, as it does to the guide, and plays the video again when the grid closes if it was playing and the slide's still current. It waits 0.2s first, as picking a thumbnail moves the feed a moment after the grid closes.
- **Closing:** dragging it back (by the handle, the tab or the panel itself), the tab's half closing it, tapping the backdrop beside it, tapping a thumbnail, the `feed-overview` shortcut, or the channel changing (or the feed emptying, which unmounts the overview). The grid, filling the screen, leaves no backdrop to tap, but has the tab.
- ⚠️ **A pen is a mouse here, not a finger:** checks for a mouse (`pointerType === "mouse"`) miss a pen (`"pen"`, e.g. a Wacom tablet), which hovers before it presses and which the browser doesn't scroll with (except Safari with an Apple Pencil). The panels check for anything but a finger instead.
- ⚠️ **A panel stays mounted while it's dragged**, even right back into the edge (closed). Unmounted, it would never hear the pointer let go, so the drag never ended: the timeline never went back to where the video was.

- **Its pointer:** the handle and the edge strip take the pointer (`setPointerCapture`) as soon as they're pressed: they're small, and a quick drag leaves them before it's clear which way it's going. The panel takes it only once a drag across it starts, so a tap on a thumbnail is still the thumbnail's. ⚠️ The click that comes with letting go of a drag lands on whatever's under the pointer, often a thumbnail, so a click within 0.1s of a drag ending is ignored.

### Keyboard and gamepad

The `feed-overview` shortcut action (`v` by default, and mappable to a gamepad control like any other) shows a column, then the grid, then closes it. While it's open:

- `next`/`previous` (↓/↑) move the selection a row (one thumbnail in a single column), and `seek-forwards`/`seek-backwards` (→/←) one thumbnail. The selection starts at what's playing, is outlined white, and is scrolled into view.
- `play-pause` (Space) plays the selection and closes the panel.
- The handlers that usually take those actions stand aside (see [keyboard shortcuts](keyboard-shortcuts.md) § "Where shortcuts live"), so the feed doesn't move and the video doesn't seek or pause underneath.

Tests: `test/unit/helpers/thumbnail-panel.test.ts` (layout and rubber banding), `test/integration/feed-overview.test.tsx` (the grid's thumbnails, playing one, closing on a channel change, the shortcut), and `test/e2e/feed-overview.test.ts` for the gestures, the scroll thumb and the hit areas, with real layout. `E2E_SCREENSHOT_DIR=<dir> yarn test:e2e test/e2e/feed-overview.test.ts` also saves screenshots of each level, to check how it looks.

## Timeline frames

`TimelineFrames` (`src/components/TimelineFrames/`), rendered by each `MediaSlide` (it does nothing unless its slide is current). Left out for preview-only items, whose preview has no sprite.

- **Opening:** while scrubbing the progress bar, dragging up more than 12px pulls up a strip of frames from the bar, held by a rubber band (see "Levels"). From then on it's no longer a scrub: the video (and the bar's knob) goes back to where it was when the press started, and moving about doesn't move it, so the strip's centred on that frame. Dragging further up wraps the strip into rows of the grid, then the grid of the whole video: the outlined frame stays where it was on screen, and the earlier frames fill in above it. It only opens from a scrub.
- **With it open, pressing the bar** scrubs as ever, the strip sliding under the outlined frame (`followFocus`), until it's dragged 12px up or down, which pulls the panel and, as above, puts the video back where it was when the press started.
- **Letting go** settles on the nearest level. A press that never pulled the panel was an ordinary scrub: the video plays from where it was let go. Open, it stays open and the video stays paused. Let go closed, it goes back to where the video was, as closing it does.
- **Pulling it about once it's open:** by its header, or its tab, up or down, as from the bar. The strip can be dragged up or down anywhere (it scrolls sideways); the grid's rows scroll up and down, so only its header and tab pull it.
- **Closing without picking a frame goes back** to where the video was before the scrub, playing again if it was playing: dragging it back down, the tab's half closing it, or tapping the backdrop above it. While it's open a tick on the progress bar (`.timeline-origin-tick`) marks that spot. **Picking a frame** plays from it. The slide stopping being current, or the feed overview opening, closes it without going back.
- **Frames** come from the scene's sprite sheet and its thumbnails VTT (`paths.vtt`), parsed by `parseThumbnailsVtt()` (`src/helpers/thumbnails-vtt.ts`): each cue a time range and a part of the sprite (`#xywh=`). The VTT is fetched once per scene, when its slide becomes current (the browser usually has it cached already, from the bar's preview). Stash gives `paths.vtt` even when no sprite was generated, so a failed or empty fetch means there are no frames, and dragging up from the bar is just a scrub. Each tile shows its part of the sprite as a scaled `background-image`.
- **Markers:** a marker item shows only the frames within its clip, with the times in the clip's own (as its progress bar is).
- **Each frame shows its time.** A frame with one of the scene's markers in it gets an amber top edge, matching the marker ticks on the bar, and hovering adds the marker's name. When the slide plays only part of the scene (a fixed or random play length), frames outside that part are dimmed and can't be picked.
- **The header** (see "The panel") is the video's title, the time, and the frame size, at every level, the strip's too.
- **Size:** the header's slider sets `tvConfig.timelineFrameSize`, like the overview's but separate (and saved, like it, once it stops changing), and so does pinching the panel. A strip is one frame tall, so a smaller size makes a shorter strip too.
- **Its place:** the panel, its backdrop and its tab are in the slide (over its action buttons), above the video's control bar, the panel resting on it, so the progress bar stays in view below it. Both are measured by layout (`offsetTop`), which forced landscape's rotation doesn't change.

How it hooks into the progress bar:

- ⚠️ **`MediaSlide` stops `pointermove` leaving the progress control** (so a scrub doesn't drag the side panel). So `TimelineFrames` listens on the progress control itself, and takes the pointer there (`setPointerCapture`) as it's pressed, so the moves keep coming once the pointer's left the bar. Video.js's seek bar scrubs on the compatibility mouse events, which follow the pointer's capture and still reach the document, where it listens.
- ⚠️ **Ending Video.js's scrub:** once the drag pulls the panel, `TimelineFrames` ends the seek bar's scrub itself, as if the pointer had been let go: the seek bar's `handleMouseUp()` (no longer scrubbing, and its listeners for the pointer moving gone) and the progress control's `removeListenersAddedOnMousedownAndTouchstart()` (its own, for moving and letting go), so the rest of the drag doesn't scrub. It clears the seek bar's `videoWasPlaying` first, or ending the scrub would play the video if it was playing when it started. Then it puts the video back where it was. ⚠️ The bar's knob isn't Video.js's play position: `MediaSlide` hides that handle and draws one where the pointer is (`.vjs-mouse-display`), which follows the pointer as long as the progress control has it (it does, captured, all through the drag). So until it's let go, the player has `timeline-frames-pulling`, which hides that knob and shows the play position's.
- The press is recorded before Video.js's own `mousedown` moves the video, so the time and whether it was playing are from before the scrub.
- The progress bar's own preview thumbnail is hidden while the panel's open (`timeline-frames-open` on the player), as it would show over the frames.
- **While it's open, `MediaSlide`'s end-timestamp check is off**, so a video paused past the slide's end timestamp doesn't move the feed on.
- The feed overview's handle hides while it's open, as it would cover the grid header's size slider.

Tests: `test/unit/helpers/thumbnails-vtt.test.ts`, and `test/e2e/timeline-frames.test.ts` for the gesture, the header, the rubber band, the tab and the backdrop, going back, picking a frame and an ordinary scrub.

## Related docs

- [Media loading](media-loading.md): the feed with gaps the overview jumps through
- [State & config](state-and-config.md): `thumbnailPanel` and the size settings
