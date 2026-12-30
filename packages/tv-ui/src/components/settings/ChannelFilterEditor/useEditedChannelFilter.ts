import { useMemo } from "react";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { useConfigurationContext } from "stash-ui/dist/src/hooks/Config";
import { editChannelFilter } from "../../../hooks/useMediaItemFilters";
import {
  type ChannelFilterPart,
  getAllMediaSourceName,
  getEditableSource,
  makeAllMediaFilter,
  type TemporaryFilter,
} from "../../channels/channel-config";
import { useChannel } from "../../channels/channel-lists";
import { draftKey, normalizeFilter, useChannelDraft } from "../../channels/channel-drafts";

export type SavedChannelFilter = TemporaryFilter & Partial<Pick<GQL.SavedFilterDataFragment, "ui_options">>;

/**
 * The filter of the channel being edited: as it's saved (in Stash, or for "All scenes" an empty filter with the
 * channel's override, its sort) and as edited,
 * and how to change it. A filter of the channel's own (a `temporary-filter` source, as a temporary channel can have)
 * isn't saved anywhere, so it has no `baseline` and every change is to that filter. A temporary channel showing a
 * Stash filter or everything is edited as any channel is, with a draft. `part` is the part edited: the channel's filter
 * (a marker channel's marker filter, whether or not it has a scene filter), or the scene filter for its markers' scenes
 * (see `SceneMarkersSource`), which has a draft of its own.
 *
 * @see docs/channels.md § "Editing a channel's filter" and § "Scene filters for markers"
 */
export function useEditedChannelFilter(channelId: string, part: ChannelFilterPart = "filter") {
  const { configuration } = useConfigurationContext();
  const { channel, temporary } = useChannel(channelId);
  const draft = useChannelDraft(draftKey(channelId, part));
  // Channels have a single source for now
  const channelSource = channel?.sources[0];
  // The part of it that's edited
  const source = getEditableSource(channelSource, part);
  const ownFilter = source?.type === "temporary-filter";

  const savedFilterQuery = GQL.useFindSavedFilterQuery({
    variables: { id: source?.type === "stash-saved-filter" ? source.savedFilterId : "" },
    skip: source?.type !== "stash-saved-filter",
  });
  const savedStashFilter = savedFilterQuery.data?.findSavedFilter;

  const savedFilter: SavedChannelFilter | undefined = useMemo(() => {
    if (!source) return undefined;
    if (source.type === "temporary-filter") return source.filter;
    if (source.type === "all") {
      const { mode, find_filter, object_filter } = makeAllMediaFilter(source);
      return { mode, name: getAllMediaSourceName(source.entityType), find_filter, object_filter };
    }
    if (!savedStashFilter) return undefined;
    const { mode, name, find_filter, object_filter, ui_options } = savedStashFilter;
    return { mode, name, find_filter, object_filter, ui_options };
  }, [source, savedStashFilter]);

  const baseline = useMemo(
    () => (ownFilter ? undefined : (draft?.baseline ?? (savedFilter && normalizeFilter(savedFilter, configuration)))),
    [ownFilter, draft?.baseline, savedFilter, configuration],
  );
  const filter = ownFilter ? savedFilter : (draft?.filter ?? baseline);

  function setFilter(edited: TemporaryFilter) {
    if (!channel || !savedFilter) return;
    editChannelFilter(channel, edited, savedFilter, configuration, part);
  }

  return {
    channel,
    /** The part of the channel's source that's edited: a scene-markers source's scene filter, or the source */
    source,
    /** The channel's whole source */
    channelSource,
    part,
    temporary,
    /** Whether the channel shows a filter of its own, not saved anywhere (so there's nothing to revert to) */
    ownFilter,
    /** The filter as it's saved, undefined while it loads (or for a filter of the channel's own, which isn't saved) */
    savedFilter: ownFilter ? undefined : savedFilter,
    baseline,
    filter,
    /** Whether there are changes that aren't saved to Stash: always, for a filter of the channel's own */
    unsaved: ownFilter || !!draft,
    loading: savedFilterQuery.loading,
    missing: source?.type === "stash-saved-filter" && !savedFilterQuery.loading && !savedStashFilter,
    setFilter,
  };
}
