import React, { useCallback, useEffect, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { useMediaItemState } from "../store/mediaItemState";
import { usePlayer } from "./usePlayer";
import type * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { useTvConfig } from "../config/tvConfig";
import { useResizeObserver } from "./useResizeObserver";
import { useFeedback } from "../components/FeedbackOverlay";
import {
  getVideoZoomOptions,
  nextVideoZoomLevel,
  resolveVideoZoomLevel,
  type Size,
  type VideoZoomLevel,
  type VideoZoomOption,
  VIDEO_ZOOM_LEVELS,
  VIDEO_ZOOM_LEVEL_DESCRIPTIONS,
} from "../helpers/video-zoom";
import { isSideways, type Rotation } from "../helpers/viewport-rotation";

export type VideoZoom = {
  /** The five levels, and which suit this video in this slide */
  options: VideoZoomOption[];
  /** The level the slide is showing its video at */
  level: VideoZoomLevel;
  /** How much the slide scales its video, relative to fitting it */
  scale: number;
  /** The player's size the video's fitted in, once it's been measured */
  frame: Size | null;
};

/**
 * The zoom a slide shows its video at (see `helpers/video-zoom`). The video's size is the scene file's until the
 * player loads the stream, then the stream's, since a transcoded stream can be smaller than the file.
 *
 * @see docs/video-player.md § "Zoom"
 */
export function useVideoZoom({
  scene,
  rotation = 0,
}: {
  scene: GQL.SceneDataFragment;
  /** How far the video's turned: turned sideways, it's fitted in the player by its height for its width */
  rotation?: Rotation;
}): VideoZoom {
  const savedLevel = useTvConfig((state) => state.videoZoomLevel);
  const player = usePlayer();
  // Measured until the player's ready
  const slideRef = useMediaItemState((state) => state.mediaSlideElementRef);

  // The video's fitted in (and covers) the player, which fills the slide. Its offsetWidth/Height are its own size,
  // unaffected by the viewport rotation
  const frame = () => player?.el() ?? slideRef.current;
  const [frameSize, setFrameSize] = useState<Size | null>(null);
  useResizeObserver(
    frame,
    (entries) => {
      const el = frame();
      if (!(el instanceof HTMLElement)) return;
      const { offsetWidth: width, offsetHeight: height } = el;
      if (frameSize?.width === width && frameSize.height === height) return;
      const update = () => setFrameSize({ width, height });
      // A resize is rendered straight away, before the frame's painted: React would otherwise render it after, showing the
      // player's new size at its old one's scale until then. Dragging a window narrower quickly, that lasted long enough
      // to see. (The first call's in a layout effect, which renders before painting anyway.) @see docs/video-player.md § "Zoom"
      if (entries) flushSync(update);
      else update();
    },
    { deps: [player] },
  );

  const [streamSize, setStreamSize] = useState<Size | null>(null);
  useEffect(() => {
    if (!player) return;
    const update = () => {
      const width = player.videoWidth();
      const height = player.videoHeight();
      setStreamSize((prev) =>
        !width || !height ? null : prev?.width === width && prev?.height === height ? prev : { width, height },
      );
    };
    update();
    // "resize" fires when the video's size changes mid-stream, e.g. an HLS stream switching quality
    player.on(["loadedmetadata", "resize"], update);
    return () => player.off(["loadedmetadata", "resize"], update);
  }, [player]);

  const file = scene.files[0];
  const unturnedVideoSize =
    streamSize ?? (file?.width && file?.height ? { width: file.width, height: file.height } : null);
  const sideways = isSideways(rotation);
  const videoWidth = sideways ? unturnedVideoSize?.height : unturnedVideoSize?.width;
  const videoHeight = sideways ? unturnedVideoSize?.width : unturnedVideoSize?.height;

  return useMemo(() => {
    if (!frameSize?.width || !frameSize.height || !videoWidth || !videoHeight) {
      // Only until the player's measured, or for a scene whose file has no size: the video's just fitted
      const options = VIDEO_ZOOM_LEVELS.map((level) => ({ level, scale: 1, available: true }));
      return { options, level: savedLevel, scale: 1, frame: frameSize };
    }
    const options = getVideoZoomOptions({
      video: { width: videoWidth, height: videoHeight },
      frame: frameSize,
      devicePixelRatio: window.devicePixelRatio || 1,
    });
    const level = resolveVideoZoomLevel(options, savedLevel);
    const scale = options.find((option) => option.level === level)?.scale ?? 1;
    return { options, level, scale, frame: frameSize };
  }, [frameSize, videoWidth, videoHeight, savedLevel]);
}

/** How long the video takes to grow or shrink to a level the user picks: `.zoom-animating`'s transition in MediaSlide.scss */
const ZOOM_ANIMATION_MS = 250;

/**
 * Whether a slide's video should animate to its new zoom: only for a moment after the user picks a level. Any other
 * change in scale, such as the window being resized, is shown straight away, as easing into each new size while the
 * window's being dragged larger made the video lag behind it.
 *
 * @see docs/video-player.md § "Zoom"
 */
export function useAnimateVideoZoom(): boolean {
  const savedLevel = useTvConfig((state) => state.videoZoomLevel);
  // Noticed while rendering rather than in an effect, so the transition's on in the same render as the new scale: a
  // render later, it would already have changed without it
  const [previousLevel, setPreviousLevel] = useState(savedLevel);
  const [animatingTo, setAnimatingTo] = useState<VideoZoomLevel | null>(null);
  if (previousLevel !== savedLevel) {
    setPreviousLevel(savedLevel);
    setAnimatingTo(savedLevel);
  }
  useEffect(() => {
    if (animatingTo === null) return;
    const timeoutId = setTimeout(() => setAnimatingTo(null), ZOOM_ANIMATION_MS);
    return () => clearTimeout(timeoutId);
  }, [animatingTo]);
  return animatingTo !== null;
}

/**
 * Change to the next level the video offers (wrapping round), saving it, and say which it is in the feedback overlay.
 * What tapping the zoom button and the `cycle-zoom` shortcut do.
 */
export function useCycleVideoZoom(videoZoom: VideoZoom | null) {
  const setTvConfig = useTvConfig((state) => state.set);
  const setFeedback = useFeedback((state) => state.setFeedback);
  return useCallback(() => {
    if (!videoZoom) return;
    const level = nextVideoZoomLevel(videoZoom.options, videoZoom.level);
    setTvConfig("videoZoomLevel", level);
    setFeedback(`Zoom level ${level} - ${VIDEO_ZOOM_LEVEL_DESCRIPTIONS[level]}`);
  }, [videoZoom, setTvConfig, setFeedback]);
}
