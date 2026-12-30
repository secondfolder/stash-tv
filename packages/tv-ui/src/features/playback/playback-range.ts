import type * as GQL from "stash-ui/dist/src/core/generated-graphql";
import type { MediaItem } from "../../shared/helpers/mediaItem";
import type { TvConfig } from "../../config/settings";

type RangeSettings = Pick<
  TvConfig,
  "startPosition" | "endPosition" | "playLength" | "minPlayLength" | "maxPlayLength" | "scenePreviewOnly"
>;

/**
 * Where a slide starts playing, in seconds into what it plays: a marker always starts at its start. Random is a new
 * place each time it's called.
 */
export function choosePlaybackStart(
  mediaItem: MediaItem,
  { startPosition, duration }: Pick<RangeSettings, "startPosition"> & { duration: number | undefined },
): number | undefined {
  if (mediaItem.entityType === "marker" || startPosition === "beginning") return 0;
  if (startPosition === "random") return getRandomPointInScene(mediaItem.entity.scene_markers, duration ?? 0);
  return mediaItem.entity.resume_time ?? undefined;
}

/**
 * Where a slide stops playing (or loops back from), or undefined if it's only stopped by its video ending, as a marker
 * or a preview always is
 */
export function choosePlaybackEnd(
  mediaItem: MediaItem,
  settings: Omit<RangeSettings, "startPosition"> & {
    start: number | undefined;
    duration: number | undefined;
    looping: boolean;
  },
): number | undefined {
  const { endPosition, playLength, minPlayLength, maxPlayLength, scenePreviewOnly, duration, looping } = settings;
  if (mediaItem.entityType === "marker" || scenePreviewOnly || duration === undefined) return undefined;
  const start = settings.start ?? 0;
  if (endPosition === "video-end") return looping ? duration : undefined;
  if (endPosition === "fixed-length") return Math.min(start + (playLength ?? Infinity), duration);
  endPosition satisfies "random-length";
  const lengthRemaining = duration - start;
  const minLength = Math.min(minPlayLength ?? 1, lengthRemaining);
  const maxLength = Math.max(minLength, Math.min(maxPlayLength ?? Infinity, lengthRemaining));
  return start + Math.floor(Math.random() * (maxLength - minLength + 1)) + minLength;
}

/** One of the scene's markers, or if it has none, anywhere but the first and last 5% of it */
function getRandomPointInScene(markers: GQL.SceneDataFragment["scene_markers"], duration: number) {
  if (markers.length) return markers[Math.floor(Math.random() * markers.length)].seconds;
  const min = duration * 0.05;
  const max = duration * 0.95;
  return Math.floor(Math.random() * (max - min) + min);
}
