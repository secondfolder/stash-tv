import type * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { ListFilterModel } from "stash-ui/dist/src/models/list-filter/filter";
import {
  type ChannelConfig,
  type ChannelDraft,
  type ChannelFilterPart,
  type ChannelSource,
  getEditableSource,
  isRandomSort,
  type TemporaryFilter,
  withEditableSource,
} from "./channel-config";
import { useChannelsState } from "./channelsState";

export type { ChannelDraft } from "./channel-config";

/**
 * What a channel's draft of a part of its filter is kept under in `modifiedChannels`: the channel's id for its filter,
 * and a key of its own for the scene filter for a marker channel's scenes (see `SceneMarkersSource`)
 */
export function draftKey(channelId: string, part: ChannelFilterPart = "filter") {
  return part === "scenes" ? `${channelId}:scenes` : channelId;
}

/** The channel's unsaved draft, if it has one */
export function useChannelDraft(channelId: string | null | undefined): ChannelDraft | undefined {
  return useChannelsState((state) => (channelId ? state.modifiedChannels[channelId] : undefined));
}

/** Every channel's unsaved draft, by channel id */
export function useChannelDrafts(): Record<string, ChannelDraft> {
  return useChannelsState((state) => state.modifiedChannels);
}

export function getChannelDraft(channelId: string | null | undefined): ChannelDraft | undefined {
  return channelId ? useChannelsState.getState().modifiedChannels[channelId] : undefined;
}

/**
 * Set the channel's edited filter. One that's the same as the saved filter (`baseline`) isn't a draft: it's dropped,
 * so undoing every change leaves the channel unchanged.
 */
export function setChannelDraft(channelId: string, draft: ChannelDraft) {
  useChannelsState.getState().set("modifiedChannels", (drafts) => {
    const { [channelId]: _previous, ...others } = drafts;
    return isSameFilter(draft.filter, draft.baseline) ? others : { ...others, [channelId]: draft };
  });
}

/** Drop the channels' unsaved changes */
export function discardChannelDraft(...channelIds: string[]) {
  useChannelsState.getState().set("modifiedChannels", (drafts) => {
    if (!channelIds.some((id) => id in drafts)) return drafts;
    return Object.fromEntries(Object.entries(drafts).filter(([id]) => !channelIds.includes(id)));
  });
}

/**
 * What the channel's source shows: with its draft's filter, if it has one (as a temporary filter, in place of the
 * filter: a marker channel's marker filter, whether or not it has a scene filter), and its scene filter's draft, if it
 * has one, in place of the scene filter. A filter of the channel's own (a `temporary-filter` source) never has a draft:
 * it's edited itself.
 */
export function getEffectiveSource(
  channel: ChannelConfig | undefined,
  draft: ChannelDraft | undefined = getChannelDraft(channel?.id),
  sceneDraft: ChannelDraft | undefined = channel && getChannelDraft(draftKey(channel.id, "scenes")),
): ChannelSource | undefined {
  // Channels have a single source for now
  let source = channel?.sources[0];
  if (!source) return source;
  if (draft) source = withEditableSource(source, { type: "temporary-filter", filter: draft.filter });
  if (sceneDraft && getEditableSource(source, "scenes")) {
    source = withEditableSource(source, { type: "temporary-filter", filter: sceneDraft.filter }, "scenes");
  }
  return source;
}

/** A filter model, as Stash's filter controls edit, of a filter in the shape Stash saves them in */
export function makeFilterModel(
  filter: TemporaryFilter,
  config?: GQL.ConfigDataFragment,
  uiOptions?: GQL.SavedFilterDataFragment["ui_options"],
): ListFilterModel {
  const model = new ListFilterModel(filter.mode, config);
  model.configureFromSavedFilter({
    ...filter,
    ui_options: uiOptions,
    id: "",
    filter: "",
  } as GQL.SavedFilterDataFragment);
  return model;
}

/**
 * A filter model back in the shape Stash saves filters in, named `name`. A random sort is left without the seed
 * Stash's model gives it (`random_1234`), a new one each time a model's made: with it the same filter, read twice,
 * wouldn't be the same, so it'd look changed (and the editor would drop what's being typed for it). The feed shuffles
 * with a seed of its own.
 */
export function filterFromModel(model: ListFilterModel, name: string): TemporaryFilter {
  const findFilter = model.makeFindFilter();
  return {
    mode: model.mode,
    name,
    find_filter: {
      q: findFilter.q || undefined,
      sort: isRandomSort(findFilter.sort) ? "random" : findFilter.sort,
      direction: findFilter.direction,
      per_page: findFilter.per_page,
    },
    object_filter: model.makeSavedFilter(),
  };
}

/**
 * The filter as the editor would make it, so a filter can be compared with an edited one: Stash's filter model
 * rewrites what it reads (e.g. fills in a criterion's defaults), so the same filter, unedited, would otherwise look
 * changed.
 */
export function normalizeFilter(filter: TemporaryFilter, config?: GQL.ConfigDataFragment): TemporaryFilter {
  return filterFromModel(makeFilterModel(filter, config), filter.name);
}

export function isSameFilter(a: TemporaryFilter, b: TemporaryFilter) {
  return (
    a.mode === b.mode &&
    a.name === b.name &&
    stableStringify(a.find_filter) === stableStringify(b.find_filter) &&
    stableStringify(a.object_filter) === stableStringify(b.object_filter)
  );
}

/** The criteria (by type, e.g. "rating100") whose values differ between the two filters */
export function getChangedCriteria(filter: TemporaryFilter, baseline: TemporaryFilter): Set<string> {
  const a = (filter.object_filter ?? {}) as Record<string, unknown>;
  const b = (baseline.object_filter ?? {}) as Record<string, unknown>;
  const changed = new Set<string>();
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (stableStringify(a[key]) !== stableStringify(b[key])) changed.add(key);
  }
  return changed;
}

function stableStringify(value: unknown): string {
  return (
    JSON.stringify(value, (_key, inner) => {
      if (inner && typeof inner === "object" && !Array.isArray(inner)) {
        return Object.fromEntries(
          Object.entries(inner as Record<string, unknown>)
            .filter(([, v]) => v !== undefined)
            .sort(([x], [y]) => x.localeCompare(y)),
        );
      }
      return inner;
    }) ?? "undefined"
  );
}
