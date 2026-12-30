import { useCallback, useMemo } from "react";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { useFindSavedFilters } from "stash-ui/dist/src/core/StashService";
import { type ChannelConfig, getChannelName } from "./channel-config";

/** The filters saved in Stash that a channel can show, for scenes then markers, and whether they're still loading */
export function useSavedFilters() {
  const scenes = useFindSavedFilters(GQL.FilterMode.Scenes);
  const markers = useFindSavedFilters(GQL.FilterMode.SceneMarkers);
  const sceneFilters = scenes.data?.findSavedFilters;
  const markerFilters = markers.data?.findSavedFilters;
  const availableSavedFilters = useMemo(
    () => [
      ...(sceneFilters ?? []).map((filter) => ({ ...filter, entityType: "scene" as const })),
      ...(markerFilters ?? []).map((filter) => ({ ...filter, entityType: "marker" as const })),
    ],
    [sceneFilters, markerFilters],
  );
  return { availableSavedFilters, availableSavedFiltersLoading: scenes.loading || markers.loading };
}

/** How channels are labelled, as they're listed everywhere: their names, prefixed by what they show if it isn't clear */
export function useChannelLabel() {
  const { availableSavedFilters, availableSavedFiltersLoading } = useSavedFilters();
  return useCallback(
    (channel: ChannelConfig) => {
      const { prefix, name } = getChannelName(channel, availableSavedFilters, availableSavedFiltersLoading);
      return prefix + name;
    },
    [availableSavedFilters, availableSavedFiltersLoading],
  );
}
