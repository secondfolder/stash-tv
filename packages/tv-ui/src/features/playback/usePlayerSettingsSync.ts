import type { Logger } from "@logtape/logtape";
import { useEffect } from "react";
import { useLatest } from "react-use";
import { useTvConfig } from "../../config/tvConfig";
import { useGetVideoElement, usePlayer } from "../../shared/hooks/usePlayer";
import type { Seeking } from "./useSeeking";

/**
 * Keeps the volume and playback rate settings to what the slide's player is changed to, and its subtitles to their
 * setting. (`ScenePlayer` sets the player's volume and rate from the settings.)
 */
export function usePlayerSettingsSync({ seeking, logger }: { seeking: Seeking; logger: Logger }) {
  const player = usePlayer();
  const latest = useLatest({ seeking, logger });

  useEffect(() => {
    if (!player) return;
    const { set, get } = useTvConfig.getState();
    const getVolume = () => (player.muted() ? 0 : player.volume() || 0);
    const onVolumeChange = () => {
      latest.current.logger.info(`Video.js player volumechange event - player volume is ${getVolume() * 100}%`);
      set("volume", getVolume());
    };
    const onRateChange = () => {
      // The speed of a gesture's or arrow key's seek is only temporary, not the user's chosen playback rate
      if (latest.current.seeking.isSeeking()) return;
      latest.current.logger.info(`Video.js player ratechange event - player playback rate is ${player.playbackRate()}`);
      set("playbackRate", player.playbackRate());
    };
    player.on("volumechange", onVolumeChange);
    player.on("ratechange", onRateChange);
    // Shouldn't be needed, as the player's made with the setting's volume, but if it didn't take, better that the UI
    // shows the volume it's really at than the one it should be
    if (get("volume") !== getVolume()) onVolumeChange();
    return () => {
      if (player.isDisposed()) return;
      player.off("volumechange", onVolumeChange);
      player.off("ratechange", onRateChange);
    };
  }, [player]);

  const showSubtitles = useTvConfig((state) => state.showSubtitles);
  const getVideoElement = useGetVideoElement();
  useEffect(() => {
    const video = getVideoElement();
    if (video instanceof HTMLVideoElement && video.textTracks.length)
      video.textTracks[0].mode = showSubtitles ? "showing" : "disabled";
  }, [showSubtitles]);
}
