# Media Loading (Scenes & Markers)

How Stash TV loads and paginates scenes/markers from the Stash API, and how each slide keeps its data up to date.

**Read this when:** touching `useMediaItems`, `useLiveMediaItem`, `src/features/feed/`, feed data loading, pagination, preview-only modes, or the media modifier function.

---

## Architecture

The feed is split into two halves:

- **The list** (`useMediaItems()`, `src/features/feed/useMediaItems.ts`): the feed's positions, mirroring the server's list. Each holds a `MediaItemRef` saying which entity is there (`{ id, entityType, cacheId }`, never its data), or is collapsed, or isn't loaded yet (see [A feed with gaps](#a-feed-with-gaps)).
- **The data** (`useLiveMediaItem(ref)`, `src/shared/hooks/useLiveMediaItem.ts`): each `MediaSlide` reads its entity from the Apollo cache with `useFragment`.

The Apollo cache is the only copy of any scene/marker data, so every update to it (a rating, tags, o-count, the play position being saved) shows up without extra syncing code. This is Apollo's recommended "parent holds references, children read fragments" pattern.

### Why the list lives outside the Apollo cache

Stash's mutation hooks deliberately evict list queries after a change: `evictQueries(cache, [FindScenesDocument, …])` followed by `cache.gc()` (stashapp/stash#3912). After a mutation the client can't tell whether a filtered or sorted list still matches, so Stash drops it and the next render refetches it. That's right for Stash's own list pages, but a feed must not drop or reshuffle items already loaded.

⚠️ **This happens constantly during playback.** Stash's ScenePlayer saves activity (play position/duration) every few seconds via `useSceneSaveActivity`, which evicts every cached `findScenes` result. Anything relying on a cached list query, such as a `useQuery` for the feed or an Apollo field-policy `merge`, gets wiped or refetched each time. ⚠️ **Do not move pagination into Apollo cache merging.** It was tried before (a custom `keyArgs`/`merge` policy plus a wrapper that blocked these deletes) and was unreliable.

So pages are fetched with one-shot `client.query({ fetchPolicy: "network-only" })` calls. There's no watched list query for an eviction to trigger a refetch of, and `getApolloClient.ts` keeps Apollo's default cache policies.

⚠️ **Loaded entities are retained.** `cache.gc()` deletes entities nothing references, and once the list queries are evicted that's every loaded item. `useMediaItems` calls `cache.retain(cacheId)` when an item enters the feed and `cache.release(cacheId)` when it leaves (deleted, or the feed is reset). Fragment watches (`useFragment`) do **not** retain on their own.

### The feed store (module-level)

`useMediaItems()` is called from several components (FeedPage, SettingsPanel, ChannelSettings, VideoScroller), so the list lives in one module-level Zustand store (`feed-store.ts`) rather than per-hook state. Per-instance copies previously diverged (e.g. one copy losing a deleted item while another didn't).

**Only `FeedPage` loads it,** with `useFeedLoading(filter)`; everything calling `useMediaItems()` just reads it. So the feed doesn't know about channels: it's given a `MediaFilter` and lists what it finds. It's keyed by a hash of the filter's contents plus the page size (`getFeedKey()`), not by the filter object's identity, so a filter loaded again that comes out the same doesn't reset it.

### Live item data

`MediaSlide` (default export) is a thin wrapper: `useLiveMediaItem(mediaItemRef)`, then renders `MediaSlideContent` with the full `MediaItem`. `useLiveMediaItem`:

- reads `SceneData` for scenes, or a local `MarkerForTv` fragment (`SceneMarkerData` + `scene { SceneData }`, matching `FindSceneMarkersForTv`) for markers. Both are defined in `src/shared/helpers/mediaItem.ts`
- returns the same object until that entity's data changes, so a background update re-renders only that one slide
- keeps returning the last complete item if the entity disappears from the cache (e.g. it was just deleted and the slide is about to be removed), so the slide doesn't blank out
- refetches the item's scene (`FindScene`) whenever its fragment goes incomplete. Some Stash mutations evict the fields they changed instead of updating them. For example, creating, editing or deleting a marker evicts its scene's `scene_markers`, expecting a watched query to refetch them. The feed has no watched queries, so without this the slide would keep showing the old markers forever. Deleting a scene also refetches the other rendered slides' scenes, since Stash's delete evicts fields they share (e.g. tag and performer counts). The deleted scene itself isn't refetched: its slide is removed first. ⚠️ This holds for a slide that mounts after the eviction too (e.g. the next one down the feed, which was loaded but not yet rendered when a scene was deleted): it has no earlier complete data, so it refetches the scene its entry names. Without that, `MediaSlide` renders nothing for it and the feed shows a gap there for good.
- applies the preview-only rewrite (see [Preview-only modes](#preview-only-modes))

⚠️ **Background updates must re-render, never remount.** The play position is saved every few seconds while a scene plays. A re-render keeps component state, such as an open tag editor's unsaved selection (`EditTagSelectionForm` holds it in `useState`). A remount would lose it. Keep `MediaSlide`/`ScenePlayer` keys based on IDs, not data. Video reloads are covered in [video player](docs/video-player.md).

### Data flow

1. **Initial load:** when the filter (or page size) changes, `useFeedLoading()` (in `FeedPage`) resets the feed and fetches page 1, in a layout effect so the old filter's feed isn't painted
   - `FeedPage` counts the feed as loading from the render the filter changes in (what `useFeedLoading()` returns), not only once the feed is reset (which happens in an effect, after that render): until then the feed still holds the old filter's items, or none, and showing that as loaded flashed "No media found"
2. **Loading what's near:** whenever the current position changes, VideoScroller asks for the positions from 2 before it to 5 after it (`requestMediaItems(from, to)`), and the pages holding any that aren't loaded are fetched
3. **Jumping:** `jumpToPosition(position)` moves the feed anywhere, loaded or not (see [A feed with gaps](#a-feed-with-gaps))
4. **Filtering:** applied via GraphQL variables from the active channel's source, resolved to a `MediaFilter` by `useShownFilter()` (see [channels](channels.md))
   - ⚠️ The feed's filter only changes once the channel's own has loaded: the filter last loaded and what it was loaded for are one value (`useShownFilterState`'s `loaded`), so the last channel's filter is never taken for the new one's
   - A random order's seed is picked each time a filter loads. Showing a temporary channel again that's already shown loads nothing, so `showTemporarySource()` picks a new seed itself (see [channels](channels.md) § "Temporary channels")
5. **Mutations:** updates (rating, tags, o-count, play count…) go to the Stash API and update the Apollo cache, and the affected slide re-renders via `useLiveMediaItem`
6. **Deletion:** `removeMediaItem(id)` takes the position out (and releases its item) after Stash's delete dialog confirms. Every later position moves back one, as it does on the server

### A feed with gaps

The feed's positions mirror the server's list, so any part of it can be loaded without loading what's before it. Jumping a long way into a channel fetches only the page there. The positions skipped over stay unloaded until they're needed. The logic is in `src/features/feed/feed-positions.ts`.

- **Positions:** `positions` is as long as the server's `count` once the first page arrives. An unloaded position is `undefined`, and `VideoScroller` shows a placeholder slide (`FeedPlaceholder`) for it until its page arrives, or "Couldn't load" with a button to try again if fetching it failed.
- **Pages** are always the user's page size, so they line up, and a page in flight isn't fetched again. A page's items are placed by their absolute position (`placePage()`):
  - A position that already holds something keeps it. That includes the same item fetched again.
  - ⚠️ **Deletes made while a page was in flight are allowed for.** Every delete is recorded, and a page requested before one and answered after it has its items moved back one for each delete before them. An item that was itself deleted is dropped. Without this, the page would land a position too late.
  - A larger `count` than before adds unloaded positions at the end. A smaller one only trims unloaded positions after the last loaded one, never a loaded item.
- **Jumping:** `jumpToPosition(position)` asks `VideoScroller` to move there (it's held in the feed store, and `VideoScroller` carries it out). It moves straight there, requests the positions around it, and shows the placeholder until they arrive. `useCurrentFeedPosition()` gives the position `VideoScroller` has as current.
- **With a media modifier set** (a dev option, see [Media items modifier](#media-items-modifier)), the feed loads in order from the top without gaps: the modifier works on whole items in order. The next page is fetched once what's asked for reaches the end of what the modifier shows.

### Collapsed positions

Some positions in the server's list have nothing to show. They're **collapsed** (`{ collapsed: … }`), which keeps the positions after them lined up with the server's:

- `"unplayable"`: a marker whose start time is past the end of its scene (`markerIsPlayable`), or an item in a list of scenes or markers that's been deleted from Stash (see [channels](channels.md) § "Lists of scenes or markers")
- `"duplicate"`: an item already loaded in another position. The server's list changed under the feed: sorts by play count or last played change as you watch, and a filter like "unplayed" drops what you've just played. The item stays in the position it was loaded in first.

A collapsed position has no slide and takes no room in `VideoScroller`'s layout. It's never current: moving to the next or previous slide, by any means (a shortcut, a video ending, a jump), steps over it (`nearestShownPosition()`). When a position before the current slide collapses (its page arriving after a jump), `VideoScroller` scrolls by the room it took, so the current slide stays where it is on screen.

### The feed's window

⚠️ **The feed lays out at most `FEED_WINDOW_SIZE` (200) positions at once** (`src/features/feed/feed-window.ts`). A big channel's positions laid out one after another would be taller than browsers allow an element to be: about 17.9 million px in Firefox, and 33.5 million in Chrome and Safari. At about 1000px a slide, that's under 18,000 slides in Firefox.

- `VideoScroller` lays out the window's positions, centred on the current one (`feedWindow()`), and its scroll position counts from the window's start. A position's `data-index` and `MediaSlide`'s `index` are still absolute positions.
- **Why 200, when browsers allow far more:** the browser lays out every position in the window each time the feed moves. With 2000, that took about 500ms a swipe on a big channel, and with 200 about 110ms.
- The feed's handle covers the whole channel whatever the window's size: it's sized and placed from the channel's full length ([thumbnail panels](thumbnail-panels.md)). `test/e2e/big-channel.test.ts` checks that, and swiping past the window's edge.
- A channel that fits in one window never moves it.
- **It moves** for a jump outside it, and once scrolling has stopped with the current slide within `FEED_WINDOW_MARGIN` (50) of an edge that has more of the feed beyond it. The layout effect that moves it scrolls the page to the current slide's new place before anything's painted, so nothing visibly moves.
- ⚠️ **Until the moved window is rendered, the feed counts as being where it's moving to** (`pendingScrollRef`). React renders it a little later, long enough on a slow device for another key press, and once rendered it's scrolled to that position. So a press meanwhile counts from there and changes where the window's moving to (`moveToPosition()`). It used to scroll the window that was about to be replaced, and was lost.
- The tests use a window of 4 (`test/integration/feed-gaps.test.tsx` mocks the module).

### Starting at an item

The feed can be told to start at an item rather than its top (`startFeedAt({ itemId, withinFirst })`), e.g. the scene Stash was playing when its queue was opened in Stash TV (see [channels](channels.md) § "Opening Stash's queue"). It's set before the feed it's for loads, so `resetFeed` keeps it.

- **Loaded in one fetch.** The item could be far down the list, and fetching a page at a time to find it would take many requests. So the first fetch after a start is set gets the first `withinFirst` items (rounded up to whole pages, so later pages still line up), where the caller expects the item to be.
- **Moved to once loaded.** `useMediaItems()` returns its `startIndex` once it's in the list. `VideoScroller` then scrolls there and makes it current, and clears the start (`clearFeedStart()`). The items before it stay loaded, so the user can go back up.
- **Or a position:** `resumeFeedAt(position)` goes back to a position rather than an item, once the first page is in (the total's known then), with a jump (`jumpToPosition()`), as it can be anywhere in the list: where the active channel was before a channel was previewed while it's edited ([channels](channels.md) § "Previewing a channel being edited"). `resetFeed` keeps it too.
- **One-shot.** If the first fetch doesn't contain the item (e.g. it's been deleted, or the list is sorted randomly), the start is dropped and the feed stays at its top, so a later load never jumps unexpectedly.

### The current slide

`VideoScroller`'s `currentIndex` (an absolute position) decides which slide is current (`isCurrentVideo`): the one that autoplays and shows the big play button when paused. Moving with the keyboard, buttons or a video ending sets it directly as well as scrolling. Scrolling any other way is followed by an IntersectionObserver, which makes the most visible slide current once it's over 30% visible. It reads each slide's `data-index` when its callback runs, since a delete changes the index of the slides after it without remounting them. ⚠️ It observes only `.VideoScroller`'s own children: nothing else should match `.VideoScroller > [data-index]`.

⚠️ **Only the latest of a slide's entries counts.** When the observer's callback runs a few frames late, as when holding or mashing the down arrow, its batch has several entries per slide, oldest first. Picking the highest ratio across all of them chose the slide that was fully visible a frame earlier, setting the index back one. Nothing then crossed another threshold to correct it, so the slide on screen stayed paused, with no play button, until the next scroll. `getMostVisibleIndex()` (`src/app/mostVisibleIndex.ts`) keeps only each slide's latest entry.

⚠️ **Entries from before the feed last scrolled itself don't count.** The observer measures what's on screen in one frame and reports it in a later task, and a key can be pressed in between. The report then named the slide that press had just moved from, and set `currentIndexRef` back to it. The next press counted from there, so it went to the slide already on screen and was lost. So `scrollToIndex()` notes when it scrolls, and entries whose `time` is earlier are ignored. Anything scrolled after that is still followed. It's rare, and likeliest on a busy device: a new frame, or a slide mounting (which has the slides observed again, dropping what wasn't reported), usually corrects it first. `test/integration/feed-late-visibility.test.tsx` makes such a report itself.

### Resizing

A slide is as tall as the viewport (and a little more in Safari on an iPhone, see [state & config](state-and-config.md) § "Behind the status bar"), and the scroll position is in pixels, so when the window's height changes, every slide before the current one moves it by that change. Far down a big channel, a few pixels moves it by several slides. On `resize`, `VideoScroller` scrolls the current slide back into place before anything's painted, if the slides' height has changed.

- ⚠️ **It tells the virtualizer the new scroll position itself** (`rowVirtualizer.scrollOffset`) before `measure()`. The virtualizer otherwise hears of it only from its scroll event, after rendering with the new sizes and the old position. That put its range past the current slide, unmounting it and mounting it again, so its video reloaded, showing its poster and play button for a moment.
- ⚠️ **It compares the height with the one it last scrolled for**, kept in a ref of its own. It used to compare with the last height `slideHeight()` measured. During a quick drag, the virtualizer's own `resize` listener runs first and can measure the new height (via `estimateSize`), so the resize looked like no change and the scroll position wasn't put right.

### The `MediaItem` type

`MediaItem` (defined in `src/shared/helpers/mediaItem.ts`, re-exported from `useMediaItems.ts`) is a discriminated union. Narrow it before accessing `entity`:

```ts
// ✅ CORRECT — narrow the union with a type predicate before use
const isScene = (item: MediaItem): item is Extract<MediaItem, { entityType: "scene" }> => item.entityType === "scene";
if (isScene(item)) item.entity.title;

// ❌ WRONG — accessing entity without narrowing the union first
item.entity.title; // TS error: entity is a union of scene and marker fragments
```

`useMediaItems()` returns `MediaItemRef[]`. Only slides (and the helpers below) deal in full `MediaItem`s.

### Marker length

A marker without an end time lasts as long as Stash's "Default marker preview duration" setting (Settings → System), read with `useDefaultMarkerLength()`. That's how long Stash makes such a marker's preview, so the slide plays the same stretch the preview shows. `markerEndTime()` (`src/shared/helpers/mediaItem.ts`) works out where a marker slide stops playing, and which of a scene's markers is playing. The same length is the estimate for a marker's preview in preview-only mode. A marker's end isn't stored on its `MediaItem`: it's worked out where it's needed, so nothing that only loads or passes items around depends on Stash's config. In preview-only mode a marker slide plays the whole preview, so its length comes from the preview, as a scene's does.

⚠️ Stash releases older than the setting leave it out, so it reads `null`; it then falls back to Stash's own default, `stashDefaultMarkerLength` (20s).

---

## Preview-only modes

`scenePreviewOnly` / `markerPreviewOnly` play only a scene's preview (or a marker's stream). Rather than teach ScenePlayer about previews, `makeMediaItemPreviewOnly()` (`src/shared/helpers/makeMediaItemPreviewOnly.ts`) rewrites the item so the preview is its only "stream". It also estimates the duration and clears `resume_time`, captions and markers.

Stash doesn't report preview lengths, so `useTrackPreviewLengths()` (`src/shared/hooks/usePreviewLengths.ts`) records each preview video's real duration when its metadata loads. Until then the duration is estimated from Stash's preview segment config, or for a marker from its [default length](#marker-length). The rewrite is applied per slide in `useLiveMediaItem`, memoised so unrelated updates don't create new objects.

---

## Media items modifier

Users can define custom JavaScript functions to filter/transform media items (power-user feature, only with dev options on):

- Stored as a string in config (`mediaItemsModifierFunction`)
- Parsed at runtime via `getFunctionFromString()` (`src/shared/helpers/getFunctionFromString.ts`)
- Given full `MediaItem`s read from the cache when the list changes (`cache.readFragment`). It isn't re-run when an item's data later changes. Its result is mapped back to refs, and `maxMedia` is applied after it

---

## Debugging Media Loading Issues

1. Check `useShownFilterState` — is the correct filter loaded? Its `activeChannelId` is the channel chosen and `loaded` the filter last loaded: if the channel changed but the filter didn't, `useShownFilterLoading()` (in `FeedPage`) isn't running ([channels](channels.md) § "Active channel")
2. Check the Apollo Client query — use the browser dev tools GraphQL tab
3. With dev options on: `window.mediaItems` / `window.modifiedMediaItems` (the list before/after the modifier) and `window.tvCurrentMediaItem` (the current slide's live, preview-rewritten item)
4. Enable debug logging: `showDebugInfo: ['render-debugging']` in tvConfig
5. Check `VITE_APP_PLATFORM_URL` is correctly set

## Testing Media Loading

- [media-loading.test.tsx](packages/tv-ui/test/integration/media-loading.test.tsx) — first page loads and renders
- [stash-queue.test.tsx](packages/tv-ui/test/integration/stash-queue.test.tsx) — a feed started at an item past the first page moves to it, keeping the items before it
- [feed-gaps.test.tsx](packages/tv-ui/test/integration/feed-gaps.test.tsx) — jumping to an unloaded position, going back to the gap, and the window moving along. The placement logic is unit tested in [feed-positions.test.ts](packages/tv-ui/test/unit/feed/feed-positions.test.ts), and the window in [feed-window.test.ts](packages/tv-ui/test/unit/feed/feed-window.test.ts)
- [background-updates.test.tsx](packages/tv-ui/test/integration/background-updates.test.tsx) — live data on later-page slides after Stash's evictions, no refetch on eviction, unsaved tag edits and the player surviving background updates
- [create-marker-button.test.tsx](packages/tv-ui/test/integration/create-marker-button.test.tsx) and [create-marker-button-defaults.test.tsx](packages/tv-ui/test/integration/create-marker-button-defaults.test.tsx) — a marker created, edited or deleted from a slide shows on it straight away (Stash evicts the scene's markers)
- [delete-media-item.test.tsx](packages/tv-ui/test/integration/delete-media-item.test.tsx) — deleting moves on to the next item and keeps every remaining item reachable across a shifted page boundary, and doesn't refetch the deleted scene
- [keyboard-rating.test.tsx](packages/tv-ui/test/integration/keyboard-rating.test.tsx) — includes a rating shown on a slide from page 2
- [stream-rewriting.test.tsx](packages/tv-ui/test/integration/stream-rewriting.test.tsx) — turning on preview-only for scenes plays the preview; the rewrite itself is unit tested in [makeMediaItemPreviewOnly.test.ts](packages/tv-ui/test/unit/helpers/makeMediaItemPreviewOnly.test.ts)
- [getFunctionFromString.test.ts](packages/tv-ui/test/unit/helpers/getFunctionFromString.test.ts) — modifier function parsing

See [Testing](docs/testing.md) for full test suite details.

## Related docs

- [Testing](docs/testing.md) — How to test media loading and pagination
- [State & config](docs/state-and-config.md) — Config options that affect media loading
- [Video player](docs/video-player.md) — Why a new scene object doesn't reload the video
