import { useApolloClient, type ApolloClient, type NormalizedCacheObject } from "@apollo/client";
import { useEffect, useMemo } from "react";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { ListFilterModel } from "stash-ui/dist/src/models/list-filter/filter";
import { useTvConfig } from "../store/tvConfig";
import { useWindowSize } from "./useWindowSize";
import { create } from "zustand";
import { useConditionalMemo } from "./useMemoConditional";
import { useConfigurationContext } from "stash-ui/dist/src/hooks/Config";
import { useFindSavedFilters } from "stash-ui/dist/src/core/StashService";
import {
  type ChannelConfig,
  type ChannelSourceTarget,
  entityTypeToFilterMode,
  filterModeToEntityType,
  getEditableSource,
  getSourceTargetKey,
  isRandomSort,
  makeAllMediaFilter,
  makeEmptySavedFilter,
  type ChannelFilterPart,
  type StartupChannel,
  type TemporaryFilter,
  withEditableSource,
} from "../components/channels/channel-config";
import { getOrAddTemporaryChannel, updateChannel, useAllChannels } from "../components/channels/channel-lists";
import { getStashQueue, removeStashQueueParamsFromUrl } from "../components/channels/stash-queue";
import { getQueryStringFilter } from "../components/channels/query-string-filter";
// biome-ignore lint/suspicious/noImportCycles: goes once what the feed shows is worked out outside hooks
import { getCurrentFeedPosition, resumeFeedAt, startFeedAt } from "./useMediaItems";
import { useGlobalState } from "../store/globalState";
import {
  draftKey,
  getChannelDraft,
  getEffectiveSource,
  normalizeFilter,
  setChannelDraft,
  useChannelDraft,
} from "../components/channels/channel-drafts";
import { useShallow } from "zustand/react/shallow";

/** In Stash a filter has a different format when it's saved vs when it's used in a search. The stash codebase doesn't
 * seem to do a great job of naming these different formats to make that clear. When a filter is saved it usually just
 * referred to as a saved filter but when it's used in a search it's referred to as a by the type of entity being
 * searched, like a media item filter.
 *
 * To make this clearer we use "saved filter" to refer to a filter in its saved format (or "saved media item filter" for
 * specifically a media item filter) and "searchable filter" to refer to a filter in its searchable format (or "searchable
 * media item filter" for specifically a media item filter).
 *
 * The rest of the Stash TV codebase pretty much only deals with the searchable format so we just hide this distinction
 * and only present the searchable format outside of this file which we simply refer to as a "filter" (or "media item filter"
 * for specifically a media item filter).
 */

/**
 * A list of scenes or markers is loaded as a blank filter with their ids (see `ItemListSource`), and the markers in a
 * scene filter's scenes as a marker filter with that scene filter (see `SceneMarkersSource`)
 */
type SavedMediaItemFilter = GQL.SavedFilter & { ids?: string[]; sceneFilter?: GQL.SavedFilter };

export type SearchableMediaItemFilter = {
  savedFilter?: SavedMediaItemFilter;
  generalFilter: GQL.FindFullScenesForTvQueryVariables["filter"];
  /**
   * Only these scenes or markers, in this order, for a list of them (see `ItemListSource`). The filter's ignored, and
   * the feed pages through the ids itself (see `fetchPage()` in `useMediaItems`).
   */
  ids?: string[];
} & (
  | {
      entityFilter: GQL.FindFullScenesForTvQueryVariables["scene_filter"];
      entityType: "scene";
    }
  | {
      entityFilter: GQL.FindSceneMarkersForTvQueryVariables["scene_marker_filter"];
      entityType: "marker";
    }
);

type EntityType = SearchableMediaItemFilter["entityType"];

const useGlobalFilterState = create<{
  /** The channel the feed is showing. `undefined` until the startup channel has been chosen, `null` if there's none
   * (no channels have been set up) in which case Stash's default filter is shown. */
  activeChannelId: string | null | undefined;
  currentSavedFilter: SavedMediaItemFilter | undefined;
  /** The channel and source `currentSavedFilter` was loaded for (see `getLoadedForKey`) */
  currentSavedFilterLoadedFor?: string;
  loading: boolean;
  error: unknown;
  randomSeed?: number;
  /**
   * Where the active channel was when a preview of another took the feed from it, to go back to once it's over: what
   * it was loaded for (see `getLoadedForKey`), its seed and its position
   */
  beforePreview?: { loadedFor: string; randomSeed?: number; position: number };
}>(() => ({
  activeChannelId: undefined,
  currentSavedFilter: undefined,
  loading: false,
  error: undefined,
  randomSeed: getRandomSeed(),
}));

/**
 * Pick the channel to show when Stash TV loads.
 *
 * @see docs/channels.md § "Startup channel"
 */
export function getStartupChannel(
  channels: ChannelConfig[],
  startupChannel: StartupChannel,
  lastViewedChannelId: string | undefined,
) {
  if (startupChannel === "last-viewed") {
    const lastViewed = channels.find((channel) => channel.id === lastViewedChannelId);
    if (lastViewed) return lastViewed;
  }
  return channels[0];
}

/**
 * Switch the feed to the given channel. A temporary channel isn't remembered as the last viewed: it won't be there next
 * time, so the last saved channel chosen before it is shown (see docs/channels.md § "Temporary channels").
 */
export function setActiveChannel(channelId: string) {
  useGlobalFilterState.setState({ activeChannelId: channelId });
  const { channels, set: setTvConfig } = useTvConfig.getState();
  if (channels.some((channel) => channel.id === channelId)) setTvConfig("lastViewedChannelId", channelId);
}

/**
 * Switch the feed to a temporary channel showing what's given (e.g. a filter saved in Stash that isn't a channel): the
 * one already showing it, with any edits made to it, or a new one at the end of the temporary channels. One sorted
 * randomly is shuffled afresh even if the feed was already showing it (e.g. the same performer picked in the search
 * again). Returns the channel's id.
 *
 * @see docs/channels.md § "Temporary channels"
 */
export function showTemporarySource(target: ChannelSourceTarget): string {
  const { activeChannelId } = useGlobalFilterState.getState();
  const channel = getOrAddTemporaryChannel(target);
  // Showing another channel gets a new seed once it's loaded, but the same one wouldn't be loaded again
  const alreadyShown = activeChannelId === channel.id;
  setActiveChannel(channel.id);
  if (alreadyShown && isSortedRandomly(target)) useGlobalFilterState.setState({ randomSeed: getRandomSeed() });
  return channel.id;
}

/** Whether what a source shows is in random order (as far as can be told without loading a Stash filter) */
function isSortedRandomly(source: ChannelSourceTarget) {
  if (source.type === "temporary-filter") return isRandomSort(source.filter.find_filter?.sort);
  if (source.type === "all") return isRandomSort(makeAllMediaFilter(source).find_filter?.sort);
  if (source.type === "scene-markers") return isSortedRandomly(source.markers);
  return false;
}

/** Switch the feed to a temporary channel showing the given filter (see `showTemporarySource()`). Returns its id. */
export function showTemporaryFilter(filter: TemporaryFilter): string {
  return showTemporarySource({ type: "temporary-filter", filter });
}

/**
 * The filter of the active channel's own (a `temporary-filter` source, which only temporary channels have), if it has
 * one: what an entity's popover can add the entity to, or remove it from
 */
export function useActiveChannelOwnFilter(): TemporaryFilter | undefined {
  const activeChannelId = useGlobalFilterState((state) => state.activeChannelId);
  const channel = useGlobalState((state) => state.temporaryChannels.find((channel) => channel.id === activeChannelId));
  return ownFilterOf(channel);
}

/** The filter of the active channel's own, if it has one (see `useActiveChannelOwnFilter()`) */
export function getActiveChannelOwnFilter(): TemporaryFilter | undefined {
  const { activeChannelId } = useGlobalFilterState.getState();
  return ownFilterOf(useGlobalState.getState().temporaryChannels.find((channel) => channel.id === activeChannelId));
}

function ownFilterOf(channel: ChannelConfig | undefined) {
  const source = channel?.sources[0];
  return source?.type === "temporary-filter" ? source.filter : undefined;
}

/**
 * Change the active channel's own filter (e.g. adding an entity to it). Its order's part of the filter, so it's still
 * random if it was.
 */
export function changeActiveChannelOwnFilter(filter: TemporaryFilter) {
  const { activeChannelId } = useGlobalFilterState.getState();
  if (!activeChannelId || !getActiveChannelOwnFilter()) return;
  updateChannel(activeChannelId, (channel) => ({ ...channel, sources: [{ type: "temporary-filter", filter }] }));
}

/**
 * Change what the channel shows to the edited filter, without saving it to Stash. A filter of the channel's own (a
 * `temporary-filter` source, a temporary channel's, or a scene filter for a marker channel's scenes) is changed; a
 * channel showing a Stash filter or everything, a temporary one too, gets a draft (see `ChannelDraft`) against
 * `savedFilter`, the filter it shows as it's saved, or loses its draft if the filter's been edited back to that. `part`
 * is the part edited: the channel's filter, or the scene filter for its markers' scenes.
 *
 * @see docs/channels.md § "Editing a channel's filter"
 */
export function editChannelFilter(
  channel: ChannelConfig,
  filter: TemporaryFilter,
  savedFilter: TemporaryFilter & Partial<Pick<GQL.SavedFilterDataFragment, "ui_options">>,
  config?: GQL.ConfigDataFragment,
  part: ChannelFilterPart = "filter",
) {
  if (getEditableSource(channel.sources[0], part)?.type === "temporary-filter") {
    updateChannel(channel.id, (c) => ({
      ...c,
      sources: c.sources.map((source, index) =>
        index === 0 ? withEditableSource(source, { type: "temporary-filter", filter }, part) : source,
      ),
    }));
    return;
  }
  const key = draftKey(channel.id, part);
  const baseline = getChannelDraft(key)?.baseline ?? normalizeFilter(savedFilter, config);
  setChannelDraft(key, { filter, baseline, uiOptions: savedFilter.ui_options });
}

/**
 * The channel the feed previews in place of the active one, if any: the one whose filter is open in the settings'
 * editor, while they're open
 *
 * @see docs/channels.md § "Previewing a channel being edited"
 */
function usePreviewChannelId() {
  return useGlobalState((state) => (state.showSettings ? state.channelFilterEditor?.channelId : undefined));
}

/**
 * Whether the channel the feed shows plays scenes or markers (undefined until one has loaded), without everything else
 * `useMediaItemFilters()` works out, so it's cheap enough for every slide's action buttons. Briefly the last channel's
 * while another channel's filter loads.
 */
export function useCurrentChannelEntityType() {
  return useGlobalFilterState(
    (state) => state.currentSavedFilter && filterModeToEntityType(state.currentSavedFilter.mode),
  );
}

export function useMediaItemFilters() {
  const {
    activeChannelId,
    currentSavedFilter,
    loading: mediaItemFiltersLoading,
    error: mediaItemFiltersError,
    randomSeed,
    currentSavedFilterLoadedFor,
  } = useGlobalFilterState(
    useShallow((state) => ({
      activeChannelId: state.activeChannelId,
      currentSavedFilter: state.currentSavedFilter,
      loading: state.loading,
      error: state.error,
      randomSeed: state.randomSeed,
      currentSavedFilterLoadedFor: state.currentSavedFilterLoadedFor,
    })),
  );
  const {
    data: { findSavedFilters: availableSavedSceneFilters = [] } = {},
    loading: loadingAvailableSavedSceneFilters,
  } = useFindSavedFilters(GQL.FilterMode.Scenes);

  const {
    data: { findSavedFilters: availableSavedMarkerFilters = [] } = {},
    loading: loadingAvailableSavedMarkerFilters,
  } = useFindSavedFilters(GQL.FilterMode.SceneMarkers);

  const loadingDataRequiredBeforeLoadingCurrentFilter =
    loadingAvailableSavedSceneFilters || loadingAvailableSavedMarkerFilters;

  const onlyShowMatchingOrientation = useTvConfig((state) => state.onlyShowMatchingOrientation);
  // Saved and temporary: either can be shown
  const channels = useAllChannels();
  const { orientation } = useWindowSize();

  const activeChannel = channels.find((channel) => channel.id === activeChannelId);
  // What the feed shows: the channel being edited while it's previewed, otherwise the active channel
  const previewChannelId = usePreviewChannelId();
  const shownChannel = channels.find((channel) => channel.id === previewChannelId) ?? activeChannel;
  const shownChannelId = shownChannel ? shownChannel.id : activeChannelId;
  // What it shows: its unsaved draft's filter, if it has one (see docs/channels.md § "Editing a channel's filter")
  const shownSource = getEffectiveSource(
    shownChannel,
    useChannelDraft(shownChannelId),
    useChannelDraft(shownChannelId && draftKey(shownChannelId, "scenes")),
  );
  // Until the shown channel's filter has loaded, `currentSavedFilter` is still the last channel's
  const currentSavedFilterIsActive = currentSavedFilterLoadedFor === getLoadedForKey(shownChannelId, shownSource);

  let limitOrientation: "landscape" | "portrait" | undefined = undefined;
  if (onlyShowMatchingOrientation && orientation !== "square") {
    limitOrientation = orientation;
  }

  const currentSearchableFilter = useMemo(
    () => (currentSavedFilter ? convertSavedToSearchableFilter(currentSavedFilter) : undefined),
    // A new seed shuffles a filter sorted randomly afresh, and changes nothing else's
    [currentSavedFilter, isRandomSort(currentSavedFilter?.find_filter?.sort) && randomSeed, limitOrientation],
  );
  const lastLoadedCurrentMediaItemFilter = useConditionalMemo(
    () => currentSearchableFilter,
    [currentSearchableFilter],
    !loadingDataRequiredBeforeLoadingCurrentFilter && !mediaItemFiltersLoading && currentSavedFilterIsActive,
  );

  function convertSavedToSearchableFilter(savedFilter: SavedMediaItemFilter): SearchableMediaItemFilter {
    function getGeneralFilter() {
      const filter = new ListFilterModel(savedFilter.mode);
      filter.configureFromSavedFilter(savedFilter);
      const updatedFilter = { ...filter.makeFindFilter() };

      // Shuffled with the feed's own seed, new for each channel loaded, rather than the one it was saved with
      if (isRandomSort(updatedFilter.sort)) {
        updatedFilter.sort = `random_${randomSeed}`;
      }

      return updatedFilter;
    }

    function addSceneFiltersMods(sceneFilter: GQL.FindFullScenesForTvQueryVariables["scene_filter"]) {
      if (limitOrientation) {
        sceneFilter = sceneFilter || {};
        sceneFilter.orientation = {
          value: [limitOrientation.toUpperCase() as GQL.OrientationEnum, "SQUARE" as GQL.OrientationEnum],
        };
      }
      return sceneFilter;
    }

    /**
     * The markers' scenes: those the scene filter finds that have markers (its own "Has markers" replaced, whatever it
     * was), so whatever counts or lists the scenes only counts those with markers to show. The scene filter's search
     * term and order are left out: a scene filter within a marker filter has neither.
     */
    function getSceneMarkersSceneFilter(sceneSavedFilter: GQL.SavedFilter): GQL.SceneFilterType {
      const filter = new ListFilterModel(sceneSavedFilter.mode);
      filter.configureFromSavedFilter(sceneSavedFilter);
      return { ...filter.makeFilter(), has_markers: "true" };
    }

    function getSceneFilter() {
      const filter = new ListFilterModel(savedFilter.mode);
      filter.configureFromSavedFilter(savedFilter);

      return addSceneFiltersMods(filter.makeFilter());
    }

    function getMarkerFilter() {
      const filter = new ListFilterModel(savedFilter.mode);
      filter.configureFromSavedFilter(savedFilter);

      const markerFilter: GQL.FindSceneMarkersForTvQueryVariables["scene_marker_filter"] = filter.makeFilter();
      markerFilter.scene_filter = addSceneFiltersMods(
        savedFilter.sceneFilter ? getSceneMarkersSceneFilter(savedFilter.sceneFilter) : markerFilter.scene_filter,
      );

      return markerFilter;
    }

    const sharedProps = {
      savedFilter,
      generalFilter: getGeneralFilter(),
    };

    if (savedFilter.mode === GQL.FilterMode.Scenes) {
      return {
        ...sharedProps,
        entityFilter: getSceneFilter(),
        entityType: "scene",
        ids: savedFilter.ids,
      };
    } else if (savedFilter.mode === GQL.FilterMode.SceneMarkers) {
      return {
        ...sharedProps,
        entityFilter: getMarkerFilter(),
        entityType: "marker",
        ids: savedFilter.ids,
      };
    } else {
      throw new Error(`Unsupported saved filter mode: ${savedFilter.mode}`);
    }
  }

  const availableSavedFilters = useMemo(() => {
    const savedFilters = [];
    const savedFiltersByType: [EntityType, GQL.SavedFilterDataFragment[]][] = [
      ["scene", availableSavedSceneFilters],
      ["marker", availableSavedMarkerFilters],
    ];
    for (const [entityType, savedFiltersOfType] of savedFiltersByType) {
      for (const savedFilter of savedFiltersOfType) {
        savedFilters.push({
          ...savedFilter,
          entityType,
        });
      }
    }
    return savedFilters;
  }, [availableSavedSceneFilters, availableSavedMarkerFilters]);

  return {
    mediaItemFiltersLoading: loadingDataRequiredBeforeLoadingCurrentFilter || mediaItemFiltersLoading,
    /** Whether the saved filters available in Stash are still loading */
    availableSavedFiltersLoading: loadingAvailableSavedSceneFilters || loadingAvailableSavedMarkerFilters,
    mediaItemFiltersError,
    currentMediaItemFilter: currentSearchableFilter,
    lastLoadedCurrentMediaItemFilter,
    /** The orientation scenes are limited to, when only showing those matching the window's */
    limitOrientation,
    /** The channel chosen to watch (and the one shown at startup, if it's the last viewed) */
    activeChannel,
    /**
     * The channel the feed shows: the active one, unless another's previewed while it's edited (see
     * docs/channels.md § "Previewing a channel being edited")
     */
    shownChannel,
    shownChannelId,
    shownSource,
    setActiveChannel,
    showTemporaryFilter,
    availableSavedFilters,
  };
}

/**
 * Choose the startup channel, and load the active channel's filter into the state every `useMediaItemFilters()` reads.
 * Only `FeedPage` calls this, as it's always mounted: when the first `useMediaItemFilters()` caller to mount did the
 * loading, it stopped for good once that one unmounted (e.g. a slide's change channel button, scrolled away), and
 * changing channel then did nothing.
 *
 * @see docs/channels.md § "Active channel"
 */
export function useMediaItemFilterLoading() {
  const activeChannelId = useGlobalFilterState((state) => state.activeChannelId);
  const {
    activeChannel,
    shownChannelId,
    shownSource,
    availableSavedFilters,
    availableSavedFiltersLoading: loadingDataRequiredBeforeLoadingCurrentFilter,
  } = useMediaItemFilters();
  const apolloClient = useApolloClient() as ApolloClient<NormalizedCacheObject>;
  const { channels, startupChannel, lastViewedChannelId } = useTvConfig(
    useShallow((state) => ({
      channels: state.channels,
      startupChannel: state.startupChannel,
      lastViewedChannelId: state.lastViewedChannelId,
    })),
  );
  const { configuration: { ui: { defaultFilters: { scenes: stashDefaultScenesFilter } = {} } = {} } = {} } =
    useConfigurationContext();

  const shownSourceTargetKey = getSourceTargetKey(shownSource);

  // Note where the active channel is when a preview of another takes the feed from it, to go back there after
  const previewing = shownChannelId !== activeChannelId;
  useEffect(() => {
    if (!previewing) return;
    const { currentSavedFilterLoadedFor, randomSeed } = useGlobalFilterState.getState();
    const activeLoadedFor = getLoadedForKey(
      activeChannelId,
      getEffectiveSource(activeChannel, getChannelDraft(activeChannelId ?? "")),
    );
    if (currentSavedFilterLoadedFor !== activeLoadedFor) return;
    useGlobalFilterState.setState({
      beforePreview: { loadedFor: activeLoadedFor, randomSeed, position: getCurrentFeedPosition() },
    });
  }, [previewing]);

  // Choose the startup channel on initial load, and move to another channel if the active one is deleted
  useEffect(() => {
    if (activeChannelId === undefined) {
      // Opened with a queue from Stash's scene page: show it rather than the startup channel, at the scene Stash was playing
      const stashQueue = getStashQueue(new URLSearchParams(window.location.search));
      if (stashQueue) {
        if (stashQueue.start) startFeedAt(stashQueue.start);
        showTemporarySource(stashQueue.source);
        removeStashQueueParamsFromUrl();
        return;
      }
      // Opened with a filter from another plugin, in Stash's own filter query-string format: show it rather than
      // the startup channel. Unlike Stash's own queue, its params are left on the URL, so reloading (or sharing the
      // link) shows the same filter again.
      const queryStringFilter = getQueryStringFilter(new URLSearchParams(window.location.search));
      if (queryStringFilter) {
        showTemporaryFilter(queryStringFilter.filter);
        return;
      }
      useGlobalFilterState.setState({
        activeChannelId: getStartupChannel(channels, startupChannel, lastViewedChannelId)?.id ?? null,
      });
    } else if (!activeChannel && (activeChannelId !== null || channels.length)) {
      useGlobalFilterState.setState({ activeChannelId: channels[0]?.id ?? null });
    }
  }, [activeChannelId, activeChannel, channels]);

  // Load the shown channel's filter (the active one's, or a previewed one's) whenever what it points at changes
  useEffect(() => {
    if (loadingDataRequiredBeforeLoadingCurrentFilter) return;
    if (activeChannelId === undefined || (activeChannelId !== null && !activeChannel)) return;
    const loadedFor = getLoadedForKey(shownChannelId, shownSource);

    let cancelled = false;
    useGlobalFilterState.setState({ loading: true, error: undefined });

    // Place most of the logic into a separate function so we can use async/await
    async function loadShownSource(): Promise<SavedMediaItemFilter> {
      if (!shownSource) {
        // No channels so we use the default Stash filter, or if there's none an empty filter
        if (stashDefaultScenesFilter) {
          return {
            ...stashDefaultScenesFilter,
            filter: "", // The filter prop is deprecated in favour of find_filter and object_filter, and it's not
            // provided when getting a default saved filter so we can safely set an empty string here.
          };
        }
        return makeEmptySavedFilter(GQL.FilterMode.Scenes);
      }
      return await loadSource(shownSource);
    }

    async function loadSource(source: ChannelSourceTarget, optimistic = true): Promise<SavedMediaItemFilter> {
      if (source.type === "all") return makeAllMediaFilter(source);
      if (source.type === "stash-saved-filter") {
        const id = source.savedFilterId;
        const { name, entityType } = availableSavedFilters.find((f) => f.id === id) || {};
        if (optimistic && name && entityType) {
          // Optimistically set the filter so change is immediately reflected in the UI
          useGlobalFilterState.setState({
            currentSavedFilter: {
              id,
              mode: entityTypeToFilterMode(entityType),
              name: name,
              filter: "", // See the comment above about the `filter` prop
            },
          });
        }
        const savedFilter = await fetchSavedFilterFromStash(apolloClient, id);
        if (!savedFilter) {
          throw new Error(
            "The filter used by this channel no longer exists in Stash. Edit or delete the channel in settings.",
          );
        }
        return {
          ...savedFilter,
          filter: "", // See the comment above about the `filter` prop
        };
      }
      if (source.type === "temporary-filter") {
        return {
          ...source.filter,
          id: "",
          filter: "", // See the comment above about the `filter` prop
        };
      }
      if (source.type === "item-list") {
        return {
          ...makeEmptySavedFilter(entityTypeToFilterMode(source.entityType)),
          name: source.name,
          ids: source.ids,
        };
      }
      if (source.type === "scene-markers") {
        // The marker filter, with the scene filter for its scenes (see `getSceneMarkersSceneFilter()`)
        const [markerFilter, sceneFilter] = await Promise.all([
          loadSource(source.markers),
          loadSource(source.scenes, false).catch((error: unknown) => {
            throw source.scenes.type === "stash-saved-filter"
              ? new Error(
                  "The scene filter used by this channel no longer exists in Stash. Edit or delete the channel in settings.",
                )
              : error;
          }),
        ]);
        return { ...markerFilter, sceneFilter };
      }
      source satisfies never;
      throw new Error(`Unsupported channel source: ${JSON.stringify(source)}`);
    }

    loadShownSource()
      .then((savedFilter) => {
        if (cancelled) return;
        // Back from a preview: where it was, in the same order
        const { beforePreview } = useGlobalFilterState.getState();
        const resuming = beforePreview?.loadedFor === loadedFor;
        if (resuming) resumeFeedAt(beforePreview.position);
        useGlobalFilterState.setState({
          randomSeed: resuming ? beforePreview.randomSeed : getRandomSeed(),
          currentSavedFilter: savedFilter,
          currentSavedFilterLoadedFor: loadedFor,
          loading: false,
          ...(resuming || !previewing ? { beforePreview: undefined } : {}),
        });
      })
      .catch((error) => {
        if (cancelled) return;
        useGlobalFilterState.setState({ error, currentSavedFilter: undefined, loading: false });
      });

    return () => {
      cancelled = true;
    };
  }, [
    loadingDataRequiredBeforeLoadingCurrentFilter,
    activeChannelId,
    shownChannelId,
    shownSourceTargetKey,
    stashDefaultScenesFilter,
  ]);
}

async function fetchSavedFilterFromStash(
  apolloClient: ApolloClient<NormalizedCacheObject>,
  filterId: string,
): Promise<GQL.SavedFilterDataFragment | null> {
  const { data } = await apolloClient.query<GQL.FindSavedFilterQuery, GQL.FindSavedFilterQueryVariables>({
    query: GQL.FindSavedFilterDocument,
    variables: { id: filterId },
  });

  return data?.findSavedFilter ?? null;
}

/** What a filter was loaded for: the channel, and what its source points at */
function getLoadedForKey(channelId: string | null | undefined, source: ChannelSourceTarget | undefined) {
  return JSON.stringify([channelId, getSourceTargetKey(source)]);
}

function getRandomSeed() {
  return Math.round(Math.random() * 1000000);
}
