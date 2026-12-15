import * as yup from "yup";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { generateConfigId } from "../../helpers/config-ids";

/**
 * A channel is an entry in the user's list of things the feed can show. It's made of one or more sources, each of
 * which supplies media. Channels and sources store references (e.g. a Stash saved filter's id), never copies of what
 * they point to, so things like a renamed filter are reflected immediately.
 *
 * @see docs/channels.md
 */

export type ChannelSourceEntityType = "scene" | "marker"

/** A filter saved in Stash */
export type StashSavedFilterSource = {
  type: "stash-saved-filter"
  savedFilterId: string
}

/** Every scene, or every marker, in Stash */
export type AllMediaSource = {
  type: "all"
  entityType: ChannelSourceEntityType
  /**
   * Parts of a filter merged over the blank one everything's loaded with (see `makeAllMediaFilter`). It could be any
   * part of a filter, but only the sort order can be set (in the channel's filter editor): anything more is a filter of
   * its own, saved in Stash.
   */
  filterOverride?: FilterOverride
}

/** Parts of a filter, merged over another: its search and sort, and criteria (each replacing the same criterion) */
export type FilterOverride = Partial<Pick<GQL.SavedFilter, "find_filter" | "object_filter">>

/**
 * A filter held in the channel itself rather than saved in Stash, e.g. made by "View in feed" in a tag's popover. It's
 * in the same shape as a Stash saved filter. Only the temporary channel has one, as it isn't saved anywhere else.
 */
export type TemporaryFilterSource = {
  type: "temporary-filter"
  filter: TemporaryFilter
}

export type TemporaryFilter = Pick<GQL.SavedFilter, "mode" | "name" | "find_filter" | "object_filter"> & {
  /** Only these scenes, for what a Stash filter can't express (e.g. a queue of hand-picked scenes) */
  scene_ids?: string[]
}

export type ChannelSource = StashSavedFilterSource | AllMediaSource | TemporaryFilterSource

export type ChannelConfig = {
  /** Stable generated id. Not derived from a source since the same filter can be in more than one channel. */
  id: string
  /** For now a channel has exactly one source. It's an array so channels can combine sources later. */
  sources: ChannelSource[]
}

export type StartupChannel = "last-viewed" | "first"

/** The id of the temporary channel. There's only ever one, so its id never needs to tell it apart from another. */
export const TEMPORARY_CHANNEL_ID = "temporary"

/**
 * Whether the channel is the temporary one: there's at most one, it's always last, and it's never persisted (see
 * `normalizeChannels` and `persistedChannels`). It shows a temporary filter, or a filter that isn't a channel yet.
 */
export function isTemporaryChannel(channel: ChannelConfig) {
  return channel.id === TEMPORARY_CHANNEL_ID
}

/**
 * Whether the channel is a temporary one that goes once another channel is shown: one showing a filter that isn't a
 * channel yet (chosen from the channel settings' "Add channel" dialog), as it can be chosen from there again. A temporary
 * filter (e.g. from a search) is kept, as nothing else would bring it back.
 */
export function isDroppedWhenLeft(channel: ChannelConfig) {
  return isTemporaryChannel(channel) && channel.sources.every(source => source.type !== "temporary-filter")
}

/** The channels that are persisted: all but the temporary one */
export function persistedChannels(channels: ChannelConfig[]) {
  return channels.filter(channel => !isTemporaryChannel(channel))
}

/**
 * The channels with the temporary one (if any) last, and only one of them: the last in the list, as the newest one is
 * added at the end.
 */
export function normalizeChannels(channels: ChannelConfig[]) {
  const temporaryChannel = channels.findLast(isTemporaryChannel)
  const persisted = persistedChannels(channels)
  return temporaryChannel ? [...persisted, temporaryChannel] : persisted
}

/** The channels with the temporary channel showing what's given, replacing any temporary channel there was */
export function withTemporaryChannel(channels: ChannelConfig[], target: ChannelSourceTarget): ChannelConfig[] {
  return [...persistedChannels(channels), { id: TEMPORARY_CHANNEL_ID, sources: [target] }]
}

/** The temporary channel's filter, if there's a temporary channel */
export function getTemporaryFilter(channels: ChannelConfig[]): TemporaryFilter | undefined {
  for (const channel of channels) {
    for (const source of channel.sources) {
      if (source.type === "temporary-filter") return source.filter
    }
  }
  return undefined
}

const sourceSchema = yup.object({
  type: yup.string().oneOf(["stash-saved-filter", "all"]).required(),
  savedFilterId: yup.string().when("type", {
    is: "stash-saved-filter",
    then: schema => schema.required("Choose a filter"),
    otherwise: schema => schema.strip(),
  }),
  entityType: yup.string().when("type", {
    is: "all",
    then: schema => schema.oneOf(["scene", "marker"]).required(),
    otherwise: schema => schema.strip(),
  }),
  filterOverride: yup.mixed<FilterOverride>().when("type", {
    is: "all",
    then: schema => schema.optional(),
    otherwise: schema => schema.strip(),
  }),
})

export const channelConfigSchema = yup.object({
  id: yup.string().required(),
  sources: yup.array().of(sourceSchema).min(1, "Choose a filter").max(1).required(),
})

export function entityTypeToFilterMode(entityType: ChannelSourceEntityType) {
  return entityType === "scene" ? GQL.FilterMode.Scenes : GQL.FilterMode.SceneMarkers
}

export function filterModeToEntityType(mode: GQL.FilterMode): ChannelSourceEntityType | undefined {
  if (mode === GQL.FilterMode.Scenes) return "scene"
  if (mode === GQL.FilterMode.SceneMarkers) return "marker"
  return undefined
}

/** Whether a filter's sort is random: Stash's "random", saved with its seed (`random_1234`) */
export function isRandomSort(sort: string | null | undefined) {
  return !!sort && /^random(_\d*)?$/.test(sort)
}

/** How an "all" source is sorted unless its override says otherwise: shuffled (the feed gives it a seed) */
export const ALL_MEDIA_DEFAULT_SORT = "random"

/**
 * The filter an "all" source loads: everything of its type, in random order, with its override (its sort, say) merged
 * over it, each part of the override replacing the same part of the blank filter
 */
export function makeAllMediaFilter(source: AllMediaSource): GQL.SavedFilter {
  const filter = makeEmptySavedFilter(entityTypeToFilterMode(source.entityType))
  const { find_filter, object_filter } = source.filterOverride ?? {}
  return {
    ...filter,
    find_filter: { sort: ALL_MEDIA_DEFAULT_SORT, ...filter.find_filter, ...find_filter },
    ...(object_filter && { object_filter: { ...filter.object_filter, ...object_filter } }),
  }
}

/**
 * A saved filter that matches everything of the given mode. The `filter` prop is deprecated in favour of find_filter
 * and object_filter so an empty string is safe.
 */
export function makeEmptySavedFilter(mode: GQL.FilterMode): GQL.SavedFilter {
  return {
    id: "",
    mode,
    name: "",
    filter: "",
  }
}

export function getAllMediaSourceName(entityType: ChannelSourceEntityType) {
  return entityType === "scene" ? "All scenes" : "All markers"
}

/** What a source points at (sources have no settings of their own, so it's the source) */
export type ChannelSourceTarget = ChannelSource

/** A key that changes when a source would load different media (or the same in another order) */
export function getSourceTargetKey(source: ChannelSourceTarget | undefined) {
  if (!source) return "none"
  if (source.type === "stash-saved-filter") return `stash-saved-filter:${source.savedFilterId}`
  if (source.type === "all") {
    return source.filterOverride ? `all:${source.entityType}:${JSON.stringify(source.filterOverride)}` : `all:${source.entityType}`
  }
  if (source.type === "temporary-filter") {
    // Not its name, which changes nothing it loads: renaming a filter being edited would reload the feed every key
    const { name: _name, ...filter } = source.filter
    return `temporary-filter:${JSON.stringify(filter)}`
  }
  source satisfies never
  return "unknown"
}

type AvailableSavedFilter = Pick<GQL.SavedFilterDataFragment, "id" | "name" | "find_filter"> & {
  entityType: ChannelSourceEntityType
}

/**
 * How to show a source. Saved filters are looked up live from Stash rather than stored so renames are reflected
 * immediately.
 */
export function getChannelSourceInfo(
  source: ChannelSourceTarget,
  availableSavedFilters: AvailableSavedFilter[],
  availableSavedFiltersLoading: boolean,
): { name: string, entityType?: ChannelSourceEntityType, missing: boolean, sortedRandomly: boolean } {
  if (source.type === "all") {
    return {
      name: getAllMediaSourceName(source.entityType),
      entityType: source.entityType,
      missing: false,
      sortedRandomly: isRandomSort(makeAllMediaFilter(source).find_filter?.sort),
    }
  }
  if (source.type === "stash-saved-filter") {
    const savedFilter = availableSavedFilters.find(filter => filter.id === source.savedFilterId)
    if (!savedFilter) {
      return availableSavedFiltersLoading
        ? { name: "Loading…", missing: false, sortedRandomly: false }
        : { name: "Missing filter", missing: true, sortedRandomly: false }
    }
    return {
      name: savedFilter.name,
      entityType: savedFilter.entityType,
      missing: false,
      sortedRandomly: isRandomSort(savedFilter.find_filter?.sort),
    }
  }
  if (source.type === "temporary-filter") {
    return {
      name: source.filter.name,
      entityType: filterModeToEntityType(source.filter.mode),
      missing: false,
      sortedRandomly: isRandomSort(source.filter.find_filter?.sort),
    }
  }
  source satisfies never
  return { name: "Unknown source", missing: true, sortedRandomly: false }
}

/**
 * What a source of the given type can point at: everything of that type, then that type's filters saved in Stash, by
 * name. Many users have a filter in Stash with the same name as our "All scenes" / "All markers" (e.g. "All Scenes"),
 * so ours is left out if they do.
 */
export function getSourceTargetOptions(
  entityType: ChannelSourceEntityType,
  availableSavedFilters: AvailableSavedFilter[],
): { target: ChannelSourceTarget, name: string }[] {
  const filtersOfType = availableSavedFilters.filter(filter => filter.entityType === entityType)
  const allMediaName = getAllMediaSourceName(entityType)
  const showAllMedia = !filtersOfType.some(filter => filter.name.trim().toLowerCase() === allMediaName.toLowerCase())
  const savedFilters = filtersOfType
    .map(filter => ({
      target: { type: "stash-saved-filter", savedFilterId: filter.id } as const,
      name: filter.name,
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
  return showAllMedia
    ? [{ target: { type: "all", entityType }, name: allMediaName }, ...savedFilters]
    : savedFilters
}

/**
 * Everything a channel of the type could show (see `getSourceTargetOptions`), each with the saved channels already
 * showing it, as the channel settings' "Add channel" dialog lists them. The temporary channel doesn't count: it's gone
 * next time.
 */
export function getChannelTargetOptions(
  entityType: ChannelSourceEntityType,
  channels: ChannelConfig[],
  availableSavedFilters: AvailableSavedFilter[],
) {
  // What they point at, whatever their order: all scenes sorted their own way are still all scenes
  const keyOf = (source: ChannelSourceTarget | undefined) =>
    getSourceTargetKey(source?.type === "all" ? { type: "all", entityType: source.entityType } : source)
  const saved = persistedChannels(channels)
  return getSourceTargetOptions(entityType, availableSavedFilters).map(option => ({
    ...option,
    entityType,
    channels: saved.filter(channel => keyOf(channel.sources[0]) === keyOf(option.target)),
  }))
}

/**
 * Everything a channel could show that no saved channel does yet (all scenes, all markers, and Stash's filters), scenes
 * then markers. The temporary channel doesn't count: it's gone next time.
 */
export function getFiltersNotChannels(channels: ChannelConfig[], availableSavedFilters: AvailableSavedFilter[]) {
  return (["scene", "marker"] as const)
    .flatMap(entityType => getChannelTargetOptions(entityType, channels, availableSavedFilters))
    .filter(option => option.channels.length === 0)
    .map(({ channels: _channels, ...option }) => option)
}

/** A channel that would show what the source points at, for naming it as one (see `getChannelName`) before it is one */
export function channelForTarget(target: ChannelSourceTarget): ChannelConfig {
  return { id: getSourceTargetKey(target), sources: [target] }
}

/** A new channel showing what the source points at */
export function createChannelFromTarget(target: ChannelSourceTarget): ChannelConfig {
  return {
    id: generateConfigId(),
    sources: [target],
  }
}

// Shown before the names of filters to tell scene and marker filters apart
const savedFilterNamePrefixes: Record<ChannelSourceEntityType, string> = {
  scene: "Scenes: ",
  marker: "Markers: ",
}

/**
 * How to label a channel: its source's name, with a prefix saying the type of a saved or temporary filter (an "All …"
 * source's name already says it).
 */
export function getChannelName(
  channel: ChannelConfig,
  availableSavedFilters: AvailableSavedFilter[],
  availableSavedFiltersLoading: boolean,
) {
  // Channels have a single source for now
  const source = channel.sources[0]
  if (!source) return { prefix: "", name: "Empty channel", sourceInfo: undefined }
  const sourceInfo = getChannelSourceInfo(source, availableSavedFilters, availableSavedFiltersLoading)
  const prefix = source.type !== "all" && sourceInfo.entityType
    ? savedFilterNamePrefixes[sourceInfo.entityType]
    : ""
  return { prefix, name: sourceInfo.name, sourceInfo }
}
