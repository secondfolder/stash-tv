import { useEffect, useRef } from "react";
import type { VideoJsPlayer } from "video.js";
import {
  canMoveToChromecast,
  releaseChromecast,
  takeChromecast,
  trackChromecastConnection,
} from "../helpers/chromecast";
import { useCastDevices } from "./useCastMethods";

/**
 * Keeps a connected Chromecast on the current slide's video.
 *
 * ⚠️ Call it before anything that pauses the player when its slide stops being current: until it's let go of the
 * Chromecast, that would pause the next slide's video.
 *
 * @see docs/video-player.md § "Chromecast following the feed"
 */
export function useFollowChromecast({
  playerRef,
  isCurrentVideo,
  playerReady,
  autoplay,
  defaultStart,
}: {
  playerRef: React.RefObject<VideoJsPlayer | null>;
  isCurrentVideo: boolean;
  playerReady: boolean;
  autoplay: boolean;
  /** Where the video starts, in seconds into the scene */
  defaultStart: number;
}) {
  const player = playerRef.current;
  const latest = useRef({ autoplay, defaultStart });
  latest.current = { autoplay, defaultStart };

  useEffect(() => {
    if (!player) return;
    return trackChromecastConnection(player, (chromecastConnected) => useCastDevices.setState({ chromecastConnected }));
  }, [player, playerReady]);

  useEffect(() => {
    if (!player) return;
    if (!isCurrentVideo) {
      releaseChromecast(player);
      return;
    }
    // (Connecting while it's current moves this video to the Chromecast by itself)
    if (!useCastDevices.getState().chromecastConnected) return;
    let waiting = true;
    const takeOnceLoaded = () => {
      if (!waiting || player.isDisposed() || !canMoveToChromecast(player)) return;
      waiting = false;
      if (!useCastDevices.getState().chromecastConnected) return;
      const { autoplay, defaultStart } = latest.current;
      takeChromecast(player, { play: autoplay, defaultStart });
    };
    takeOnceLoaded();
    if (!waiting) return;
    // A slide that's only just mounted: its player isn't ready, or has no source yet
    const onLoadStart = () => {
      setTimeout(takeOnceLoaded);
    };
    player.ready(takeOnceLoaded);
    player.on("loadstart", onLoadStart);
    return () => {
      waiting = false;
      if (!player.isDisposed()) player.off("loadstart", onLoadStart);
    };
  }, [player, playerReady, isCurrentVideo]);
}
