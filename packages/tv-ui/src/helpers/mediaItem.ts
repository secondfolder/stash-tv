import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { type ApolloCache, gql } from "@apollo/client";

export type MarkerForTv = GQL.FindSceneMarkersForTvQuery["findSceneMarkers"]["scene_markers"][number];

export type MediaItem = {
  id: string;
} & (
  | {
      entityType: "scene";
      entity: GQL.SceneDataFragment;
    }
  | {
      entityType: "marker";
      entity: MarkerForTv;
    }
);

/** The scene a media item is, or for a marker, the one it's in */
export function sceneOf(mediaItem: MediaItem): GQL.SceneDataFragment {
  return mediaItem.entityType === "scene" ? mediaItem.entity : mediaItem.entity.scene;
}

/**
 * A feed entry: which entity to show, not its data. The data is read from the Apollo cache where it's needed (see
 * useLiveMediaItem), so there's only ever one copy of it to keep up to date.
 */
export type MediaItemRef = {
  id: string;
  entityType: MediaItem["entityType"];
  /** The entity's normalized Apollo cache ID (e.g. "Scene:12") */
  cacheId: string;
};

/**
 * Stash's own default for its "Default marker preview duration" setting, for Stash releases older than the setting,
 * which don't send it. Use useDefaultMarkerLength() rather than this.
 */
export const stashDefaultMarkerLength = 20;

/**
 * When a marker ends: its end time, or if it has none, `defaultMarkerLength` (see useDefaultMarkerLength) after it
 * starts, but not past the end of its scene.
 *
 * @see docs/media-loading.md § "Marker length"
 */
export function markerEndTime(
  marker: Pick<GQL.SceneMarkerDataFragment, "seconds" | "end_seconds">,
  sceneDuration: number,
  defaultMarkerLength: number,
) {
  return marker.end_seconds ?? Math.min(marker.seconds + defaultMarkerLength, sceneDuration);
}

// Same selection as a marker in FindSceneMarkersForTv, so a marker read back from the cache is a complete MarkerForTv
const MarkerForTvFragmentDoc = gql`
  fragment MarkerForTv on SceneMarker {
    ...SceneMarkerData
    scene {
      ...SceneData
    }
  }
  ${GQL.SceneMarkerDataFragmentDoc}
  ${GQL.SceneDataFragmentDoc}
`;

/** The fragment that reads a whole media item's entity back from the cache. */
export function mediaItemFragment(entityType: MediaItem["entityType"]) {
  return entityType === "scene"
    ? { fragment: GQL.SceneDataFragmentDoc, fragmentName: "SceneData" }
    : { fragment: MarkerForTvFragmentDoc, fragmentName: "MarkerForTv" };
}

export function sceneMediaItem(scene: GQL.SceneDataFragment): MediaItem {
  return { id: `scene:${scene.id}`, entityType: "scene", entity: scene };
}

export function markerMediaItem(marker: MarkerForTv): MediaItem {
  return { id: `marker:${marker.id}`, entityType: "marker", entity: marker };
}

export function mediaItemFromEntity(
  entityType: MediaItem["entityType"],
  entity: GQL.SceneDataFragment | MarkerForTv,
): MediaItem {
  // The fragment read for each entity type (see mediaItemFragment) guarantees the matching shape
  return entityType === "scene"
    ? sceneMediaItem(entity as GQL.SceneDataFragment)
    : markerMediaItem(entity as MarkerForTv);
}

/** Read a feed entry's current data from the cache, or undefined if the entity is no longer (fully) cached. */
export function readMediaItem(cache: ApolloCache<unknown>, ref: MediaItemRef): MediaItem | undefined {
  const entity = cache.readFragment<GQL.SceneDataFragment | MarkerForTv>({
    id: ref.cacheId,
    ...mediaItemFragment(ref.entityType),
  });
  return entity ? mediaItemFromEntity(ref.entityType, entity) : undefined;
}
