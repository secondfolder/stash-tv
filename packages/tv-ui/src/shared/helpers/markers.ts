import type * as GQL from "stash-ui/dist/src/core/generated-graphql";
import TextUtils from "stash-ui/dist/src/utils/text";
import { markerEndTime } from "./mediaItem";

type SceneMarker = GQL.SceneDataFragment["scene_markers"][number];

export function sortMarkersByStartTime<Marker extends Pick<SceneMarker, "seconds">>(markers: readonly Marker[]) {
  return markers.slice().sort((a, b) => a.seconds - b.seconds);
}

/** A short description of a marker that tells it apart from the scene's others, e.g. "1:05 Intro". */
export function markerLabel(marker: Pick<SceneMarker, "seconds" | "title" | "primary_tag">) {
  return `${TextUtils.secondsToTimestamp(marker.seconds)} ${marker.title || marker.primary_tag.name}`;
}

/** The scene's markers covering `time`, each lasting until its end or, without one, for `defaultMarkerLength`. */
export function markersPlayingAt(
  scene: Pick<GQL.SceneDataFragment, "scene_markers" | "files">,
  time: number,
  defaultMarkerLength: number,
) {
  return scene.scene_markers.filter(
    (marker) => marker.seconds <= time && markerEndTime(marker, scene.files[0].duration, defaultMarkerLength) > time,
  );
}
