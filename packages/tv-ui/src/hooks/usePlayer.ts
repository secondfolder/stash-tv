import { useCallback, useEffect, useReducer } from "react";
import type { VideoJsPlayer } from "video.js";
import { useMediaItemState, useMediaItemStore } from "../store/mediaItemState";

/**
 * The slide's Video.js player, or null until it's ready and once it's disposed. Renders again when that changes, so an
 * effect depending on it runs again for a new player.
 *
 * @see docs/video-player.md § "Getting the player"
 */
export function usePlayer(): VideoJsPlayer | null {
  return useMediaItemState((state) => state.player);
}

/**
 * A function giving the slide's player as it is now, for event handlers and timers, which can run after it's changed or
 * been disposed. Always the same function for a slide.
 */
export function useGetPlayer(): () => VideoJsPlayer | null {
  const store = useMediaItemStore();
  return useCallback(() => {
    const { player } = store.getState();
    return player?.isDisposed() ? null : player;
  }, [store]);
}

/**
 * What shows the slide's video, or null until there is one: a `<video>`, except while it's playing on a Chromecast.
 * Moving on or off a Chromecast replaces it.
 */
export function useVideoElement(): HTMLElement | null {
  return useMediaItemState((state) => state.videoElement);
}

/** A function giving what shows the slide's video now (see `useVideoElement()`), for event handlers and timers */
export function useGetVideoElement(): () => HTMLElement | null {
  const store = useMediaItemStore();
  return useCallback(() => store.getState().videoElement, [store]);
}

/** Renders again as the slide's video plays (or is moved), for what depends on where it is */
export function useRenderOnTimeUpdate() {
  const player = usePlayer();
  const [, rerender] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    if (!player) return;
    player.on("timeupdate", rerender);
    return () => {
      if (!player.isDisposed()) player.off("timeupdate", rerender);
    };
  }, [player]);
}

/** A function telling the rest of the slide about its player once it's made, until it's disposed */
export function useProvidePlayer() {
  const store = useMediaItemStore();
  return useCallback(
    (player: VideoJsPlayer) => {
      store.setState({ player });
      player.on("dispose", () => {
        // A new one may have taken its place already
        if (store.getState().player === player) store.setState({ player: null });
      });
    },
    [store],
  );
}
