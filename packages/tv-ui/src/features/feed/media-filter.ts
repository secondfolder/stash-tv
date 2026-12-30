import type * as GQL from "stash-ui/dist/src/core/generated-graphql";

/**
 * What the feed shows: a filter, as Stash is searched with (channels' filters are kept as Stash saves them, a different
 * format: see `toMediaFilter()` in `features/channels/media-filter-from-saved.ts`)
 */
export type MediaFilter = {
  /** What to call it */
  name: string;
  generalFilter: GQL.FindFullScenesForTvQueryVariables["filter"];
  /**
   * Only these scenes or markers, in this order, for a list of them. The filter's ignored, and the feed pages through
   * the ids itself (see `fetchPage()` in `feed-store.ts`).
   */
  ids?: string[];
} & (
  | {
      entityFilter: GQL.FindFullScenesForTvQueryVariables["scene_filter"];
      entityType: "scene";
    }
  | {
      entityFilter: GQL.FindSceneMarkersForTvQueryVariables["scene_marker_filter"];
      entityType: "marker";
    }
);
