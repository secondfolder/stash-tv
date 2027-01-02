import { getSharpestUseful } from "../screen-size";
import { ORIGINAL_RESOLUTION_LABEL, type VideoSource } from "../ScenePlayer/video.js/source-selector-access";

/** How many lines a stream's shorter side has, or undefined if that isn't known */
export function getStreamSize(
  source: Pick<VideoSource, "resolutionName" | "height">,
  file: { width: number; height: number } | undefined,
) {
  return source.resolutionName === ORIGINAL_RESOLUTION_LABEL && file
    ? Math.min(file.width, file.height)
    : source.height;
}

/**
 * The stream to offer when a video's too much for the server, the connection or the device: the next size down that's no
 * sharper than the screen can show, in HLS if there is one, as that doesn't have to start again when it's seeked, or
 * the same format otherwise.
 */
export function getLowerQuality(
  playing: VideoSource,
  sources: VideoSource[],
  failed: ReadonlySet<string>,
  file: { width: number; height: number } | undefined,
): VideoSource | null {
  const size = getStreamSize(playing, file);
  if (!size) return null;
  const lower = sources.filter(
    (source) =>
      source.resolutionName !== ORIGINAL_RESOLUTION_LABEL &&
      !!source.height &&
      source.height < size &&
      !source.errored &&
      !failed.has(source.fullStashLabel),
  );
  const sizes = lower.map((source) => source.height ?? 0);
  const nextSize = Math.min(Math.max(...sizes), file ? getSharpestUseful(sizes, file) : Infinity);
  const choices = lower.filter((source) => source.height === nextSize);
  return (
    choices.find((source) => source.format === "HLS") ??
    choices.find((source) => source.format === playing.format) ??
    choices[0] ??
    null
  );
}
