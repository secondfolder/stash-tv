import { useMemo } from "react";
import { useLatest } from "react-use";
import { useShallow } from "zustand/react/shallow";
import { useTvConfig } from "../../config/tvConfig";
import type { MediaItem } from "../../shared/helpers/mediaItem";
import { choosePlaybackEnd, choosePlaybackStart } from "./playback-range";

/**
 * Which part of its video a slide plays, from the settings for where to start and end. Chosen once, so a random start or
 * length stays put, and again only when a setting or the video's length changes: not when the scene does, as its saved
 * position follows what's playing.
 */
export function usePlaybackRange({
  mediaItem,
  duration,
  looping,
}: {
  mediaItem: MediaItem;
  /** The length of what the slide plays, in seconds */
  duration: number | undefined;
  /** Whether all of it loops */
  looping: boolean;
}) {
  const { startPosition, endPosition, playLength, minPlayLength, maxPlayLength, scenePreviewOnly } = useTvConfig(
    useShallow((state) => ({
      startPosition: state.startPosition,
      endPosition: state.endPosition,
      playLength: state.playLength,
      minPlayLength: state.minPlayLength,
      maxPlayLength: state.maxPlayLength,
      scenePreviewOnly: state.scenePreviewOnly,
    })),
  );
  const latestMediaItem = useLatest(mediaItem);
  const start = useMemo(
    () => choosePlaybackStart(latestMediaItem.current, { startPosition, duration }),
    [startPosition, duration],
  );
  const end = useMemo(
    () =>
      choosePlaybackEnd(latestMediaItem.current, {
        start,
        duration,
        looping,
        endPosition,
        playLength,
        minPlayLength,
        maxPlayLength,
        scenePreviewOnly,
      }),
    [start, duration, looping, endPosition, playLength, minPlayLength, maxPlayLength, scenePreviewOnly],
  );
  /** Whether it stops before the end of the video */
  const isPart = end !== undefined && endPosition !== "video-end";
  return useMemo(() => ({ start, end, isPart }), [start, end, isPart]);
}
