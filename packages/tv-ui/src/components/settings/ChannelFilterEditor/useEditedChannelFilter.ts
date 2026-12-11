import { useMemo } from "react";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { useConfigurationContext } from "stash-ui/dist/src/hooks/Config";
import { useTvConfig } from "../../../store/tvConfig";
import { editChannelFilter } from "../../../hooks/useMediaItemFilters";
import {
  ChannelConfig,
  getAllMediaSourceName,
  isTemporaryChannel,
  makeAllMediaFilter,
  TemporaryFilter,
} from "../../channels/channel-config";
import { normalizeFilter, useChannelDraft } from "../../channels/channel-drafts";

export type SavedChannelFilter = TemporaryFilter & Partial<Pick<GQL.SavedFilterDataFragment, "ui_options">>

/**
 * The filter of the channel being edited: as it's saved (in Stash, or for "All scenes" an empty filter with the
 * channel's override, its sort) and as edited,
 * and how to change it. The temporary channel's filter isn't saved anywhere, so it has no `baseline` and every change
 * is to its own filter.
 *
 * @see docs/channels.md § "Editing a channel's filter"
 */
export function useEditedChannelFilter(channelId: string) {
  const { configuration } = useConfigurationContext()
  const channel: ChannelConfig | undefined = useTvConfig(state => state.channels.find(c => c.id === channelId))
  const draft = useChannelDraft(channelId)
  // Channels have a single source for now
  const source = channel?.sources[0]
  const temporary = !!channel && isTemporaryChannel(channel)

  const savedFilterQuery = GQL.useFindSavedFilterQuery({
    variables: { id: source?.type === "stash-saved-filter" ? source.savedFilterId : "" },
    skip: source?.type !== "stash-saved-filter",
  })
  const savedStashFilter = savedFilterQuery.data?.findSavedFilter

  const savedFilter: SavedChannelFilter | undefined = useMemo(() => {
    if (!source) return undefined
    if (source.type === "temporary-filter") return source.filter
    if (source.type === "all") {
      const { mode, find_filter, object_filter } = makeAllMediaFilter(source)
      return { mode, name: getAllMediaSourceName(source.entityType), find_filter, object_filter }
    }
    if (!savedStashFilter) return undefined
    const { mode, name, find_filter, object_filter, ui_options } = savedStashFilter
    return { mode, name, find_filter, object_filter, ui_options }
  }, [source, savedStashFilter])

  const baseline = useMemo(
    () => temporary ? undefined : draft?.baseline ?? (savedFilter && normalizeFilter(savedFilter, configuration)),
    [temporary, draft?.baseline, savedFilter, configuration],
  )
  const filter = temporary ? savedFilter : draft?.filter ?? baseline

  function setFilter(edited: TemporaryFilter) {
    if (!channel || !savedFilter) return
    editChannelFilter(channel, edited, savedFilter, configuration)
  }

  return {
    channel,
    source,
    temporary,
    /** The filter as it's saved, undefined while it loads (or for the temporary channel, whose filter isn't saved) */
    savedFilter: temporary ? undefined : savedFilter,
    baseline,
    filter,
    /** Whether there are changes that aren't saved to Stash: always, for the temporary channel */
    unsaved: temporary || !!draft,
    loading: savedFilterQuery.loading,
    missing: source?.type === "stash-saved-filter" && !savedFilterQuery.loading && !savedStashFilter,
    setFilter,
  }
}
