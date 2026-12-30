import type { Logger } from "@logtape/logtape";
import { useCallback, useEffect } from "react";
import { useLatest } from "react-use";
import type { Options as AbLoopPluginOptions } from "videojs-abloop";
import type { LoopRange } from "../../shared/state/mediaItemState";
import { useGetPlayer, usePlayer } from "../../shared/hooks/usePlayer";
import type { Seeking } from "./useSeeking";
import type { useVideoDemo } from "./useVideoDemo";

/**
 * What a slide does when its video gets to the end of what it plays: goes back to the start if it's looping, or on to
 * the next slide if not. Returns the listeners for `ScenePlayer` that do it.
 *
 * @see docs/video-player.md § "Looping"
 */
export function usePlaybackEnd(options: {
  isCurrentVideo: boolean;
  /** Whether all or part of what it plays loops */
  looping: boolean;
  /** The part of it that loops, if not all of it */
  loopedPart: LoopRange | null;
  /** The part of the video it plays (see `usePlaybackRange()`) */
  range: { start: number | undefined; end: number | undefined };
  /** Whether it's playing only a marker's clip of its video */
  playingClip: boolean;
  /** Whether it waits wherever it is, as while its timeline frames are open, rather than ending past the end of `range` */
  isHeld: () => boolean;
  seeking: Seeking;
  /** While the guide's showing a gesture on it, it stays at its end */
  videoDemo: Pick<ReturnType<typeof useVideoDemo>, "isRunning" | "stayWithin">;
  goToNext: () => void;
  logger: Logger;
}) {
  const { looping, loopedPart, range, playingClip, videoDemo } = options;
  const player = usePlayer();
  const getPlayer = useGetPlayer();
  const latest = useLatest(options);

  const loopStart = loopedPart ? loopedPart.start : range.start;
  const loopEnd = loopedPart ? loopedPart.end : range.end;
  useEffect(() => {
    if (!player) return;
    const pluginOptions: AbLoopPluginOptions = {
      ...(player.abLoopPlugin?.getOptions() ?? {}),
      // Only playing on to the end of the loop goes back to its start. A video scrubbed outside the loop plays on from
      // there (see docs/video-player.md § "Looping")
      loopIfBeforeStart: false,
      loopIfAfterEnd: false,
      pauseAfterLooping: false,
      pauseBeforeLooping: false,
      enabled: looping,
      start: loopStart ?? false,
      end: loopEnd ?? false,
    };
    latest.current.logger.debug(`Setting AB loop plugin options{*}`, { options: pluginOptions });
    player.abLoopPlugin.setOptions(pluginOptions);
  }, [player, looping, loopStart, loopEnd]);

  // videojs-offset doesn't seem to respect loop, so a marker's clip has to be played again by us once it's ended
  useEffect(() => {
    if (!player || !looping || !playingClip) return;
    const playAgain = () => {
      player.one("loadstart", () => getPlayer()?.play());
      latest.current.seeking.seek(null);
    };
    player.on("ended", playAgain);
    return () => {
      if (!player.isDisposed()) player.off("ended", playAgain);
    };
  }, [player, looping, playingClip]);

  const onEnded = () => {
    if (videoDemo.isRunning()) {
      options.seeking.end();
      videoDemo.stayWithin("end");
      return;
    }
    if (loopedPart) {
      // The end of the video (or a marker's clip) got to before the AB loop plugin looped, or played on to from past the
      // loop. Once this event's been handled, as the offset plugin goes to the clip's start after sending it.
      queueMicrotask(() => {
        const { loopedPart } = latest.current;
        if (!loopedPart) return;
        getPlayer()?.currentTime(loopedPart.start);
        getPlayer()?.play();
      });
      return;
    }
    if (looping) return;
    getPlayer()?.pause();
    if (options.isCurrentVideo) {
      getPlayer()?.currentTime(range.start || 0);
      options.goToNext();
    }
  };

  const onTimeUpdate = useCallback(() => {
    const player = getPlayer();
    const { range, loopedPart, isHeld, logger } = latest.current;
    // A loop of part of the video takes the place of where it would end
    if (!player || loopedPart || range.end === undefined) return;
    const time = player.currentTime();
    if (time < range.end || time > range.end + 3 || player.scrubbing() || isHeld()) return;
    logger.debug(`End timestamp reached at ${time}s (end: ${range.end}s)`);
    player.trigger("ended");
  }, []);

  return { onEnded, onTimeUpdate, loopStart, loopEnd };
}
