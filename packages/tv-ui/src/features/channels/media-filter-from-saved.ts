import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { ListFilterModel } from "stash-ui/dist/src/models/list-filter/filter";
import type { MediaFilter } from "../feed/media-filter";
import { isRandomSort } from "./channel-config";

/**
 * Stash has two formats for a filter, one it's saved in and one it's searched with, and its code doesn't name them
 * apart. Here a "saved filter" is in the format Stash saves (which is what channels keep, whether or not it's saved in
 * Stash), and a "media filter" in the one it's searched with, which only the feed uses.
 */

/**
 * A filter in Stash's saved format, with what that format can't say: a list of scenes or markers is a blank filter with
 * their ids (see `ItemListSource`), and the markers in a scene filter's scenes a marker filter with that scene filter
 * (see `SceneMarkersSource`)
 */
export type LoadedFilter = GQL.SavedFilter & { ids?: string[]; sceneFilter?: GQL.SavedFilter };

export type Orientation = "landscape" | "portrait";

type SceneFilter = GQL.FindFullScenesForTvQueryVariables["scene_filter"];

function filterModel(savedFilter: GQL.SavedFilter) {
  const filter = new ListFilterModel(savedFilter.mode);
  filter.configureFromSavedFilter(savedFilter);
  return filter;
}

function limitToOrientation(sceneFilter: SceneFilter, orientation: Orientation | undefined): SceneFilter {
  if (!orientation) return sceneFilter;
  return {
    ...sceneFilter,
    orientation: { value: [orientation.toUpperCase() as GQL.OrientationEnum, "SQUARE" as GQL.OrientationEnum] },
  };
}

/**
 * The markers' scenes: those the scene filter finds that have markers (its own "Has markers" replaced, whatever it
 * was), so whatever counts or lists the scenes only counts those with markers to show. The scene filter's search
 * term and order are left out: a scene filter within a marker filter has neither.
 */
function getSceneMarkersSceneFilter(sceneFilter: GQL.SavedFilter): GQL.SceneFilterType {
  return { ...filterModel(sceneFilter).makeFilter(), has_markers: "true" };
}

/** What the feed shows for a filter: shuffled with the seed if it's in random order, its scenes limited to the orientation */
export function toMediaFilter(
  savedFilter: LoadedFilter,
  { randomSeed, limitOrientation }: { randomSeed: number; limitOrientation: Orientation | undefined },
): MediaFilter {
  const model = filterModel(savedFilter);
  const generalFilter = { ...model.makeFindFilter() };
  // Shuffled with the feed's own seed, new for each channel loaded, rather than the one it was saved with
  if (isRandomSort(generalFilter.sort)) generalFilter.sort = `random_${randomSeed}`;
  const shared = { name: savedFilter.name, generalFilter, ids: savedFilter.ids };

  if (savedFilter.mode === GQL.FilterMode.Scenes) {
    return {
      ...shared,
      entityType: "scene",
      entityFilter: limitToOrientation(model.makeFilter(), limitOrientation),
    };
  }
  if (savedFilter.mode === GQL.FilterMode.SceneMarkers) {
    const markerFilter: GQL.SceneMarkerFilterType = model.makeFilter();
    return {
      ...shared,
      entityType: "marker",
      entityFilter: {
        ...markerFilter,
        scene_filter: limitToOrientation(
          savedFilter.sceneFilter ? getSceneMarkersSceneFilter(savedFilter.sceneFilter) : markerFilter.scene_filter,
          limitOrientation,
        ),
      },
    };
  }
  throw new Error(`Unsupported saved filter mode: ${savedFilter.mode}`);
}
