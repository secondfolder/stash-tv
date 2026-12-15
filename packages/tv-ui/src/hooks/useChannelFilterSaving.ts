import { useConfigurationContext } from "stash-ui/dist/src/hooks/Config";
import { useSaveFilter } from "stash-ui/dist/src/core/StashService";
import { useTvConfig } from "../store/tvConfig";
import { generateConfigId } from "../helpers/config-ids";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import {
  ChannelConfig,
  isRandomSort,
  isTemporaryChannel,
  NEW_FILTER_NAME,
  TemporaryFilter,
} from "../components/channels/channel-config";
import { discardChannelDraft, getChannelDraft, makeFilterModel } from "../components/channels/channel-drafts";
import { setActiveChannel, useMediaItemFilters } from "./useMediaItemFilters";

/**
 * Whether a filter can't be saved as a new Stash filter under the name it has, so one's asked for: none (blank, or
 * still a new channel's "New filter"), or the name of a filter of its type saved in Stash already
 */
export function needsNameToSave(name: string, savedFiltersOfMode: Pick<GQL.SavedFilterDataFragment, "name">[]) {
  const trimmed = name.trim()
  return !trimmed || trimmed === NEW_FILTER_NAME || savedFiltersOfMode.some(other => other.name.trim() === trimmed)
}

/** What becomes of the channel once its filter is saved as a new Stash filter */
export type SaveAsNewOutcome =
  /** The channel shows the new filter */
  | "switch"
  /** The channel goes back to its own filter, and the new one is added as a channel after it */
  | "add"

/**
 * Saving a channel's edited filter to Stash: over the Stash filter it shows, or as a new Stash filter
 *
 * @see docs/channels.md § "Saving"
 */
export function useChannelFilterSaving() {
  const saveFilter = useSaveFilter()
  const { configuration } = useConfigurationContext()
  const { activeChannel } = useMediaItemFilters()

  /** The filter the channel shows that would be saved: a filter of its own (only the temporary channel has one), or its draft's */
  function getUnsavedFilter(given: ChannelConfig): TemporaryFilter | undefined {
    // As it is now: a change passed on just before saving (see `passOnWaitingChanges()`) isn't in what was rendered
    const channel = useTvConfig.getState().channels.find(c => c.id === given.id) ?? given
    const source = channel.sources[0]
    if (source?.type === "temporary-filter") return source.filter
    return getChannelDraft(channel.id)?.filter
  }

  /**
   * Save the order of an "all" channel's draft (its sort and direction) to the channel, in its filter override: all
   * there is to an "all" channel besides what it shows. Anything else changed is a filter of its own, saved in Stash.
   */
  function saveOrderToChannel(channel: ChannelConfig) {
    const source = channel.sources[0]
    const draft = getChannelDraft(channel.id)
    if (source?.type !== "all" || !draft) {
      throw new Error("Only an \"all\" channel with unsaved changes can have its order saved to it")
    }
    const { sort, direction } = draft.filter.find_filter ?? {}
    const findFilter = {
      ...source.filterOverride?.find_filter,
      // Without the seed Stash's filter model gives it: the feed shuffles it with a seed of its own
      sort: isRandomSort(sort) ? "random" : sort,
      direction,
    }
    const savedSource = { ...source, filterOverride: { ...source.filterOverride, find_filter: findFilter } }
    useTvConfig.getState().set("channels", channels => channels.map(c => c.id === channel.id ? { ...c, sources: [savedSource] } : c))
    discardChannelDraft(channel.id)
  }

  /** Save the channel's draft over the Stash filter it shows */
  async function saveToChannelFilter(channel: ChannelConfig) {
    const source = channel.sources[0]
    const draft = getChannelDraft(channel.id)
    if (source?.type !== "stash-saved-filter" || !draft) {
      throw new Error("Only a channel showing a Stash filter, with unsaved changes, can be saved over its filter")
    }
    await saveFilter(makeFilterModel(draft.filter, configuration, draft.uiOptions), draft.filter.name, source.savedFilterId)
    discardChannelDraft(channel.id)
  }

  /** Save the channel's edited filter as a new Stash filter called `name`. Returns the new filter's id. */
  async function saveAsNewFilter(channel: ChannelConfig, name: string, outcome: SaveAsNewOutcome = "switch") {
    const filter = getUnsavedFilter(channel)
    if (!filter) throw new Error("The channel has no unsaved filter to save")
    const draft = getChannelDraft(channel.id)
    const result = await saveFilter(makeFilterModel(filter, configuration, draft?.uiOptions), name)
    const savedFilterId = result.data?.saveFilter.id
    if (!savedFilterId) throw new Error("Stash didn't return the saved filter")

    const savedSource = { type: "stash-saved-filter", savedFilterId } as const
    const { set: setTvConfig } = useTvConfig.getState()
    const wasActive = activeChannel?.id === channel.id

    discardChannelDraft(channel.id)
    if (isTemporaryChannel(channel)) {
      // It becomes a channel of its own, kept from now on
      keepAsChannel(savedSource, wasActive)
      return savedFilterId
    }

    if (outcome === "switch") {
      setTvConfig("channels", channels => channels.map(c => c.id === channel.id ? { ...c, sources: [savedSource] } : c))
    } else {
      const newChannel: ChannelConfig = { id: generateConfigId(), sources: [savedSource] }
      setTvConfig("channels", channels => {
        const index = channels.findIndex(c => c.id === channel.id)
        return [...channels.slice(0, index + 1), newChannel, ...channels.slice(index + 1)]
      })
    }
    return savedFilterId
  }

  /** The temporary channel becomes a channel showing the source, kept from now on, where it was in the list (last) */
  function keepAsChannel(source: ChannelConfig["sources"][number], wasActive: boolean) {
    const newChannel: ChannelConfig = { id: generateConfigId(), sources: [source] }
    useTvConfig.getState().set("channels", channels => [...channels.filter(c => !isTemporaryChannel(c)), newChannel])
    if (wasActive) setActiveChannel(newChannel.id)
    return newChannel
  }

  /**
   * Add the temporary channel to the list for good (its +), saving to Stash only what has to be: a filter of its own as a
   * new Stash filter called `name` (required for one); a Stash filter it shows over that filter only if it's been edited,
   * so changes made to it in Stash since aren't overwritten otherwise; an "all" channel's edited order to the channel.
   *
   * @see docs/channels.md § "Temporary channel"
   */
  async function addTemporaryChannel(channel: ChannelConfig, name?: string) {
    if (!isTemporaryChannel(channel)) throw new Error("Only the temporary channel can be added to the list")
    const wasActive = activeChannel?.id === channel.id
    if (channel.sources[0]?.type === "temporary-filter") {
      if (!name) throw new Error("A name is needed to save the channel's filter to Stash")
      await saveAsNewFilter(channel, name)
      return
    }
    if (getChannelDraft(channel.id)) {
      if (channel.sources[0]?.type === "stash-saved-filter") await saveToChannelFilter(channel)
      else saveOrderToChannel(channel)
    }
    // As it is now, an "all" channel with the order just saved to it
    const source = useTvConfig.getState().channels.find(c => c.id === channel.id)?.sources[0]
    if (!source) throw new Error("The temporary channel has gone")
    keepAsChannel(source, wasActive)
  }

  return { saveToChannelFilter, saveOrderToChannel, saveAsNewFilter, addTemporaryChannel, getUnsavedFilter }
}
