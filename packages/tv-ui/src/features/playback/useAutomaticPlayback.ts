import { useEffect, useRef } from "react";
import { useLatest } from "react-use";
import { useGlobalState } from "../../base/globalState";
import { useTvConfig } from "../../config/tvConfig";
import { useGetPlayer, usePlayer } from "../../shared/hooks/usePlayer";

/**
 * Plays and pauses a slide's video for the user: played while it's the current slide (if `autoplay`), and paused once it
 * isn't, or while something covers it.
 */
export function useAutomaticPlayback({ isCurrentVideo, autoplay }: { isCurrentVideo: boolean; autoplay: boolean }) {
  const player = usePlayer();
  const getPlayer = useGetPlayer();

  // Closing the guide plays the video, unless it was paused already when that was opened
  const pausedBeforeGuideRef = useRef(false);

  // A slide that isn't current as it mounts has nothing to pause, and its video should load
  const mountedRef = useRef(false);
  useEffect(() => {
    const justMounted = !mountedRef.current;
    mountedRef.current = true;
    const player = getPlayer();
    if (!player) return;
    if (isCurrentVideo) {
      if (!autoplay) return;
      const stayPaused = pausedBeforeGuideRef.current;
      pausedBeforeGuideRef.current = false;
      if (!stayPaused) player.play();
      return;
    }
    if (justMounted) return;
    player.pause();
    if (!player.isInPictureInPicture()) {
      player.cancelLoading?.();
      return;
    }
    // Unloading clears the video's source which would close picture-in-picture before it's moved to the new current
    // video, so wait till it has been
    const cancelLoading = () => player.cancelLoading?.();
    player.one("leavepictureinpicture", cancelLoading);
    return () => {
      if (!player.isDisposed()) player.off("leavepictureinpicture", cancelLoading);
    };
  }, [isCurrentVideo, autoplay]);

  const showGuideOverlay = useTvConfig((state) => state.showGuideOverlay);
  useEffect(() => {
    if (!showGuideOverlay) return;
    const player = getPlayer();
    // (Not one that's yet to load, when the guide's shown as the app opens)
    pausedBeforeGuideRef.current = !!player && player.readyState() > 0 && player.paused();
    player?.pause();
  }, [showGuideOverlay]);

  // The feed overview's grid covers the video, so it's paused while it's open and resumed when it closes, unless
  // something else was picked from it (the slide is then no longer current by the time it would resume)
  // @see docs/thumbnail-panels.md § "Columns and grid"
  const feedGridOpen = useGlobalState(
    (state) => state.thumbnailPanel?.kind === "feed" && state.thumbnailPanel.columns === "grid",
  );
  const latestIsCurrent = useLatest(isCurrentVideo);
  const resumeAfterGridRef = useRef(false);
  useEffect(() => {
    const player = getPlayer();
    if (!player) return;
    if (feedGridOpen) {
      if (!latestIsCurrent.current) return;
      resumeAfterGridRef.current = !player.paused();
      player.pause();
      return;
    }
    if (!resumeAfterGridRef.current) return;
    resumeAfterGridRef.current = false;
    // A pick moves the feed a moment after the grid closes
    const timeout = setTimeout(() => {
      if (latestIsCurrent.current) getPlayer()?.play();
    }, 200);
    return () => clearTimeout(timeout);
  }, [feedGridOpen]);

  // This class says when the big play button can show, to avoid showing it if we're likely to immediately hide it again
  // such as when auto-playing
  const globalAutoPlay = useTvConfig((state) => state.autoPlay);
  useEffect(() => {
    if (!player) return;
    if (!globalAutoPlay) {
      player.addClass("playable");
      return;
    }
    // We slightly delay this to give the player a moment to start playing so we don't flash the play button
    // unnecessarily
    const timeout = setTimeout(() => {
      if (!player.isDisposed()) player.toggleClass("playable", isCurrentVideo);
    }, 100);
    return () => clearTimeout(timeout);
  }, [player, isCurrentVideo, globalAutoPlay]);
}
