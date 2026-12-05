# Channels

The user's own list of things the feed can show. Each channel is made of one or more **sources** (for now, exactly one), and each source supplies media: every scene, every marker, a filter saved in Stash, or a temporary filter (see "Temporary channel").

**Read this when:** touching `channels` / `startupChannel` / `lastViewedChannelId` in tvConfig, `src/components/channels/`, the Channels section of the settings panel, or how `useMediaItemFilters()` picks what the feed shows.

---

## Data model

Lives in `src/components/channels/channel-config.ts` and is stored in tvConfig through Stash config, so it syncs across devices (all but the temporary channel, which isn't stored at all).

```ts
channels: ChannelConfig[]                 // the user's ordered list, default: one "All scenes" channel
startupChannel: "last-viewed" | "first"   // default "last-viewed"
lastViewedChannelId?: string

type ChannelConfig = { id: string; sources: ChannelSource[] }
type ChannelSource =
  | { type: "stash-saved-filter"; savedFilterId: string; randomise: boolean }
  | { type: "all"; entityType: "scene" | "marker"; randomise: boolean }
  | { type: "temporary-filter"; filter: TemporaryFilter; randomise: boolean }

// A filter held in the channel, in the same shape as a Stash saved filter
type TemporaryFilter = Pick<GQL.SavedFilter, "mode" | "name" | "find_filter" | "object_filter">
```

- **Channel `id` is generated** (`generateConfigId()`) and never derived from a source, since the same filter can be in more than one channel.
- **Sources are a tagged union in an array.** That leaves room for channels that combine several sources, and for new kinds of source (as `temporary-filter`, a filter stored inline in the same shape as a Stash `SavedFilter`, was added), without migrating stored config. The UI and `channelConfigSchema` currently allow exactly one source.
- **`randomise` belongs to each source, not the channel.** It controls the order of that source's own media, so in a channel that combines sources, one can be shuffled while another keeps its sort. How sources are combined would be a separate, channel-level setting. A source whose Stash filter is already sorted randomly ignores it (the modal says "Filter sort order is random" instead of offering the switch).
- **References, not copies.** A Stash filter source stores only its id (a temporary filter is the exception: it's held in the source, as it isn't saved anywhere else). Its name and type are looked up live from `availableSavedFilters` (`getChannelSourceInfo()`), so renaming a filter in Stash shows up straight away.

## Sources

Every source resolves to a Stash `SavedFilter` object, so the rest of `useMediaItemFilters()` (`convertSavedToSearchableFilter`) works the same for every kind:

- `stash-saved-filter`: fetched from Stash by id (`FindSavedFilter`)
- `all`: `makeEmptySavedFilter(mode)`, a filter with no criteria. This is also what the feed falls back to when there are no channels and Stash has no default scene filter
- `temporary-filter`: the filter it holds

### Missing filters

If a channel's Stash filter has been deleted, the channel stays in the list, shown as "Missing filter", so the user can edit or delete it. It is never dropped silently. If it's the active channel, `useMediaItemFilters()` reports an error saying the filter no longer exists.

## Active channel

The **active channel** is the one the feed is showing. It's transient state (`activeChannelId` in `useMediaItemFilters`' module-level store), separate from the persisted `lastViewedChannelId`:

- Clicking a channel in the settings panel, or choosing one with the `change-channel` action button (see [action buttons](action-buttons.md) § "Per-Button Behaviour"), calls `setActiveChannel(id)`. That makes it active and records it as last viewed. Adding a channel from "Other filters" doesn't, unless it was showing already (see "Other filters"): it's for curating the list, maybe several at once, and each switch would reload the feed.
- **Next/previous channel:** the `next-channel` and `previous-channel` shortcuts (⌘↓/⌘↑ on a Mac, Alt+↓/Alt+↑ elsewhere, by default) and tapping the `change-channel` button step through the list with `useChannelStepping()` (`src/hooks/`), wrapping around and showing the channel's name in the feedback overlay. The temporary channel is included, as it's in the list. Nothing happens while there's only one channel.
- **Only `FeedPage` loads the active channel's filter**, with `useMediaItemFilterLoading()`, which also chooses the startup channel. Every `useMediaItemFilters()` caller just reads the result. ⚠️ Don't hand loading to whichever caller mounts first: it was once claimed that way, and the claim died with its holder (a slide's `change-channel` button scrolled away, a settings section switched from), after which changing channel showed its name but never loaded it.
- Editing the active channel reloads the feed. Changing what a source points at refetches its filter (keyed by `getSourceTargetKey()`). Changing only `randomise` re-sorts without refetching the filter.
- Deleting the active channel moves to the first remaining channel.
- New users start with a single "All scenes" channel (`id: "all-scenes"`, from tvConfig's defaults). The UI won't delete the last channel, so there's always one to show.
- If `channels` is somehow empty (e.g. edited by hand), the feed falls back to Stash's default scene filter, then to every scene.

## Temporary channel

A channel for showing something for now without adding to the user's list: a filter that isn't saved anywhere (e.g. "Show scenes with this tag" in a tag's popover, see [entity popovers](entity-popovers.md)), whose source is a `temporary-filter`, or a filter that isn't a channel yet, clicked in the channel settings' "Other filters", whose source is a `stash-saved-filter` or `all` like a channel's.

- **It's the channel with the id `TEMPORARY_CHANNEL_ID`** (`isTemporaryChannel()`), whatever its source. It used to be told apart by its `temporary-filter` source, until it could show a saved filter too.

- **There's only ever one, and it's always last.** `useTvConfig`'s `set("channels", …)` runs every new list through `normalizeChannels()`, which keeps only the last temporary channel (the newest, as it's added at the end) and moves it to the end. So nothing else (adding a channel, reordering) has to take care to keep it there.
- **It's never persisted.** tvConfig's `partialize` drops it (`persistedChannels()`) before the config is stored, so it's gone once Stash TV is closed, and never syncs to another device. It lives in the same `channels` list as the others otherwise, so everything listing channels (the settings panel, the `change-channel` button) shows it with no special handling.
- **Showing a filter that isn't a channel yet, it goes once another channel is shown.** `setActiveChannel()` removes it on switching to a channel (`isDroppedWhenLeft()`), as the filter's still in "Other filters" to choose again. A temporary filter stays until it's replaced or Stash TV closes, so it can be gone back to (e.g. with the `change-channel` button): nothing else would bring it back.
- **It never becomes the last viewed channel.** `setActiveChannel()` doesn't record it in `lastViewedChannelId`, so on the next load the last channel the user chose before it is shown.
- `showTemporarySource(target)` (from `useMediaItemFilters`) replaces the temporary channel, if there is one, with one showing what's given, and switches the feed to it. `showTemporaryFilter(filter)` does it for a temporary filter. Its id is always `TEMPORARY_CHANNEL_ID`, so replacing it while it's showing keeps it the active channel and just reloads the feed (its target key, `getSourceTargetKey()`, includes the whole filter). Both take `{ randomise }` for random order. ⚠️ The feed only gets a new random seed when it loads a different channel or target, so showing the very thing it's already showing (the same performer picked in the search again) would change nothing: `showTemporarySource()` gives it a new seed itself then, so it's shuffled afresh.
- Its name is the filter's `name`, with the `Scenes: ` / `Markers: ` prefix of a saved filter.
- Its filter can also have `scene_ids`, limiting it to those scenes, for what a Stash filter can't express (a Stash scene filter's `id` criterion takes a single id). They're passed to `findScenes` as `ids`. ⚠️ Given `ids`, Stash returns those scenes in the order given and ignores the filter's sort and paging: every page is the whole list. So a hand-picked queue keeps its order (as Stash's own queue does), and the feed gets it all from its first page (it skips what it already has and stops at the total, so that's harmless). Randomising such a filter has no effect.

### Opening Stash's queue

The plugin adds a Stash TV logo button to the controls of the Queue tab on Stash's scene page, left of the previous/next/random buttons. It opens Stash TV in a new tab showing that queue as the temporary channel ("Scenes: Queue"), at the scene Stash was playing.

- **Stash's queue is in its URL**, and the button passes it on: Stash TV's link plus the scene page's queue params (`STASH_QUEUE_PARAMS` in `src/constants`, built by `getQueueTvLink()` in the plugin), read when it's clicked so it follows the queue as the user moves through it. Its other params (`t`, `autoplay`, `continue`) are left out. The scene playing (from the page's path, `/scenes/<id>`) is added as `scene` (`STASH_QUEUE_SCENE_PARAM`).
- **Two kinds of queue**, both read with Stash's own `SceneQueue.fromQueryParameters` (`getStashQueue()` in `src/components/channels/stash-queue.ts`):
  - played from a scene list: a filter (`qsort`, `qsortd`, `qfq`, `qfc`), which becomes the temporary filter. Its page (`qfp`) is dropped, as the feed paginates itself: it starts at the top of the queue.
  - hand-picked scenes ("Play selected"): repeated `qs` ids, which become the temporary filter's `scene_ids`.
- **Starts at the scene playing**, with the scenes before it still there to go back to. `getStashQueue()` returns it as a feed start (see [media loading](media-loading.md) § "Starting at an item"), expected within the first `page × 40` scenes: Stash's scene page shows its queue 40 scenes at a time, and the scene playing is on the page its URL names (`qfp`). For hand-picked scenes, it's within all of them. A queue sorted randomly gets a different order in Stash TV, so the scene usually isn't found and the feed starts at the top.
- **Read once, on startup.** If the URL has a queue, `useMediaItemFilters` shows it (`showTemporaryFilter()`) instead of the startup channel, then takes the queue's params off the URL (`history.replaceState`), so reloading shows the startup channel as usual.
- ⚠️ Stash's `QueueViewer` isn't patchable (it isn't wrapped in `PatchComponent`), so the plugin patches `ScenePage` to render a `QueueTvButton` beside it. That watches the page with a `MutationObserver`, as the Queue tab can be rendered later and re-rendered, and keeps a `<span>` of its own first in `#queue-viewer .queue-controls > div:last-child`, rendering the button into it with a portal (`useContainerIn()` in the plugin).

### Opening a scene list

The plugin adds an "Open in Stash TV" item to the end of the operations menu (the "…" button) on Stash's scene lists: the Scenes page, and an entity's Scenes tab. It opens Stash TV in a new tab with the list as a queue, which is then shown as in [Opening Stash's queue](#opening-stashs-queue), from the top.

- **What's queued follows Stash's own "Play"**: the selected scenes (as `qs` ids) if any are selected, otherwise everything the list's filter matches, including what the page adds to it (e.g. an entity's Scenes tab only showing its scenes). The link is built by `getSceneListTvLink()`, in the format Stash puts queues in its scene page URLs. Stash's `SceneQueue`, which makes those, isn't in the `PluginApi`, so the plugin builds it from the filter's `getEncodedParams()`. The filter's page is always `qfp=1`: Stash only recognises a filter queue by it, and the feed starts at the top anyway.
- ⚠️ The menu isn't patchable (`ListOperations` and its `OperationDropdown` aren't wrapped in `PatchComponent`), so the plugin patches `SceneList`, which is and gets the list's filter and selection, to render a `SceneListTvMenuItem` beside it. The menu is put in the page's body (`menuPortalTarget`) and only rendered once it's first opened, so the item keeps a container of its own last in `.dropdown-menu.scene-list-operations-dropdown`, as the queue button does. Not being one of the menu's own items, clicking it doesn't close the menu, so it clicks the menu's toggle (the menu's `aria-labelledby`).

### Opening with a filter from another plugin

Another Stash plugin can open/link to Stash TV with a specific filter already active, without needing to create a
saved filter in Stash first, by putting the filter straight in Stash TV's own page query string.

- **Reuses Stash's own filter query-string format** - the same `c`, `sortby`, `sortdir`, `disp`, `q`, `p`, `z`,
  `perPage` params a native Scenes or Scene Markers page URL already has (`QUERY_STRING_FILTER_PARAMS` in
  `src/constants`). The easiest way to build one: open the Scenes (or Scene Markers) page in Stash with the
  filter/sort wanted, copy the query string straight out of the address bar, and append it to Stash TV's URL
  unchanged.
- **Read with `getQueryStringFilter()`** (`src/components/channels/query-string-filter.ts`), using Stash's own
  `ListFilterModel.configureFromQueryString()` to parse it, the same class Stash's own filter UI uses - so malformed
  or unknown params degrade the same way they would on a native Stash page (an unrecognised criterion is skipped with
  a `console.error` rather than crashing; an invalid page/zoom number is dropped, falling back to its default).
- Since that query-string format doesn't say on its own whether it's a scene or a scene marker filter,
  `QUERY_STRING_FILTER_ENTITY_TYPE_PARAM` (`tvEntityType=marker`) disambiguates - scenes is the default, so it can be
  left off for a scene filter.
- The page is left out, as `getStashQueue` also leaves it out: the feed paginates itself from the top of the filter's
  results.
- **Read on every load, unlike Stash's own queue**: checked right after it in the same startup effect (so a URL with
  both shows Stash's own queue), but its params are left on the URL rather than taken off. So reloading - or opening
  a bookmarked or shared link - shows the same filter again, rather than falling back to the startup channel the way
  a one-off queue link does.

### Filtering by an entity

`src/components/channels/temporary-filter.ts` makes the temporary channel's filters from entities (tags, performers and studios):

- `makeEntityFilter(entityType, entity, mode?)`: every scene with it, or with `mode` `SceneMarkers`, every marker with it (the search's "Markers by tag"). Stash's marker filters have the same `tags` and `performers` criteria as its scene filters. It's in the shape Stash saves filters in, its criterion in Stash's UI shape (`{ value: { items: [{ id, label }], excluded, depth }, modifier }`), which is what `ListFilterModel.configureFromSavedFilter` reads. A tag's depth is 0: just that tag, not its sub-tags. Performers aren't hierarchical, so have no depth. A studio's depth is -1, its sub-studios too: the info panel shows a studio's parents, and a network's scenes are mostly its studios'.
- `addEntityToFilter` adds an entity to the filter, which then shows scenes with it as well as what the filter already required. A filter not filtering by that kind of entity yet gets a criterion for it, as `makeEntityFilter` makes (a filter's criteria all have to match, so a performer's filter plus a tag shows that performer's scenes with that tag). One already filtering by that kind gets it added to that criterion, requiring all of them (`INCLUDES_ALL`). `canAddEntityToFilter` says whether that's possible: the filter mustn't already require it, and if it already filters by that kind, it must require all of them (a single one with `INCLUDES` is the same), and the kind must be one a filter can require more than one of: not studios (`combinable: false`), as a scene has only one and Stash only allows `INCLUDES` for them.
- `removeEntityFromFilter` takes one out, dropping the criterion once there's none left. `canRemoveEntityFromFilter` allows it only if the filter would still filter by something.
- A filter's name is what it requires, joined with " & " (e.g. "Alpha & Beta"), so the channel is listed as "Scenes: Alpha & Beta".
- Each kind of entity's criterion is in `entityCriteria`: adding a kind of entity to filter by is adding it there.

### Searching

The [search](search.md) palette shows what's picked in the temporary channel, always replacing what it showed (never adding to it, as a popover's "Add to channel filter" does):

- Searching for text: `makeSearchFilter(mode, text)`, a scene or marker filter with just `find_filter.q`, as Stash's own search field sets it, and Stash's default sort. Named after the text in quotes, so the channel is listed as "Scenes: “sunset”". Stash searches a scene's title, details, file paths and markers' titles, and a marker's title, its scene's title and its tags.
- A performer, tag or studio: `makeEntityFilter()`, as their popovers' "Show scenes with…" makes, and like that, in random order (the temporary channel's source has `randomise`, passed to `showTemporaryFilter()`), so picking one shows a mix of their scenes rather than starting at the same ones every time. A tag's markers: the same, for markers.
- A filter that isn't a channel yet: the filter itself (`showTemporarySource()`), as clicking it in "Other filters" does.
- A channel isn't shown in the temporary channel: the feed switches to it.

## Startup channel

`getStartupChannel()` picks the channel to show on load:

- `"last-viewed"`: `lastViewedChannelId`, if that channel still exists, otherwise the first channel
- `"first"`: the first channel in the list

⚠️ With `"first"`, starting up doesn't overwrite `lastViewedChannelId`. Only an explicit switch does, so changing back to `"last-viewed"` still remembers the last channel the user chose.

## Limiting scenes to the window's orientation

With `onlyShowMatchingOrientation` ("Only Show Scenes Matching Orientation") on, `useMediaItemFilters()` adds an orientation filter to a scene channel's filter: scenes in the window's orientation and square ones. A square window isn't limited. Marker channels never are, as markers have no orientation.

- Resizing the window into another orientation changes the filter, so the feed reloads. `useOrientationLimitFeedback()` (called by `FeedPage`) says which scenes are now shown in the feedback overlay, as nothing else explains the change. Turning the setting on or off doesn't, as it's changed where the user can see it.

## Settings UI

The settings panel's Channels section (`src/components/settings/sections/ChannelSettings/`, see [settings panel](settings-panel.md)) has the list (`ChannelList`, `src/components/settings/ChannelList/`) at its top, then why the channel showing has nothing to show if it doesn't, the channel on startup, and limiting scenes to the window's orientation.

- Rows show the source's name. Saved filters get a `Scenes: ` or `Markers: ` prefix to tell them apart; "All scenes" / "All markers" have none.
- A row has no delete button while it's the only channel. The temporary channel doesn't count towards that, as it won't be there next time: a saved channel can't be deleted while it's the only saved one, but the temporary channel always can.
- The temporary channel has a "Temporary" badge after its name, and no edit button or drag handle (it can only show a filter made for it, and it's always last). It's in a list of its own under the others (`.continued-channel-list`, striped as if it carried on theirs), not the one they're dragged about in. ⚠️ In the same list, dragging a channel below it crashed the page: framer-motion's `Reorder` kept moving the channel there as `normalizeChannels()` kept moving it back.
- The active channel has an accent bar down its left edge and a bold name. Its text isn't recoloured.

### Other filters

Below the channels is a section, **Other filters**, listing everything a channel could show that no saved channel does yet. **It's the only way to add a channel**: there's no "Add channel" dialog, and a channel's edit dialog can't change what it shows (a channel showing something else is another channel, added from here). It's collapsed to its toggle until expanded, and whether it's expanded is tvConfig's `otherFiltersExpanded`, synced through Stash like the channels, so it stays as the user left it. It's only shown once Stash's filters have loaded and there's at least one that isn't a channel.

- **What's listed:** greyed out (`.not-a-channel`, with no room for a drag handle), in a list of their own: scenes then markers, "All scenes" / "All markers" first, then the type's filters by name, named with the same prefixes as channels (`getSourceTargetOptions()`). ⚠️ Our "All scenes" / "All markers" is left out when Stash already has a filter of that type with the same name (case-insensitive, e.g. a common "All Scenes" filter), so the list doesn't show two near-identical entries. A filter is a channel already if a saved channel's source points at it (`getSourceTargetKey()`). The temporary channel doesn't count: it's gone next time.
- **Clicking one watches it**, in the temporary channel (`showTemporarySource()`), without adding it. Its row is then marked as the one showing, like the active channel (an accent bar and a bold name, no longer greyed), and the temporary channel isn't listed as well: it's shown as the filter it is. If the section's collapsed, that row is shown below the channels, where the temporary channel would be, so what's showing is still in sight. Choosing a channel after it removes the temporary channel (see "Temporary channel"), rather than leaving it to be switched back to.
- **Its +** ("Add as channel") adds a channel showing it (`createChannelFromTarget()`, not randomised) to the end of the list, and its row flies up from where it was into the list (the new row is animated from the old one's place, greyed, to its own, with the Web Animations API). The feed doesn't switch to it, unless it was the filter showing: then the new channel takes the temporary channel's place, and is active. It can be edited, e.g. randomised, from the channels' list as usual.

The list and modal use the same shared list and modal components as the action-button list (see [action buttons](action-buttons.md) § "Settings Integration"):

- `ConfigList` / `ConfigListItem` for the reorderable list
- `ChannelSettingsModal`, built on `ConfigItemModal`, for editing a channel: its name, and the source's randomise switch (or a note that its filter's sort order is random already)

## Migration

tvConfig v3 replaced the single `currentFilterId` and global `isRandomised` with channels. If a filter was selected, it becomes one channel with a `stash-saved-filter` source (carrying the old `isRandomised`) and is set as last viewed. Otherwise `channels` isn't set, so the user gets the default "All scenes" channel.
