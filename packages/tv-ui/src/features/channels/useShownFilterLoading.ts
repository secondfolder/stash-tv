import { useApolloClient } from "@apollo/client";
import { useEffect } from "react";
import { useLatest } from "react-use";
import { useConfigurationContext } from "stash-ui/dist/src/hooks/Config";
import { useShallow } from "zustand/react/shallow";
import { useTvConfig } from "../../config/tvConfig";
import { getCurrentFeedPosition, resumeFeedAt, startFeedAt } from "../feed/feed-store";
import { filterModeToEntityType, getChannelSourceInfo } from "./channel-config";
import { getEffectiveSource } from "./channel-drafts";
import { findChannel } from "./channel-lists";
import { getFilterForNoChannels, loadSource } from "./load-source";
import { getQueryStringFilter } from "./query-string-filter";
import {
  getLoadedForKey,
  getRandomSeed,
  getStartupChannel,
  showTemporaryFilter,
  showTemporarySource,
  useActiveChannel,
  useShownChannel,
  useShownFilterState,
} from "./shown-filter";
import { getStashQueue, removeStashQueueParamsFromUrl } from "./stash-queue";
import { useSavedFilters } from "./useSavedFilters";

/**
 * Choose the startup channel, and load the shown channel's filter for everything to read. Only `FeedPage` calls this, as
 * it's always mounted: when whichever component read the filter first did the loading, it stopped for good once that one
 * unmounted (e.g. a slide's change channel button, scrolled away), and changing channel then did nothing.
 *
 * @see docs/channels.md § "Active channel"
 */
export function useShownFilterLoading() {
  const activeChannelId = useShownFilterState((state) => state.activeChannelId);
  const activeChannelExists = !!useActiveChannel();
  const { channelId: shownChannelId, source: shownSource } = useShownChannel();
  const loadedFor = getLoadedForKey(shownChannelId, shownSource);
  const { availableSavedFilters, availableSavedFiltersLoading } = useSavedFilters();
  const apolloClient = useApolloClient();
  const channels = useTvConfig((state) => state.channels);
  const { configuration: { ui: { defaultFilters: { scenes: stashDefaultScenesFilter } = {} } = {} } = {} } =
    useConfigurationContext();

  // Note where the active channel is when a preview of another takes the feed from it, to go back there after
  const previewing = shownChannelId !== activeChannelId;
  useEffect(() => {
    if (!previewing) return;
    const { loaded, randomSeed, activeChannelId } = useShownFilterState.getState();
    const activeLoadedFor = getLoadedForKey(activeChannelId, getEffectiveSource(findChannel(activeChannelId)));
    if (loaded?.loadedFor !== activeLoadedFor) return;
    useShownFilterState.setState({
      beforePreview: { loadedFor: activeLoadedFor, randomSeed, position: getCurrentFeedPosition() },
    });
  }, [previewing]);

  // Choose the startup channel on initial load, and move to another channel if the active one is deleted
  useEffect(() => {
    if (activeChannelId === undefined) chooseStartupChannel();
    else if (!activeChannelExists && (activeChannelId !== null || channels.length)) {
      useShownFilterState.setState({ activeChannelId: channels[0]?.id ?? null });
    }
  }, [activeChannelId, activeChannelExists, channels]);

  // Load the shown channel's filter (the active one's, or a previewed one's) whenever what it points at changes. Not
  // whenever its source, or the list of Stash's filters, is a new object, so those are read as they are at the time.
  const latest = useLatest({ shownSource, availableSavedFilters, previewing });
  useEffect(() => {
    if (availableSavedFiltersLoading) return;
    if (activeChannelId === undefined || (activeChannelId !== null && !findChannel(activeChannelId))) return;
    const { shownSource, availableSavedFilters } = latest.current;

    let cancelled = false;
    // Whether it's scenes or markers, if that's known, is shown at once rather than when the filter's loaded
    const entityType = shownSource && getChannelSourceInfo(shownSource, availableSavedFilters, false).entityType;
    useShownFilterState.setState({
      loading: true,
      error: undefined,
      ...(entityType && { entityType }),
    });

    // (With no channels, there's no source)
    const loading = shownSource
      ? loadSource(apolloClient, shownSource)
      : Promise.resolve(getFilterForNoChannels(stashDefaultScenesFilter));
    loading
      .then((filter) => {
        if (cancelled) return;
        // Back from a preview: where it was, in the same order
        const { beforePreview } = useShownFilterState.getState();
        const resuming = beforePreview?.loadedFor === loadedFor;
        if (resuming) resumeFeedAt(beforePreview.position);
        useShownFilterState.setState({
          randomSeed: resuming ? beforePreview.randomSeed : getRandomSeed(),
          loaded: { filter, loadedFor },
          entityType: filterModeToEntityType(filter.mode),
          loading: false,
          ...(resuming || !latest.current.previewing ? { beforePreview: undefined } : {}),
        });
      })
      .catch((error) => {
        if (cancelled) return;
        useShownFilterState.setState({ error, entityType: undefined, loading: false });
      });

    return () => {
      cancelled = true;
    };
  }, [apolloClient, availableSavedFiltersLoading, activeChannelId, loadedFor, stashDefaultScenesFilter]);
}

/**
 * Choose what the feed shows to begin with: what the page was opened with, or else the startup channel
 *
 * @see docs/channels.md § "Startup channel"
 */
function chooseStartupChannel() {
  const urlParams = new URLSearchParams(window.location.search);
  // Opened with a queue from Stash's scene page: at the scene Stash was playing
  const stashQueue = getStashQueue(urlParams);
  if (stashQueue) {
    if (stashQueue.start) startFeedAt(stashQueue.start);
    showTemporarySource(stashQueue.source);
    removeStashQueueParamsFromUrl();
    return;
  }
  // Opened with a filter from another plugin, in Stash's own filter query-string format. Unlike Stash's own queue, its
  // params are left on the URL, so reloading (or sharing the link) shows the same filter again.
  const queryStringFilter = getQueryStringFilter(urlParams);
  if (queryStringFilter) {
    showTemporaryFilter(queryStringFilter.filter);
    return;
  }
  const { channels, startupChannel, lastViewedChannelId } = useTvConfig.getState();
  useShownFilterState.setState({
    activeChannelId: getStartupChannel(channels, startupChannel, lastViewedChannelId)?.id ?? null,
  });
}

/** Whether the shown channel's filter is loading, or what's needed to load it, and why it couldn't be, if it couldn't */
export function useShownFilterStatus() {
  const { availableSavedFiltersLoading } = useSavedFilters();
  const { loading, error } = useShownFilterState(
    useShallow((state) => ({ loading: state.loading, error: state.error })),
  );
  return { mediaItemFiltersLoading: availableSavedFiltersLoading || loading, mediaItemFiltersError: error };
}
