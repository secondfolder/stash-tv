import { useConfigurationContext } from "stash-ui/dist/src/hooks/Config";
import { useSaveFilter } from "stash-ui/dist/src/core/StashService";
import { useTvConfig } from "../store/tvConfig";
import { generateConfigId } from "../helpers/config-ids";
import { ChannelConfig, isRandomSort, isTemporaryChannel, TemporaryFilter } from "../components/channels/channel-config";
import { discardChannelDraft, getChannelDraft, makeFilterModel } from "../components/channels/channel-drafts";
import { setActiveChannel, useMediaItemFilters } from "./useMediaItemFilters";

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

  /** The filter the channel shows that would be saved: its draft's, or the temporary channel's own */
  function getUnsavedFilter(given: ChannelConfig): TemporaryFilter | undefined {
    // As it is now: a change passed on just before saving (see `passOnWaitingChanges()`) isn't in what was rendered
    const channel = useTvConfig.getState().channels.find(c => c.id === given.id) ?? given
    const source = channel.sources[0]
    if (isTemporaryChannel(channel)) return source?.type === "temporary-filter" ? source.filter : undefined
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

    if (isTemporaryChannel(channel)) {
      // It becomes a channel of its own, kept from now on
      const newChannel: ChannelConfig = { id: generateConfigId(), sources: [savedSource] }
      setTvConfig("channels", channels => [...channels.filter(c => !isTemporaryChannel(c)), newChannel])
      if (wasActive) setActiveChannel(newChannel.id)
      return savedFilterId
    }

    discardChannelDraft(channel.id)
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

  return { saveToChannelFilter, saveOrderToChannel, saveAsNewFilter, getUnsavedFilter }
}
