import { useEffect } from "react";
import videojs, { type VideoJsPlayer } from "video.js";
import type { MediaItem } from "../shared/helpers/mediaItem";
import { usePlayer } from "../shared/hooks/usePlayer";
import { useTvConfig } from "../config/tvConfig";
import { useGlobalState } from "../base/globalState";

declare global {
  interface Window {
    freeze?: (countdown?: number) => void;
    showSettings?(): void;
    setTvConfig?(propName: string, value: any): void;
    getAppState?(propName: string): void;
    tvCurrentPlayer?: VideoJsPlayer | null;
    tvAllPlayers?: VideoJsPlayer[] | undefined;
    tvCurrentMediaItem?: MediaItem;
  }
}

export function useDevConsoleHelpers() {
  const showDevOptions = useTvConfig((state) => state.showDevOptions);
  useEffect(() => {
    if (showDevOptions) {
      window.freeze = (countdown = 2) => {
        setTimeout(() => {
          debugger;
        }, countdown * 1000);
      };
      window.showSettings = () => useGlobalState.getState().set("showSettings", true);
      window.setTvConfig = useTvConfig.getState().set;
      window.getAppState = useTvConfig.getState().get;
    } else {
      delete window.freeze;
      delete window.showSettings;
      delete window.setTvConfig;
      delete window.getAppState;
    }
  }, [showDevOptions]);
}

/** Make the current slide's player and media item available in the browser's console, with developer options on */
export function useCurrentSlideConsoleHelpers({
  isCurrentVideo,
  mediaItem,
}: {
  isCurrentVideo: boolean;
  mediaItem: MediaItem;
}) {
  const player = usePlayer();
  const showDevOptions = useTvConfig((state) => state.showDevOptions);
  useEffect(() => {
    if (!isCurrentVideo || !player) return;
    window.videojs = videojs as unknown as typeof window.videojs;
    window.tvCurrentPlayer = showDevOptions ? player : undefined;
    window.tvAllPlayers = showDevOptions ? videojs.getAllPlayers() : undefined;
    window.tvCurrentMediaItem = showDevOptions ? mediaItem : undefined;
  }, [isCurrentVideo, showDevOptions, player, mediaItem]);
}
