import { type ApolloClient, useApolloClient } from "@apollo/client";
import { getLogger } from "@logtape/logtape";
import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useShallow } from "zustand/react/shallow";
import { useTvConfig } from "../../config/tvConfig";
import { getFunctionFromString } from "../../shared/helpers/getFunctionFromString";
import { type MediaItem, type MediaItemRef, readMediaItem } from "../../shared/helpers/mediaItem";
import { memoizeLast } from "../../shared/helpers/memoizeLast";
import { type FeedPositions, isLoadedItem } from "./feed-positions";
import { clearFeedStart, getFeedKey, removeFromFeed, requestRange, showInFeed, useFeedStore } from "./feed-store";
import type { MediaFilter } from "./media-filter";

declare global {
  interface Window {
    mediaItems?: MediaItem[];
    modifiedMediaItems?: MediaItem[];
  }
}

const logger = getLogger(["stash-tv", "useMediaItems"]);

function readMediaItems(client: ApolloClient<object>, refs: MediaItemRef[]) {
  return refs.flatMap((ref) => readMediaItem(client.cache, ref) ?? []);
}

// Shared by everything that reads the feed, so it's worked out once for them all
const getModifier = memoizeLast((modifierFunction: string | undefined) => {
  const modifier = getFunctionFromString(modifierFunction);
  return typeof modifier === "function" ? (modifier as (items: MediaItem[]) => unknown) : undefined;
});

const applyModifier = memoizeLast(
  (
    client: ApolloClient<object>,
    positions: FeedPositions,
    modifier: (items: MediaItem[]) => unknown,
  ): FeedPositions => {
    // The modifier works on full items, read from the cache as they are now (it doesn't re-run on later updates)
    const refs = positions.filter(isLoadedItem);
    try {
      const modifiedItems = modifier(readMediaItems(client, refs));
      if (!Array.isArray(modifiedItems)) return positions;
      const refsById = new Map(refs.map((ref) => [ref.id, ref]));
      return modifiedItems.flatMap((item) => refsById.get(item?.id) ?? []);
    } catch (error) {
      logger.error(`Media items modifier function threw an error`, { error });
      return positions;
    }
  },
);

const limitTo = memoizeLast((positions: FeedPositions, maxMedia: number) => positions.slice(0, maxMedia));

/** What the feed shows of what's loaded: all of it, but for the developer options' modifier and limit */
function useFeedPositions() {
  const client = useApolloClient();
  const { maxMedia, modifierFunction } = useTvConfig(
    useShallow((state) => ({
      maxMedia: state.maxMedia,
      modifierFunction: state.showDevOptions ? state.mediaItemsModifierFunction : undefined,
    })),
  );
  const loadedPositions: FeedPositions = useFeedStore((state) => state.positions);
  const modifier = getModifier(modifierFunction);
  const modified = modifier ? applyModifier(client, loadedPositions, modifier) : loadedPositions;
  const positions = typeof maxMedia === "number" ? limitTo(modified, maxMedia) : modified;
  return { positions, hasModifier: !!modifier };
}

/**
 * Load the feed with what the filter finds, from the start whenever the filter (or the page size) changes. Only
 * `FeedPage` calls this. Returns whether the feed's still what was loaded for the last filter, in the one render before
 * it's reset.
 *
 * @see docs/media-loading.md § "The feed store (module-level)"
 */
export function useFeedLoading(filter: MediaFilter | undefined) {
  const client = useApolloClient();
  const pageSize = useTvConfig((state) => state.pageSize);
  const shownKey = useFeedStore((state) => state.source?.key);
  // Before the browser paints, so nothing's seen of the feed as it was (e.g. empty, as if the new filter found nothing)
  useLayoutEffect(() => {
    if (filter) showInFeed(client, filter, pageSize);
  }, [client, filter, pageSize]);

  const showDevOptions = useTvConfig((state) => state.showDevOptions);
  const loadedPositions = useFeedStore((state) => state.positions);
  const { positions } = useFeedPositions();
  useEffect(() => {
    if (showDevOptions) {
      window.mediaItems = readMediaItems(client, loadedPositions.filter(isLoadedItem));
      window.modifiedMediaItems = readMediaItems(client, positions.filter(isLoadedItem));
    } else {
      delete window.mediaItems;
      delete window.modifiedMediaItems;
    }
  }, [client, showDevOptions, loadedPositions, positions]);

  return !!filter && getFeedKey(filter, pageSize) !== shownKey;
}

/** The feed: what's in it, and asking for more. Everything calling this reads the same one, loaded by `useFeedLoading()` */
export function useMediaItems() {
  const client = useApolloClient();
  const { positions, hasModifier } = useFeedPositions();
  const { loading, error, start, everLoaded } = useFeedStore(
    useShallow((state) => ({
      loading: state.loading,
      error: state.error,
      start: state.start,
      everLoaded: state.everLoaded,
    })),
  );

  // The modifier works on whole items in order, so with one the feed loads from the top without gaps: the next page
  // once what's asked for reaches the end of what it shows
  const shownLengthRef = useRef(0);
  shownLengthRef.current = positions.length;
  const requestMediaItems = useCallback(
    (from: number, to: number) => {
      if (!hasModifier) requestRange(client, from, to);
      else if (to >= shownLengthRef.current) requestRange(client, from, to, true);
    },
    [client, hasModifier],
  );
  const removeMediaItem = useCallback((id: string) => removeFromFeed(client, id), [client]);

  // Where the feed should move to, once its start is loaded
  const startIndex = start ? positions.findIndex((entry) => isLoadedItem(entry) && entry.id === start.itemId) : -1;

  return {
    /** The feed, position for position: loaded items, collapsed positions, and `undefined` for those not loaded yet */
    positions,
    /** Fetch what isn't loaded among the given positions */
    requestMediaItems,
    removeMediaItem,
    mediaItemsError: error,
    mediaItemsLoading: loading,
    mediaItemsNeverLoaded: !everLoaded,
    /** The index of the item the feed should start at, once it's loaded (see `FeedStart`) */
    startIndex: startIndex >= 0 ? startIndex : undefined,
    clearFeedStart,
  };
}
