import { useState } from "react";
import type * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { setPlayedClip } from "./ScenePlayer/video.js/played-clip";
import { useTvConfig } from "../../config/tvConfig";
import { markerEndTime, type MediaItem } from "../../shared/helpers/mediaItem";
import { useDefaultMarkerLength } from "../../shared/hooks/useDefaultMarkerLength";
import { useGetPlayer } from "../../shared/hooks/usePlayer";

/**
 * The stretch of the scene a marker's slide plays, and playing on into the whole scene instead.
 *
 * @see docs/video-player.md § "Playing on into the whole scene"
 */
export function useMarkerClip(mediaItem: MediaItem, scene: GQL.SceneDataFragment) {
  const markerPreviewOnly = useTvConfig((state) => state.markerPreviewOnly);
  const defaultMarkerLength = useDefaultMarkerLength();
  const getPlayer = useGetPlayer();
  const [playingScene, setPlayingScene] = useState(false);

  // In preview-only mode it's the marker's preview that's played, which is all marker
  const clip =
    mediaItem.entityType === "marker" && !markerPreviewOnly
      ? {
          start: mediaItem.entity.seconds,
          end: markerEndTime(mediaItem.entity, scene.files[0].duration, defaultMarkerLength),
        }
      : undefined;

  return {
    /** The marker's stretch of the scene, or undefined if the slide isn't playing part of a scene */
    clip,
    /** What's played now: `clip`, or undefined for all of the video */
    playedClip: playingScene ? undefined : clip,
    playingScene,
    /** Play the whole scene from where the video is, or just the marker again */
    playScene(playing: boolean) {
      const player = getPlayer();
      if (!player || !clip) return;
      setPlayingScene(playing);
      setPlayedClip(player, playing ? null : clip);
      player.play();
    },
  };
}
