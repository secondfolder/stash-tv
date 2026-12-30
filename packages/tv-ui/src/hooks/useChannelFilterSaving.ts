import { useConfigurationContext } from "stash-ui/dist/src/hooks/Config";
import { useSaveFilter } from "stash-ui/dist/src/core/StashService";
import { useTvConfig } from "../store/tvConfig";
import { generateConfigId } from "../helpers/config-ids";
import type * as GQL from "stash-ui/dist/src/core/generated-graphql";
import {
  type ChannelConfig,
  type ChannelFilterPart,
  type ChannelSource,
  getEditableSource,
  isRandomSort,
  NEW_FILTER_NAME,
  type TemporaryFilter,
  withEditableSource,
} from "../components/channels/channel-config";
import { discardChannelDraft, draftKey, getChannelDraft, makeFilterModel } from "../components/channels/channel-drafts";
import {
  findChannel,
  isTemporaryChannel,
  keepTemporaryChannel,
  updateChannel,
} from "../components/channels/channel-lists";
import { setActiveChannel, useMediaItemFilters } from "./useMediaItemFilters";

/**
 * Whether a filter can't be saved as a new Stash filter under the name it has, so one's asked for: none (blank, or
 * still a new channel's "New filter"), or the name of a filter of its type saved in Stash already
 */
export function needsNameToSave(name: string, savedFiltersOfMode: Pick<GQL.SavedFilterDataFragment, "name">[]) {
  const trimmed = name.trim();
  return !trimmed || trimmed === NEW_FILTER_NAME || savedFiltersOfMode.some((other) => other.name.trim() === trimmed);
}

/** What becomes of the channel once its filter is saved as a new Stash filter */
export type SaveAsNewOutcome =
  /** The channel shows the new filter */
  | "switch"
  /** The channel goes back to its own filter, and the new one is added as a channel after it */
  | "add";

/**
 * Saving a channel's edited filter to Stash: over the Stash filter it shows, or as a new Stash filter. `part` is the part
 * saved: the channel's filter, or the scene filter for its markers' scenes (see `SceneMarkersSource`).
 *
 * @see docs/channels.md § "Saving"
 */
export function useChannelFilterSaving() {
  const saveFilter = useSaveFilter();
  const { configuration } = useConfigurationContext();
  const { activeChannel } = useMediaItemFilters();

  /** The filter the channel shows that would be saved: a filter of its own (only temporary channels have one), or its draft's */
  function getUnsavedFilter(given: ChannelConfig, part: ChannelFilterPart = "filter"): TemporaryFilter | undefined {
    // As it is now: a change passed on just before saving (see `passOnWaitingChanges()`) isn't in what was rendered
    const channel = findChannel(given.id) ?? given;
    const source = getEditableSource(channel.sources[0], part);
    if (source?.type === "temporary-filter") return source.filter;
    return getChannelDraft(draftKey(channel.id, part))?.filter;
  }

  /**
   * Save the order of an "all" channel's draft (its sort and direction) to the channel, in its filter override: all
   * there is to an "all" channel besides what it shows. Anything else changed is a filter of its own, saved in Stash.
   */
  function saveOrderToChannel(channel: ChannelConfig) {
    // Its marker filter, if it has a scene filter for its markers' scenes
    const source = getEditableSource(channel.sources[0]);
    const draft = getChannelDraft(channel.id);
    if (source?.type !== "all" || !draft) {
      throw new Error('Only an "all" channel with unsaved changes can have its order saved to it');
    }
    const { sort, direction } = draft.filter.find_filter ?? {};
    const findFilter = {
      ...source.filterOverride?.find_filter,
      // Without the seed Stash's filter model gives it: the feed shuffles it with a seed of its own
      sort: isRandomSort(sort) ? "random" : sort,
      direction,
    };
    const savedSource = { ...source, filterOverride: { ...source.filterOverride, find_filter: findFilter } };
    updateChannel(channel.id, (c) => ({ ...c, sources: [withEditableSource(c.sources[0], savedSource)] }));
    discardChannelDraft(channel.id);
  }

  /** Save the channel's draft over the Stash filter it shows */
  async function saveToChannelFilter(channel: ChannelConfig, part: ChannelFilterPart = "filter") {
    const source = getEditableSource(channel.sources[0], part);
    const key = draftKey(channel.id, part);
    const draft = getChannelDraft(key);
    if (source?.type !== "stash-saved-filter" || !draft) {
      throw new Error("Only a channel showing a Stash filter, with unsaved changes, can be saved over its filter");
    }
    await saveFilter(
      makeFilterModel(draft.filter, configuration, draft.uiOptions),
      draft.filter.name,
      source.savedFilterId,
    );
    discardChannelDraft(key);
  }

  /**
   * Keep the edited scene filter for a marker channel's scenes with the channel, as a filter of its own, rather than
   * saving it over the Stash filter it was (unlinking it from that)
   */
  function keepSceneFilterInChannel(channel: ChannelConfig) {
    const filter = getUnsavedFilter(channel, "scenes");
    if (!filter) throw new Error("The channel has no unsaved scene filter");
    updateChannel(channel.id, (c) => ({
      ...c,
      sources: [withEditableSource(c.sources[0], { type: "temporary-filter", filter }, "scenes")],
    }));
    discardChannelDraft(draftKey(channel.id, "scenes"));
  }

  /**
   * Save the channel's edited filter (or the scene filter for its markers' scenes) as a new Stash filter called `name`,
   * shown in its place. Returns the new filter's id.
   */
  async function saveAsNewFilter(
    channel: ChannelConfig,
    name: string,
    outcome: SaveAsNewOutcome = "switch",
    part: ChannelFilterPart = "filter",
  ) {
    const filter = getUnsavedFilter(channel, part);
    if (!filter) throw new Error("The channel has no unsaved filter to save");
    const key = draftKey(channel.id, part);
    const draft = getChannelDraft(key);
    const result = await saveFilter(makeFilterModel(filter, configuration, draft?.uiOptions), name);
    const savedFilterId = result.data?.saveFilter.id;
    if (!savedFilterId) throw new Error("Stash didn't return the saved filter");

    // In place of the part that was edited, as the channel is now
    const currentSource = (findChannel(channel.id) ?? channel).sources[0];
    const savedSource = withEditableSource(currentSource, { type: "stash-saved-filter", savedFilterId }, part);
    const { set: setTvConfig } = useTvConfig.getState();

    discardChannelDraft(key);
    // A scene filter's linked in place, whatever the channel
    if (part === "scenes") {
      updateChannel(channel.id, (c) => ({ ...c, sources: [savedSource] }));
      return savedFilterId;
    }
    if (isTemporaryChannel(channel)) {
      // It's saved, showing the new filter
      keep(channel, savedSource);
      return savedFilterId;
    }

    if (outcome === "switch") {
      setTvConfig("channels", (channels) =>
        channels.map((c) => (c.id === channel.id ? { ...c, sources: [savedSource] } : c)),
      );
    } else {
      const newChannel: ChannelConfig = { id: generateConfigId(), sources: [savedSource] };
      setTvConfig("channels", (channels) => {
        const index = channels.findIndex((c) => c.id === channel.id);
        return [...channels.slice(0, index + 1), newChannel, ...channels.slice(index + 1)];
      });
    }
    return savedFilterId;
  }

  /**
   * The temporary channel moves to the end of the saved channels, showing the source. Shown, it's remembered as the
   * last viewed now it'll be there next time.
   */
  function keep(channel: ChannelConfig, source: ChannelSource) {
    keepTemporaryChannel(channel.id, source);
    if (activeChannel?.id === channel.id) setActiveChannel(channel.id);
  }

  /**
   * Save a temporary channel (its +), moving it to the saved channels, saving to Stash only what has to be: a filter of
   * its own as a new Stash filter called `name` (required for one); a Stash filter it shows over that filter only if it's
   * been edited, so changes made to it in Stash since aren't overwritten otherwise; an "all" channel's edited order to
   * the channel.
   *
   * @see docs/channels.md § "Temporary channels"
   */
  async function saveTemporaryChannel(channel: ChannelConfig, name?: string) {
    if (!isTemporaryChannel(channel)) throw new Error("Only a temporary channel can be saved");
    const editable = getEditableSource(channel.sources[0]);
    if (editable?.type === "temporary-filter") {
      if (!name) throw new Error("A name is needed to save the channel's filter to Stash");
      await saveAsNewFilter(channel, name);
      return;
    }
    if (getChannelDraft(channel.id)) {
      if (editable?.type === "stash-saved-filter") await saveToChannelFilter(channel);
      else saveOrderToChannel(channel);
    }
    // Edits to the Stash scene filter for its markers' scenes are saved over it, as its filter's are
    if (getChannelDraft(draftKey(channel.id, "scenes"))) await saveToChannelFilter(channel, "scenes");
    // As it is now, an "all" channel with the order just saved to it
    const source = findChannel(channel.id)?.sources[0];
    if (!source) throw new Error("The temporary channel has gone");
    keep(channel, source);
  }

  return {
    saveToChannelFilter,
    saveOrderToChannel,
    saveAsNewFilter,
    saveTemporaryChannel,
    getUnsavedFilter,
    keepSceneFilterInChannel,
  };
}
