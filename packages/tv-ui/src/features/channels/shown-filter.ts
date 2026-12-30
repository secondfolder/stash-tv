import { useMemo } from "react";
import type * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { create } from "zustand";
import { useGlobalState } from "../../base/globalState";
import { useTvConfig } from "../../config/tvConfig";
import { useWindowSize } from "../../shared/hooks/useWindowSize";
import type { MediaFilter } from "../feed/media-filter";
import {
  type ChannelConfig,
  type ChannelFilterPart,
  type ChannelSourceEntityType,
  type ChannelSourceTarget,
  getEditableSource,
  getSourceTargetKey,
  isRandomSort,
  makeAllMediaFilter,
  type StartupChannel,
  type TemporaryFilter,
  withEditableSource,
} from "./channel-config";
import {
  draftKey,
  getChannelDraft,
  getEffectiveSource,
  normalizeFilter,
  setChannelDraft,
  useChannelDraft,
} from "./channel-drafts";
import { getOrAddTemporaryChannel, updateChannel, useChannel } from "./channel-lists";
import { type LoadedFilter, type Orientation, toMediaFilter } from "./media-filter-from-saved";
import { useChannelsState } from "./channelsState";

/**
 * What the feed shows: the channel chosen, and the filter it was last loaded with. `useShownFilterLoading()` loads it,
 * in one place, and everything else only reads it.
 *
 * @see docs/channels.md § "Active channel"
 */
export const useShownFilterState = create<{
  /** The channel the feed is showing. `undefined` until the startup channel has been chosen, `null` if there's none
   * (no channels have been set up) in which case Stash's default filter is shown. */
  activeChannelId: string | null | undefined;
  /** The filter last loaded, which the feed shows until another has, and what it was loaded for (see `getLoadedForKey`) */
  loaded: { filter: LoadedFilter; loadedFor: string } | undefined;
  /** What the filter being loaded shows, where that's known yet, or else the one last loaded. Undefined if it couldn't be */
  entityType: ChannelSourceEntityType | undefined;
  loading: boolean;
  error: unknown;
  /** What a filter in random order is shuffled with: a new one for each channel shown */
  randomSeed: number;
  /**
   * Where the active channel was when a preview of another took the feed from it, to go back to once it's over: what
   * it was loaded for (see `getLoadedForKey`), its seed and its position
   */
  beforePreview?: { loadedFor: string; randomSeed: number; position: number };
}>(() => ({
  activeChannelId: undefined,
  loaded: undefined,
  entityType: undefined,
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
  useShownFilterState.setState({ activeChannelId: channelId });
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
  const { activeChannelId } = useShownFilterState.getState();
  const channel = getOrAddTemporaryChannel(target);
  // Showing another channel gets a new seed once it's loaded, but the same one wouldn't be loaded again
  const alreadyShown = activeChannelId === channel.id;
  setActiveChannel(channel.id);
  if (alreadyShown && isSortedRandomly(target)) useShownFilterState.setState({ randomSeed: getRandomSeed() });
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
  const activeChannelId = useShownFilterState((state) => state.activeChannelId);
  const channel = useChannelsState((state) =>
    state.temporaryChannels.find((channel) => channel.id === activeChannelId),
  );
  return ownFilterOf(channel);
}

/** The filter of the active channel's own, if it has one (see `useActiveChannelOwnFilter()`) */
export function getActiveChannelOwnFilter(): TemporaryFilter | undefined {
  const { activeChannelId } = useShownFilterState.getState();
  return ownFilterOf(useChannelsState.getState().temporaryChannels.find((channel) => channel.id === activeChannelId));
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
  const { activeChannelId } = useShownFilterState.getState();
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
  const showSettings = useGlobalState((state) => state.showSettings);
  const channelId = useChannelsState((state) => state.channelFilterEditor?.channelId);
  return showSettings ? channelId : undefined;
}

/** The channel chosen to watch (and the one shown at startup, if it's the last viewed) */
export function useActiveChannel(): ChannelConfig | undefined {
  return useChannel(useShownFilterState((state) => state.activeChannelId)).channel;
}

/**
 * The channel the feed shows (the active one, unless another's previewed while it's edited), and what it shows: its
 * unsaved draft's filter, if it has one (see docs/channels.md § "Editing a channel's filter")
 */
export function useShownChannel() {
  const activeChannelId = useShownFilterState((state) => state.activeChannelId);
  const { channel: activeChannel } = useChannel(activeChannelId);
  const { channel: previewedChannel } = useChannel(usePreviewChannelId());
  const channel = previewedChannel ?? activeChannel;
  // Still the active channel's while it's being deleted, or `null` with no channels
  const channelId = channel ? channel.id : activeChannelId;
  const draft = useChannelDraft(channelId);
  const sceneDraft = useChannelDraft(channelId && draftKey(channelId, "scenes"));
  return { channel, channelId, source: getEffectiveSource(channel, draft, sceneDraft) };
}

/** Whether the channel the feed shows plays scenes or markers (undefined until one has loaded) */
export function useCurrentChannelEntityType() {
  return useShownFilterState((state) => state.entityType);
}

/** The orientation scenes are limited to, when only showing those matching the window's */
export function useLimitOrientation(): Orientation | undefined {
  const onlyShowMatchingOrientation = useTvConfig((state) => state.onlyShowMatchingOrientation);
  const { orientation } = useWindowSize();
  return onlyShowMatchingOrientation && orientation !== "square" ? orientation : undefined;
}

/** The filter the feed shows: the one last loaded, or undefined until one has been */
export function useShownFilter(): MediaFilter | undefined {
  const loaded = useShownFilterState((state) => state.loaded?.filter);
  // A new seed shuffles a filter sorted randomly afresh, and changes nothing else's
  const randomSeed = useShownFilterState((state) =>
    isRandomSort(state.loaded?.filter.find_filter?.sort) ? state.randomSeed : 0,
  );
  const limitOrientation = useLimitOrientation();
  return useMemo(
    () => loaded && toMediaFilter(loaded, { randomSeed, limitOrientation }),
    [loaded, randomSeed, limitOrientation],
  );
}

/** What a filter was loaded for: the channel, and what its source points at */
export function getLoadedForKey(channelId: string | null | undefined, source: ChannelSourceTarget | undefined) {
  return JSON.stringify([channelId, getSourceTargetKey(source)]);
}

export function getRandomSeed() {
  return Math.round(Math.random() * 1000000);
}
