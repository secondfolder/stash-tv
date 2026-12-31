import type * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { getFileExtension } from "../../../shared/helpers/getFileExtension";
import { ORIGINAL_RESOLUTION_LABEL, type VideoSource } from "../ScenePlayer/video.js/source-selector-access";

/**
 * What Stash has to do to a video to stream it.
 *
 * @see docs/video-player.md § "What Stash does to each stream"
 */
export type StreamWork = "none" | "repackage" | "re-encode";

export type OriginalFile = Pick<
  GQL.VideoFileDataFragment,
  "path" | "size" | "duration" | "video_codec" | "audio_codec" | "width" | "height" | "frame_rate" | "bit_rate"
>;

/** The codecs Stash copies into each format as they are, unless the video has to be made smaller */
const copiedCodecs: Record<string, string[]> = { MP4: ["h264"], WEBM: ["vp8", "vp9"] };

export function getStreamWork(
  source: Pick<VideoSource, "format" | "resolutionName" | "height">,
  file: Pick<OriginalFile, "video_codec" | "width" | "height"> | undefined,
): StreamWork {
  if (source.format === "Direct stream") return "none";
  if (source.format === "MKV") return "repackage";
  const copied = copiedCodecs[source.format ?? ""];
  if (!file || !copied?.includes(file.video_codec.toLowerCase())) return "re-encode";
  if (source.resolutionName === ORIGINAL_RESOLUTION_LABEL) return "repackage";
  // Stash compares the video's longer side with the named size's shorter one, which for its 4K is 1920
  const limit = source.height === 2160 ? 1920 : (source.height ?? 0);
  return Math.max(file.width, file.height) <= limit ? "repackage" : "re-encode";
}

/** As many pixels a second as 4K at 24fps: enough that decoding it can be most of the work of converting it */
const heavyPixelsPerSecond = 3840 * 2160 * 23;

export function isHeavyToConvert(file: Pick<OriginalFile, "width" | "height" | "frame_rate"> | undefined): boolean {
  return !!file && file.width * file.height * file.frame_rate >= heavyPixelsPerSecond;
}

const rarelyPlayableTypes = [
  "wmv",
  "asf",
  "avi",
  "divx",
  "flv",
  "mpg",
  "mpeg",
  "vob",
  "ts",
  "m2ts",
  "rm",
  "rmvb",
  "mkv",
];

const codecNames: Record<string, string> = {
  hevc: "HEVC",
  h265: "HEVC",
  av1: "AV1",
  mpeg4: "MPEG-4 Part 2",
  mpeg2video: "MPEG-2",
  mpeg1video: "MPEG-1",
  wmv3: "WMV",
  vc1: "VC-1",
  prores: "ProRes",
};

const playableAudio = ["aac", "mp3", "opus", "vorbis", ""];

/** Why the original probably can't be played in a browser as it is, if its details suggest a reason */
export function getConversionReason(
  file: Pick<OriginalFile, "path" | "video_codec" | "audio_codec"> | undefined,
): string | null {
  if (!file) return null;
  const type = getFileExtension(file.path)?.toLowerCase();
  if (type && rarelyPlayableTypes.includes(type)) {
    return `${type.toUpperCase()} videos usually need converting to play in a browser`;
  }
  const codec = codecNames[file.video_codec.toLowerCase()];
  if (codec) return `${codec} videos need converting for some browsers`;
  if (!playableAudio.includes(file.audio_codec.toLowerCase())) {
    return "The sound in this video is in a format that many browsers can't play";
  }
  return null;
}

/** The speed the original needs to play at its normal rate, in bits a second, or null if that isn't known */
export function getOriginalBitrate(file: Pick<OriginalFile, "bit_rate" | "size" | "duration"> | undefined) {
  if (!file) return null;
  if (file.bit_rate > 0) return file.bit_rate;
  const size = Number(file.size);
  return size > 0 && file.duration > 0 ? (size * 8) / file.duration : null;
}
