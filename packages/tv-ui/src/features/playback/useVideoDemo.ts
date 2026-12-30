import { useMemo } from "react";
import type { VideoJsPlayer } from "video.js";
import { useLatest } from "react-use";
import { useConfigurationContext } from "stash-ui/dist/src/hooks/Config";
import { clamp } from "../../shared/helpers";
import type { VideoDemo } from "../../base/gestureDemos";
import { useGetPlayer } from "../../shared/hooks/usePlayer";

/**
 * Lets the guide's demonstrations play and move a slide's video, and then have it back as it was. While one is, the
 * video doesn't count as watched, and stays at its end rather than moving the feed on.
 *
 * @see docs/guide.md § "Demonstrations"
 */
export function useVideoDemo(options: {
  /** The part of the video that's played, if not all of it */
  start: number | undefined;
  end: number | undefined;
}): VideoDemo & { isRunning: () => boolean; stayWithin: (edge: "start" | "end") => void } {
  const getCurrentPlayer = useGetPlayer();
  const { configuration } = useConfigurationContext();
  const latest = useLatest({ ...options, tracksActivity: configuration?.ui.trackActivity ?? true });

  return useMemo(() => {
    let before: { time: number; playing: boolean } | null = null;

    const getPlayer = () => {
      const player = getCurrentPlayer();
      return player && player.duration() > 0 ? player : null;
    };
    const startOf = () => latest.current.start ?? 0;
    const endOf = (player: VideoJsPlayer) => Math.min(latest.current.end ?? Infinity, player.duration());

    return {
      begin() {
        const player = getPlayer();
        if (!player) return false;
        before = { time: player.currentTime(), playing: !player.paused() };
        player.trackActivity().setEnabled(false);
        return true;
      },
      position() {
        const player = getPlayer();
        if (!player) return 0;
        return clamp(0, (player.currentTime() - startOf()) / (endOf(player) - startOf()), 1);
      },
      end() {
        const player = getPlayer();
        if (before && player) {
          if (before.playing) void player.play();
          else player.pause();
          if (Math.abs(player.currentTime() - before.time) > 0.01) player.currentTime(before.time);
          player.trackActivity().setEnabled(latest.current.tracksActivity);
        }
        before = null;
      },
      isRunning: () => before !== null,
      /** Stops at the start or end of what's played, where the feed would otherwise have moved to another slide */
      stayWithin(edge) {
        const player = getPlayer();
        if (!player) return;
        player.pause();
        // Just short of the end, as going to it would end it again
        player.currentTime(edge === "start" ? startOf() : endOf(player) - 0.1);
      },
    };
  }, []);
}
