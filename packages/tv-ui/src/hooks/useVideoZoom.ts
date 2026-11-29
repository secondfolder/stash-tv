import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { VideoJsPlayer } from "video.js";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { useTvConfig } from "../store/tvConfig";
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

export type VideoZoom = {
  /** The five levels, and which suit this video in this slide */
  options: VideoZoomOption[];
  /** The level the slide is showing its video at */
  level: VideoZoomLevel;
  /** How much the slide scales its video, relative to fitting it */
  scale: number;
};

/**
 * The zoom a slide shows its video at (see `helpers/video-zoom`). The video's size is the scene file's until the
 * player loads the stream, then the stream's, since a transcoded stream can be smaller than the file.
 *
 * @see docs/video-player.md § "Zoom"
 */
export function useVideoZoom({ slideRef, scene, player }: {
  /** Measured until the player's ready */
  slideRef: React.RefObject<HTMLElement>;
  scene: GQL.SceneDataFragment;
  /** The slide's player once it's ready, or null */
  player: VideoJsPlayer | null;
}): VideoZoom {
  const savedLevel = useTvConfig((state) => state.videoZoomLevel);

  // The video's fitted in (and covers) the player rather than the whole slide, which can be a little taller. Its
  // offsetWidth/Height are its own size, unaffected by the forced landscape rotation
  const frame = () => player?.el() ?? slideRef.current;
  const [frameSize, setFrameSize] = useState<Size | null>(null);
  useResizeObserver(frame, () => {
    const el = frame();
    if (!(el instanceof HTMLElement)) return;
    setFrameSize((prev) =>
      prev?.width === el.offsetWidth && prev?.height === el.offsetHeight
        ? prev
        : { width: el.offsetWidth, height: el.offsetHeight }
    );
  }, { deps: [player] });

  const [streamSize, setStreamSize] = useState<Size | null>(null);
  useEffect(() => {
    if (!player) return;
    const update = () => {
      const width = player.videoWidth();
      const height = player.videoHeight();
      setStreamSize((prev) =>
        !width || !height ? null : prev?.width === width && prev?.height === height ? prev : { width, height }
      );
    };
    update();
    // "resize" fires when the video's size changes mid-stream, e.g. an HLS stream switching quality
    player.on(["loadedmetadata", "resize"], update);
    return () => player.off(["loadedmetadata", "resize"], update);
  }, [player]);

  const file = scene.files[0];
  const videoSize = streamSize ?? (file?.width && file?.height ? { width: file.width, height: file.height } : null);

  return useMemo(() => {
    if (!frameSize?.width || !frameSize.height || !videoSize) {
      // Only until the player's measured, or for a scene whose file has no size: the video's just fitted
      const options = VIDEO_ZOOM_LEVELS.map((level) => ({ level, scale: 1, available: true }));
      return { options, level: savedLevel, scale: 1 };
    }
    const options = getVideoZoomOptions({
      video: videoSize,
      frame: frameSize,
      devicePixelRatio: window.devicePixelRatio || 1,
    });
    const level = resolveVideoZoomLevel(options, savedLevel);
    const scale = options.find((option) => option.level === level)?.scale ?? 1;
    return { options, level, scale };
  }, [frameSize?.width, frameSize?.height, videoSize?.width, videoSize?.height, savedLevel]);
}

/**
 * Change to the next level the video offers (wrapping round), saving it, and say which it is in the feedback overlay.
 * What tapping the zoom button and the `cycle-zoom` shortcut do.
 */
export function useCycleVideoZoom(videoZoom: VideoZoom | null) {
  const setTvConfig = useTvConfig((state) => state.set);
  const { setFeedback } = useFeedback();
  return useCallback(() => {
    if (!videoZoom) return;
    const level = nextVideoZoomLevel(videoZoom.options, videoZoom.level);
    setTvConfig("videoZoomLevel", level);
    setFeedback(`Zoom level ${level} - ${VIDEO_ZOOM_LEVEL_DESCRIPTIONS[level]}`);
  }, [videoZoom, setTvConfig, setFeedback]);
}
