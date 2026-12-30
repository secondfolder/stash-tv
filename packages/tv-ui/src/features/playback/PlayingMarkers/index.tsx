import React, { useEffect, useState } from "react";
import { useDefaultMarkerLength } from "../../../shared/hooks/useDefaultMarkerLength";
import { usePlayer } from "../../../shared/hooks/usePlayer";
import { markersPlayingAt } from "../../../shared/helpers/markers";
import type { MediaItem } from "../../../shared/helpers/mediaItem";

/** The names of the markers the video's in at the moment, or on a marker's slide, that marker's */
export function PlayingMarkers({ mediaItem }: { mediaItem: MediaItem }) {
  const markers = usePlayingMarkers(mediaItem);
  if (!markers.length) return null;

  // A marker without a title goes by its tags
  const names = markers.flatMap((marker): { name: string; type: "tag" | "title" }[] =>
    marker.title
      ? [{ name: marker.title, type: "title" }]
      : [marker.primary_tag, ...marker.tags].map(({ name }) => ({ name, type: "tag" })),
  );
  return (
    <div className="vjs-control currently-playing-marker">
      {names.map(({ name, type }, index) => {
        const joiner = index === names.length - 2 ? " & " : index < names.length - 2 ? ", " : undefined;
        return (
          <React.Fragment key={name + index}>
            <span className={type}>{name}</span>
            {joiner && <span className="joiner">{joiner}</span>}
          </React.Fragment>
        );
      })}
    </div>
  );
}

function usePlayingMarkers(mediaItem: MediaItem) {
  const player = usePlayer();
  const defaultMarkerLength = useDefaultMarkerLength();
  const [markers, setMarkers] = useState(() => findMarkersAt(mediaItem, 0, defaultMarkerLength));
  useEffect(() => {
    if (!player) return;
    // Also run when the scene's markers change (e.g. one was just added), so it's right while paused too
    const update = () => {
      const playing = findMarkersAt(mediaItem, player.currentTime(), defaultMarkerLength);
      setMarkers((previous) =>
        previous.length === playing.length && previous.every((marker, index) => marker === playing[index])
          ? previous
          : playing,
      );
    };
    update();
    player.on(["timeupdate", "seeking"], update);
    return () => {
      if (!player.isDisposed()) player.off(["timeupdate", "seeking"], update);
    };
  }, [player, mediaItem, defaultMarkerLength]);
  return markers;
}

function findMarkersAt(mediaItem: MediaItem, time: number, defaultMarkerLength: number) {
  return mediaItem.entityType === "marker"
    ? [mediaItem.entity]
    : markersPlayingAt(mediaItem.entity, time, defaultMarkerLength);
}
