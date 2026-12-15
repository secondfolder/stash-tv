import { create } from "zustand";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { ListFilterModel } from "stash-ui/dist/src/models/list-filter/filter";
import { ChannelConfig, ChannelSource, isRandomSort, TemporaryFilter } from "./channel-config";

/**
 * Edits to a channel's Stash filter that haven't been saved to Stash. They're never persisted, so they're gone once
 * Stash TV closes, like the temporary channel. The temporary channel never has one: its filter isn't saved anywhere, so
 * editing it changes its source's filter directly.
 *
 * @see docs/channels.md § "Editing a channel's filter"
 */
export type ChannelDraft = {
  /** The edited filter, which the feed shows in place of the channel's own */
  filter: TemporaryFilter
  /** The channel's filter as it's saved, in the same form, to tell what's changed */
  baseline: TemporaryFilter
  /** The saved filter's display settings in Stash's own lists, kept when the draft is saved over it */
  uiOptions?: GQL.SavedFilterDataFragment["ui_options"]
}

const useChannelDraftsStore = create<{ drafts: Record<string, ChannelDraft> }>(() => ({ drafts: {} }))

/** The channel's unsaved draft, if it has one */
export function useChannelDraft(channelId: string | null | undefined): ChannelDraft | undefined {
  return useChannelDraftsStore(state => channelId ? state.drafts[channelId] : undefined)
}

/** Every channel's unsaved draft, by channel id */
export function useChannelDrafts(): Record<string, ChannelDraft> {
  return useChannelDraftsStore(state => state.drafts)
}

export function getChannelDraft(channelId: string | null | undefined): ChannelDraft | undefined {
  return channelId ? useChannelDraftsStore.getState().drafts[channelId] : undefined
}

/**
 * Set the channel's edited filter. One that's the same as the saved filter (`baseline`) isn't a draft: it's dropped,
 * so undoing every change leaves the channel unchanged.
 */
export function setChannelDraft(channelId: string, draft: ChannelDraft) {
  useChannelDraftsStore.setState(({ drafts }) => {
    const { [channelId]: _previous, ...others } = drafts
    return { drafts: isSameFilter(draft.filter, draft.baseline) ? others : { ...others, [channelId]: draft } }
  })
}

/** Drop the channel's unsaved changes */
export function discardChannelDraft(channelId: string) {
  useChannelDraftsStore.setState(({ drafts }) => {
    if (!(channelId in drafts)) return { drafts }
    const { [channelId]: _discarded, ...others } = drafts
    return { drafts: others }
  })
}

/** Drop every draft, e.g. between tests */
export function clearChannelDrafts() {
  useChannelDraftsStore.setState({ drafts: {} })
}

/**
 * What the channel's source shows: its draft's filter if it has one (as a temporary filter), otherwise the source. A
 * filter of the channel's own (a `temporary-filter` source) never has a draft: it's edited itself.
 */
export function getEffectiveSource(
  channel: ChannelConfig | undefined,
  draft: ChannelDraft | undefined = getChannelDraft(channel?.id),
): ChannelSource | undefined {
  // Channels have a single source for now
  const source = channel?.sources[0]
  if (!source || !draft) return source
  return { type: "temporary-filter", filter: draft.filter }
}

/** A filter model, as Stash's filter controls edit, of a filter in the shape Stash saves them in */
export function makeFilterModel(
  filter: TemporaryFilter,
  config?: GQL.ConfigDataFragment,
  uiOptions?: GQL.SavedFilterDataFragment["ui_options"],
): ListFilterModel {
  const model = new ListFilterModel(filter.mode, config)
  model.configureFromSavedFilter({ ...filter, ui_options: uiOptions, id: "", filter: "" } as GQL.SavedFilterDataFragment)
  return model
}

/**
 * A filter model back in the shape Stash saves filters in, named `name`. A random sort is left without the seed
 * Stash's model gives it (`random_1234`), a new one each time a model's made: with it the same filter, read twice,
 * wouldn't be the same, so it'd look changed (and the editor would drop what's being typed for it). The feed shuffles
 * with a seed of its own.
 */
export function filterFromModel(model: ListFilterModel, name: string): TemporaryFilter {
  const findFilter = model.makeFindFilter()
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
  }
}

/**
 * The filter as the editor would make it, so a filter can be compared with an edited one: Stash's filter model
 * rewrites what it reads (e.g. fills in a criterion's defaults), so the same filter, unedited, would otherwise look
 * changed.
 */
export function normalizeFilter(filter: TemporaryFilter, config?: GQL.ConfigDataFragment): TemporaryFilter {
  return filterFromModel(makeFilterModel(filter, config), filter.name)
}

export function isSameFilter(a: TemporaryFilter, b: TemporaryFilter) {
  return a.mode === b.mode && a.name === b.name
    && stableStringify(a.find_filter) === stableStringify(b.find_filter)
    && stableStringify(a.object_filter) === stableStringify(b.object_filter)
}

/** The criteria (by type, e.g. "rating100") whose values differ between the two filters */
export function getChangedCriteria(filter: TemporaryFilter, baseline: TemporaryFilter): Set<string> {
  const a = (filter.object_filter ?? {}) as Record<string, unknown>
  const b = (baseline.object_filter ?? {}) as Record<string, unknown>
  const changed = new Set<string>()
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (stableStringify(a[key]) !== stableStringify(b[key])) changed.add(key)
  }
  return changed
}

function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_key, inner) => {
    if (inner && typeof inner === "object" && !Array.isArray(inner)) {
      return Object.fromEntries(
        Object.entries(inner as Record<string, unknown>)
          .filter(([, v]) => v !== undefined)
          .sort(([x], [y]) => x.localeCompare(y)),
      )
    }
    return inner
  }) ?? "undefined"
}
