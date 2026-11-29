/**
 * How large a slide shows its video: five zoom levels from the video's actual size up to covering the whole player,
 * which of them suit a given video and player, and which one a video uses when the saved level doesn't suit it.
 *
 * @see docs/video-player.md § "Zoom"
 */

export const VIDEO_ZOOM_LEVELS = [1, 2, 3, 4, 5] as const;
export type VideoZoomLevel = typeof VIDEO_ZOOM_LEVELS[number];

export const DEFAULT_VIDEO_ZOOM_LEVEL: VideoZoomLevel = 5;

export const VIDEO_ZOOM_LEVEL_DESCRIPTIONS: Record<VideoZoomLevel, string> = {
  1: "Actual size if smaller than fit",
  2: "Between actual size and fit",
  3: "Fits window without cropping",
  4: "Between fit and cover",
  5: "Fully covers window",
};

/** Level 1 is offered only if the actual size is at most this fraction of the fit size */
const ACTUAL_SIZE_MAX_FRACTION_OF_FIT = 0.85;
/** Level 3 (fit) is offered only if covering is at least this much bigger */
const MIN_FIT_TO_COVER_RATIO = 1.05;
/** An in-between level is offered only if the levels either side differ by at least this much */
const MIN_RATIO_FOR_IN_BETWEEN = 1.6;

export type Size = { width: number; height: number };

export type VideoZoomOption = {
  level: VideoZoomLevel;
  /**
   * How much bigger the video is shown than when it fits the player (level 3), which is how the slide scales it: the
   * video element always fits its video in itself and is then scaled by this
   */
  scale: number;
  /** Whether this level suits this video in this player (see the table in the docs) */
  available: boolean;
};

/**
 * The five zoom levels for a video of `video`'s size (in video pixels) shown in `frame` (the player, in CSS pixels).
 * "Actual size" is one video pixel to one device pixel, hence `devicePixelRatio`.
 */
export function getVideoZoomOptions({ video, frame, devicePixelRatio }: {
  video: Size;
  frame: Size;
  devicePixelRatio: number;
}): VideoZoomOption[] {
  // Sizes as CSS pixels per video pixel
  const fit = Math.min(frame.width / video.width, frame.height / video.height);
  const cover = Math.max(frame.width / video.width, frame.height / video.height);
  const actual = 1 / devicePixelRatio;

  const actualAvailable = actual <= fit * ACTUAL_SIZE_MAX_FRACTION_OF_FIT;
  // An actual size bigger than fitting isn't offered, and is treated as fitting when looking for the nearest level
  const smallest = Math.min(actual, fit);
  const sizes: Record<VideoZoomLevel, { size: number; available: boolean }> = {
    1: { size: smallest, available: actualAvailable },
    2: { size: Math.sqrt(smallest * fit), available: actualAvailable && fit / actual >= MIN_RATIO_FOR_IN_BETWEEN },
    3: { size: fit, available: cover / fit >= MIN_FIT_TO_COVER_RATIO },
    4: { size: Math.sqrt(fit * cover), available: cover / fit >= MIN_RATIO_FOR_IN_BETWEEN },
    5: { size: cover, available: true },
  };

  return VIDEO_ZOOM_LEVELS.map((level) => ({
    level,
    scale: sizes[level].size / fit,
    available: sizes[level].available,
  }));
}

/**
 * The level a video shows at: the saved one if it's available, otherwise the available level whose size is nearest
 * to the saved one's (then the nearest in the list, then the smaller). The saved level itself is left as it is, so a
 * later video it suits uses it again.
 */
export function resolveVideoZoomLevel(options: VideoZoomOption[], saved: VideoZoomLevel): VideoZoomLevel {
  const savedOption = options.find((option) => option.level === saved);
  if (!savedOption) return saved;
  if (savedOption.available) return saved;
  const distance = (option: VideoZoomOption) => [
    Math.abs(Math.log(option.scale / savedOption.scale)),
    Math.abs(option.level - saved),
    option.level,
  ];
  const [nearest] = options
    .filter((option) => option.available)
    .sort((a, b) => {
      const [da, db] = [distance(a), distance(b)];
      for (let i = 0; i < da.length; i++) {
        // Sizes within a rounding error of each other count as the same
        if (Math.abs(da[i] - db[i]) > 1e-9) return da[i] - db[i];
      }
      return 0;
    });
  return nearest?.level ?? saved;
}

/** The next available level after `current`, wrapping round to the smallest after the largest */
export function nextVideoZoomLevel(options: VideoZoomOption[], current: VideoZoomLevel): VideoZoomLevel {
  const available = options.filter((option) => option.available).map((option) => option.level);
  return available.find((level) => level > current) ?? available[0] ?? current;
}

export function isVideoZoomLevel(value: unknown): value is VideoZoomLevel {
  return VIDEO_ZOOM_LEVELS.includes(value as VideoZoomLevel);
}
