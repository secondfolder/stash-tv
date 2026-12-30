import type { ApolloClient } from "@apollo/client";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { type ChannelSource, entityTypeToFilterMode, makeAllMediaFilter, makeEmptySavedFilter } from "./channel-config";
import type { LoadedFilter } from "./media-filter-from-saved";

/** Stash has deprecated the `filter` prop for `find_filter` and `object_filter`, so it can be left empty */
const deprecatedFilter = { filter: "" };

/** Load the filter a channel's source points at */
export async function loadSource(client: ApolloClient<object>, source: ChannelSource): Promise<LoadedFilter> {
  if (source.type === "all") return makeAllMediaFilter(source);
  if (source.type === "stash-saved-filter") {
    const { data } = await client.query<GQL.FindSavedFilterQuery, GQL.FindSavedFilterQueryVariables>({
      query: GQL.FindSavedFilterDocument,
      variables: { id: source.savedFilterId },
    });
    if (!data?.findSavedFilter) {
      throw new Error(
        "The filter used by this channel no longer exists in Stash. Edit or delete the channel in settings.",
      );
    }
    return { ...data.findSavedFilter, ...deprecatedFilter };
  }
  if (source.type === "temporary-filter") return { ...source.filter, id: "", ...deprecatedFilter };
  if (source.type === "item-list") {
    return { ...makeEmptySavedFilter(entityTypeToFilterMode(source.entityType)), name: source.name, ids: source.ids };
  }
  if (source.type === "scene-markers") {
    const [markerFilter, sceneFilter] = await Promise.all([
      loadSource(client, source.markers),
      loadSource(client, source.scenes).catch((error: unknown) => {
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

/** What's shown with no channels set up: Stash's default filter for scenes, or every scene if it has none */
export function getFilterForNoChannels(stashDefaultFilter: Omit<GQL.SavedFilter, "filter"> | undefined): LoadedFilter {
  return stashDefaultFilter
    ? { ...stashDefaultFilter, ...deprecatedFilter }
    : makeEmptySavedFilter(GQL.FilterMode.Scenes);
}
