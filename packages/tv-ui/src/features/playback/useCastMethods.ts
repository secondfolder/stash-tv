import { useEffect, useMemo, useState } from "react";
import type { VideoJsPlayer } from "video.js";
import { create } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { usesSafarisPlayer } from "../../shared/helpers/usesSafarisPlayer";
import { getChromecastSessionManager } from "./chromecast";

/** Safari's AirPlay additions to media elements, which TypeScript's DOM types leave out */
type AirPlayVideoElement = HTMLVideoElement & {
  webkitShowPlaybackTargetPicker?: () => void;
  webkitCurrentPlaybackTargetIsWireless?: boolean;
};

type CastMethod = {
  id: "airplay" | "chromecast";
  name: string;
  /** Whether the video is playing on another device this way */
  active: boolean;
  /**
   * Opens the browser's own picker, which both starts and stops casting. Must be called directly from a user gesture
   * handler.
   */
  openPicker: () => void;
};

/**
 * What players have last said about the devices there are to cast to. Shared by every slide, as it's the same for them
 * all, so a new slide's button doesn't have to wait to be told again.
 */
export const useCastDevices = create(() => ({
  // Until Safari says there are none
  airPlayAvailable: true,
  chromecastAvailable: false,
  chromecastConnected: false,
}));

function isAirPlaySupported() {
  return usesSafarisPlayer();
}

function getVideoElement(player: VideoJsPlayer) {
  return player.el()?.querySelector<AirPlayVideoElement>("video") ?? null;
}

/**
 * The ways the player's video can be cast to another device at the moment: none if the browser can't cast, or has said
 * there's nothing to cast to.
 *
 * @see docs/video-player.md § "Casting"
 */
export function useCastMethods(player: VideoJsPlayer | null): CastMethod[] {
  const airPlayActive = useAirPlay(player);
  useChromecast(player);
  const { airPlayAvailable, chromecastAvailable, chromecastConnected } = useCastDevices(useShallow((state) => state));

  return useMemo(() => {
    if (!player) return [];
    const methods: CastMethod[] = [];
    if (isAirPlaySupported() && airPlayAvailable) {
      methods.push({
        id: "airplay",
        name: "AirPlay",
        active: airPlayActive,
        openPicker: () => getVideoElement(player)?.webkitShowPlaybackTargetPicker?.(),
      });
    }
    if (chromecastAvailable) {
      methods.push({
        id: "chromecast",
        name: "Chromecast",
        active: chromecastConnected,
        // Handled by the Chromecast plugin
        openPicker: () => player.trigger("chromecastRequested"),
      });
    }
    return methods;
  }, [player, airPlayActive, airPlayAvailable, chromecastAvailable, chromecastConnected]);
}

/** Follows whether there are AirPlay devices, returning whether the player's video is playing on one */
function useAirPlay(player: VideoJsPlayer | null) {
  const [active, setActive] = useState(false);
  useEffect(() => {
    if (!player || !isAirPlaySupported()) return;
    let video: AirPlayVideoElement | null = null;
    const updateAvailability = (event: Event) => {
      useCastDevices.setState({
        airPlayAvailable: (event as Event & { availability?: string }).availability === "available",
      });
    };
    const updateActive = () => setActive(!!video?.webkitCurrentPlaybackTargetIsWireless);
    const stopListening = () => {
      video?.removeEventListener("webkitplaybacktargetavailabilitychanged", updateAvailability);
      video?.removeEventListener("webkitcurrentplaybacktargetiswirelesschanged", updateActive);
    };
    // Safari only looks for devices for a video with the listener on the video itself, and Video.js replaces the video
    // when it changes how it plays (e.g. coming back from a Chromecast)
    const listenToVideo = () => {
      const currentVideo = getVideoElement(player);
      if (currentVideo === video) return;
      stopListening();
      video = currentVideo;
      video?.addEventListener("webkitplaybacktargetavailabilitychanged", updateAvailability);
      video?.addEventListener("webkitcurrentplaybacktargetiswirelesschanged", updateActive);
      updateActive();
    };
    listenToVideo();
    player.on("loadstart", listenToVideo);
    return () => {
      stopListening();
      if (!player.isDisposed()) player.off("loadstart", listenToVideo);
    };
  }, [player]);
  return active;
}

/** Follows whether there are Chromecasts. Whether one's connected is followed by every slide (`useFollowChromecast()`) */
function useChromecast(player: VideoJsPlayer | null) {
  useEffect(() => {
    if (!player) return;
    const listeners = {
      chromecastDevicesAvailable: () => useCastDevices.setState({ chromecastAvailable: true }),
      chromecastDevicesUnavailable: () => useCastDevices.setState({ chromecastAvailable: false }),
    };
    // The plugin may have said there are devices before we were listening
    const chromecastSessionManager = getChromecastSessionManager(player);
    if (chromecastSessionManager) {
      useCastDevices.setState({ chromecastAvailable: chromecastSessionManager.hasAvailableDevices() });
    }
    for (const [event, listener] of Object.entries(listeners)) player.on(event, listener);
    return () => {
      if (player.isDisposed()) return;
      for (const [event, listener] of Object.entries(listeners)) player.off(event, listener);
    };
  }, [player]);
}
