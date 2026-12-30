import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { type ApolloClient, InMemoryCache } from "@apollo/client";
import { create } from "zustand";
import hashObject from "object-hash";
import { getLogger } from "@logtape/logtape";
import { type MediaItem, type MediaItemRef, markerMediaItem, sceneMediaItem } from "../../shared/helpers/mediaItem";
import { type FeedEntry, type PageItem, isLoadedItem, missingPages, placePage } from "./feed-positions";
import type { MediaFilter } from "./media-filter";
import { fetchByIdsSkippingMissing } from "../../shared/helpers/fetch-by-ids";

const logger = getLogger(["stash-tv", "feed"]);

// The feed is an ordered list of references kept here rather than in the Apollo cache: Stash's mutations (including
// the activity saves its ScenePlayer makes while playing) evict every cached findScenes/findSceneMarkers result, which
// is right for Stash's own lists but would keep wiping a feed's loaded pages. Entity data is never copied in here --
// slides read it live from the cache with useLiveMediaItem().
// @see docs/media-loading.md § "Architecture"

/** What the feed lists. `key` identifies it by content: an equal filter isn't a reason to load it all again */
type FeedSource = { key: string; filter: MediaFilter; pageSize: number };

/**
 * An item for the feed to start at, the next time it loads (e.g. the scene Stash was playing from a queue opened in
 * Stash TV). Its first fetch gets the first `withinFirst` items, where the item is expected to be, rather than just a
 * page, so it's loaded in one go. Then it's dropped, whether the item was found or not.
 *
 * @see docs/media-loading.md § "Starting at an item"
 */
export type FeedStart = { itemId: string; withinFirst: number };

type FeedState = {
  source: FeedSource | undefined;
  // The server's list, position for position (see FeedPositions). Empty until the first page arrives.
  positions: (FeedEntry | undefined)[];
  // How many items the server says match, as of the last page fetched (less the deletes since)
  total: number | undefined;
  // Pages being fetched (numbered from 1, the source's page size long), so they aren't fetched twice at once
  pagesInFlight: Set<number>;
  // Pages whose last fetch failed: their placeholders offer to try again
  failedPages: Set<number>;
  // Every position deleted, in order, so a page requested before a delete and answered after it lands where it should
  deletes: number[];
  loading: boolean;
  error: Error | undefined;
  start: FeedStart | undefined;
  // A position for the feed to go back to once it next loads (see resumeFeedAt())
  resumePosition: number | undefined;
  // Whether the feed has ever had anything in it (not reset with the feed), to tell a first load from a later one
  everLoaded: boolean;
  // The position VideoScroller has as current, and one it's been asked to jump to (see jumpToPosition())
  currentPosition: number;
  jumpRequest: { position: number } | undefined;
};

const initialFeedState: FeedState = {
  source: undefined,
  positions: [],
  total: undefined,
  pagesInFlight: new Set(),
  failedPages: new Set(),
  deletes: [],
  loading: false,
  error: undefined,
  start: undefined,
  resumePosition: undefined,
  everLoaded: false,
  currentPosition: 0,
  jumpRequest: undefined,
};

// There's one feed, which FeedPage loads and everything reading it shares
export const useFeedStore = create<FeedState>(() => initialFeedState);

// Stash's mutations also garbage-collect the cache after evicting its lists, which would delete entities that only
// those lists referenced -- i.e. every loaded item past the first page. Retaining them keeps the feed's items cached.
function retain(client: ApolloClient<object>, cacheId: string) {
  if (client.cache instanceof InMemoryCache) client.cache.retain(cacheId);
}
function release(client: ApolloClient<object>, cacheId: string) {
  if (client.cache instanceof InMemoryCache) client.cache.release(cacheId);
}

function markerIsPlayable(
  marker: GQL.FindSceneMarkersForTvQuery["findSceneMarkers"]["scene_markers"][number],
): boolean {
  if (marker.seconds > marker.scene.files[0].duration) {
    logger.warn(
      `Marker with ID ${marker.id} has start time (${marker.seconds}s) greater than scene duration (${marker.scene.files[0].duration}s). This marker will be skipped.`,
      { marker },
    );
    return false;
  }
  return true;
}

function refFor(client: ApolloClient<object>, item: MediaItem): MediaItemRef | undefined {
  const cacheId = client.cache.identify(item.entity);
  return cacheId ? { id: item.id, entityType: item.entityType, cacheId } : undefined;
}

async function fetchPage(
  client: ApolloClient<object>,
  filter: MediaFilter,
  page: number,
  perPage: number,
): Promise<{ items: PageItem[]; total: number }> {
  // We manage pagination ourselves and so override whatever the saved filter had
  const pageFilter = { ...filter.generalFilter, page, per_page: perPage };
  const pageItem = (item: MediaItem): PageItem[] => {
    const ref = refFor(client, item);
    return ref ? [{ ref }] : [];
  };
  // Fetched once and never watched: there's no list query for Stash's evictions to trigger refetches of
  if (filter.ids) return fetchListPage(client, filter, filter.ids, page, perPage, pageItem);
  if (filter.entityType === "scene") {
    const { data } = await client.query<GQL.FindFullScenesForTvQuery, GQL.FindFullScenesForTvQueryVariables>({
      query: GQL.FindFullScenesForTvDocument,
      variables: { filter: pageFilter, scene_filter: filter.entityFilter },
      fetchPolicy: "network-only",
    });
    return {
      items: data.findScenes.scenes.flatMap((scene) => pageItem(sceneMediaItem(scene))),
      total: data.findScenes.count,
    };
  }
  const { data } = await client.query<GQL.FindSceneMarkersForTvQuery, GQL.FindSceneMarkersForTvQueryVariables>({
    query: GQL.FindSceneMarkersForTvDocument,
    variables: { filter: pageFilter, scene_marker_filter: filter.entityFilter },
    fetchPolicy: "network-only",
  });
  return {
    // A marker that can't be played still takes up its position in the server's list
    items: data.findSceneMarkers.scene_markers.flatMap((marker) =>
      markerIsPlayable(marker) ? pageItem(markerMediaItem(marker)) : [{ unplayable: true as const }],
    ),
    total: data.findSceneMarkers.count,
  };
}

/**
 * A page of a list of scenes or markers (see `ItemListSource`): its ids, fetched by id. Given ids, Stash returns all of
 * them, ignoring the filter's paging, so the feed pages through the ids itself. One deleted from Stash since it was
 * listed still takes up its position, showing nothing, as a marker that can't be played does.
 *
 * @see docs/channels.md § "Lists of scenes or markers"
 */
async function fetchListPage(
  client: ApolloClient<object>,
  filter: MediaFilter,
  listIds: string[],
  page: number,
  perPage: number,
  pageItem: (item: MediaItem) => PageItem[],
): Promise<{ items: PageItem[]; total: number }> {
  const ids = listIds.slice((page - 1) * perPage, page * perPage);
  const unplayable = { unplayable: true as const };
  if (filter.entityType === "scene") {
    const { found } = await fetchByIdsSkippingMissing(ids, async (pageIds) => {
      const { data } = await client.query<GQL.FindFullScenesForTvQuery, GQL.FindFullScenesForTvQueryVariables>({
        query: GQL.FindFullScenesForTvDocument,
        variables: { ids: pageIds },
        fetchPolicy: "network-only",
      });
      return data.findScenes.scenes;
    });
    return {
      items: ids.flatMap((id) => {
        const scene = found.get(id);
        return scene ? pageItem(sceneMediaItem(scene)) : [unplayable];
      }),
      total: listIds.length,
    };
  }
  const { found } = await fetchByIdsSkippingMissing(ids, async (pageIds) => {
    const { data } = await client.query<GQL.FindSceneMarkersForTvQuery, GQL.FindSceneMarkersForTvQueryVariables>({
      query: GQL.FindSceneMarkersForTvDocument,
      variables: { ids: pageIds },
      fetchPolicy: "network-only",
    });
    return data.findSceneMarkers.scene_markers;
  });
  return {
    items: ids.flatMap((id) => {
      const marker = found.get(id);
      return marker && markerIsPlayable(marker) ? pageItem(markerMediaItem(marker)) : [unplayable];
    }),
    total: listIds.length,
  };
}

/** What a feed listing the filter would be known by */
export function getFeedKey(filter: MediaFilter, pageSize: number) {
  const { entityType, generalFilter, entityFilter, ids } = filter;
  // Its ids too: two lists differ only in them
  return hashObject({ entityType, generalFilter, entityFilter, ids: ids ?? null, pageSize });
}

/** Have the feed list what the filter finds, from the start, unless it does already */
export function showInFeed(client: ApolloClient<object>, filter: MediaFilter, pageSize: number) {
  const key = getFeedKey(filter, pageSize);
  if (useFeedStore.getState().source?.key === key) return;
  logger.debug(`Filter changed to "${filter.name}", resetting the feed`);
  resetFeed(client, { key, filter, pageSize });
  loadFirstPages(client);
}

function resetFeed(client: ApolloClient<object>, source: FeedSource) {
  for (const entry of useFeedStore.getState().positions) if (isLoadedItem(entry)) release(client, entry.cacheId);
  // The start is kept: it's set before the feed it's for loads
  useFeedStore.setState((state) => ({
    ...initialFeedState,
    pagesInFlight: new Set(),
    failedPages: new Set(),
    source,
    loading: true,
    start: state.start,
    resumePosition: state.resumePosition,
    everLoaded: state.everLoaded,
  }));
}

/** Start the feed at the given item the next time it loads (see `FeedStart`) */
export function startFeedAt(start: FeedStart) {
  useFeedStore.setState({ start });
}

/**
 * Go back to a position the next time the feed loads, once its first page is in: where the active channel was before
 * a preview of another took the feed from it (see docs/channels.md § "Previewing a channel being edited"). By position
 * rather than by item, like a start, as it can be anywhere in the channel.
 */
export function resumeFeedAt(position: number) {
  useFeedStore.setState({ resumePosition: position });
}

/** The position the feed has as current */
export function getCurrentFeedPosition() {
  return useFeedStore.getState().currentPosition;
}

/** Forget the feed's start, once it's been moved to */
export function clearFeedStart() {
  useFeedStore.setState({ start: undefined });
}

/**
 * Fetch `perPage` items from `offset` (a multiple of `perPage`) and place them in the feed. While it's in flight, the
 * pages of the source's page size it covers aren't fetched again.
 */
async function fetchIntoFeed(client: ApolloClient<object>, source: FeedSource, offset: number, perPage: number) {
  const coveredPages = Array.from({ length: perPage / source.pageSize }, (_, i) => offset / source.pageSize + i + 1);
  const deletesBefore = useFeedStore.getState().deletes.length;
  useFeedStore.setState((state) => ({
    pagesInFlight: new Set([...state.pagesInFlight, ...coveredPages]),
    failedPages: new Set([...state.failedPages].filter((page) => !coveredPages.includes(page))),
  }));
  const page = offset / perPage + 1;
  logger.debug("Fetch media page {*}", { page, perPage });
  const settle = (state: FeedState) => new Set([...state.pagesInFlight].filter((page) => !coveredPages.includes(page)));
  try {
    const result = await fetchPage(client, source.filter, page, perPage);
    const state = useFeedStore.getState();
    if (state.source !== source) return; // The filter changed while this was in flight
    const placed = placePage(
      state.positions,
      { offset, items: result.items, total: result.total },
      state.deletes.slice(deletesBefore),
    );
    for (const ref of placed.added) retain(client, ref.cacheId);
    // A start that isn't where it was expected is dropped, so a later load doesn't jump there unexpectedly
    const startFound =
      !state.start ||
      offset !== 0 ||
      placed.positions.some((entry) => isLoadedItem(entry) && entry.id === state.start?.itemId);
    // Its first page in, the total's known: it can go back to where it was (see resumeFeedAt())
    const resume =
      offset === 0 && state.resumePosition !== undefined && placed.positions.length > 0
        ? {
            jumpRequest: { position: Math.min(state.resumePosition, placed.positions.length - 1) },
            resumePosition: undefined,
          }
        : {};
    useFeedStore.setState({
      positions: placed.positions,
      ...(startFound ? {} : { start: undefined }),
      ...resume,
      total: placed.positions.length,
      pagesInFlight: settle(state),
      loading: false,
      everLoaded: state.everLoaded || placed.positions.length > 0,
      error: undefined,
    });
  } catch (error) {
    const state = useFeedStore.getState();
    if (state.source !== source) return;
    logger.error("Failed to fetch media page {*}", { page, error });
    useFeedStore.setState({
      pagesInFlight: settle(state),
      failedPages: new Set([...state.failedPages, ...coveredPages]),
      loading: false,
      error: error instanceof Error ? error : new Error(String(error)),
    });
  }
}

/** The feed's first fetch: one page, or for a start every page up to where it's expected */
function loadFirstPages(client: ApolloClient<object>) {
  const { source, start } = useFeedStore.getState();
  if (!source) return;
  const perPage = start
    ? Math.max(1, Math.ceil(start.withinFirst / source.pageSize)) * source.pageSize
    : source.pageSize;
  return fetchIntoFeed(client, source, 0, perPage);
}

/**
 * Fetch whatever isn't loaded among positions `from`…`to`. With `inOrder`, the next page after the loaded ones
 * instead: the feed then loads from the top, without gaps (for the media modifier, which needs whole items in order).
 */
export function requestRange(client: ApolloClient<object>, from: number, to: number, inOrder = false) {
  const { source, positions, total, pagesInFlight } = useFeedStore.getState();
  if (!source || total === undefined) return; // The first fetch is still in flight
  const firstMissing = positions.findIndex((entry) => entry === undefined);
  const pages = inOrder
    ? firstMissing >= 0
      ? [Math.floor(firstMissing / source.pageSize) + 1]
      : []
    : missingPages(positions, from, to, source.pageSize);
  for (const page of pages) {
    if (pagesInFlight.has(page)) continue;
    void fetchIntoFeed(client, source, (page - 1) * source.pageSize, source.pageSize);
  }
}

export function removeFromFeed(client: ApolloClient<object>, id: string) {
  const { positions, total, deletes } = useFeedStore.getState();
  const index = positions.findIndex((entry) => isLoadedItem(entry) && entry.id === id);
  const entry = positions[index];
  if (!isLoadedItem(entry)) return;
  release(client, entry.cacheId);
  useFeedStore.setState({
    positions: positions.filter((_, i) => i !== index),
    total: total === undefined ? undefined : total - 1,
    deletes: [...deletes, index],
  });
}

/** Move the feed to a position, loaded or not (VideoScroller carries it out) */
export function jumpToPosition(position: number) {
  useFeedStore.setState({ jumpRequest: { position } });
}

/** What the feed's showing, by content: it changes when the channel or its filter does */
export function useFeedSourceKey() {
  return useFeedStore((state) => state.source?.key);
}

/** The position the feed has as current, kept up to date by VideoScroller */
export function useCurrentFeedPosition() {
  return useFeedStore((state) => state.currentPosition);
}

/** For VideoScroller: share the current position, and take the jump request it's carrying out */
export const feedNavigation = {
  setCurrentPosition: (position: number) => useFeedStore.setState({ currentPosition: position }),
  useJumpRequest: () => useFeedStore((state) => state.jumpRequest),
  clearJumpRequest: () => useFeedStore.setState({ jumpRequest: undefined }),
};

/** Whether a fetch of the page holding `position` failed (its placeholder offers to try again) */
export function useFeedPositionFailed(position: number) {
  return useFeedStore((state) =>
    state.source ? state.failedPages.has(Math.floor(position / state.source.pageSize) + 1) : false,
  );
}
