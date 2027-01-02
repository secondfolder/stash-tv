import type { VideoSource } from "../ScenePlayer/video.js/source-selector-access";
import { getStreamSize } from "./lower-quality";
import { getStreamWork, type OriginalFile } from "./stream-work";

/** Anything sharper takes most servers long, and this is only for getting past a slow seek */
const sharpest = 1080;
/** What a weak server was timed converting. Others, such as AV1, can take far longer */
const timedCodecs = ["h264", "hevc"];
/** In millions of pixels a second. With any more to read, that server was slow to start or varied too much */
const mostToRead = 130;
/** How much of its time that server needed for each million pixels a second that it read, and that it wrote */
const timeToRead = 0.0023;
const timeToWrite = 0.007;
/** With any less to spare, it can't be counted on to keep up */
const mostOfItsTime = 0.7;
/** More than that server could manage, but most are faster. Past this, the picture's likely to freeze as it plays */
const mostToAskFor = 1.4;
/** Not worth going below this for a faster conversion */
const leastSharp = 480;
/** The sharpest to ask for when it isn't known how much work it'd be */
const sharpestUnknown = 720;

type ConvertedFile = Pick<OriginalFile, "video_codec" | "width" | "height" | "frame_rate">;

const pixelsToRead = ({ width, height, frame_rate }: ConvertedFile) => (width * height * frame_rate) / 1e6;

/** How much of a weak server's time converting to this size should take. Over 1, it can't keep up */
function shareOfTime(file: ConvertedFile, size: number) {
  const read = pixelsToRead(file);
  const written = read * Math.min(1, size / Math.min(file.width, file.height)) ** 2;
  return read * timeToRead + written * timeToWrite;
}

/** Whether even a weak server should start converting to this size soon, and then keep up */
function isQuickToConvert(file: ConvertedFile, size: number) {
  if (!file.frame_rate || !timedCodecs.includes(file.video_codec.toLowerCase())) return false;
  return pixelsToRead(file) <= mostToRead && shareOfTime(file, size) <= mostOfItsTime;
}

/** Whether most servers should keep up with converting to this size */
const isReasonableToConvert = (file: ConvertedFile, size: number) =>
  file.frame_rate ? shareOfTime(file, size) <= mostToAskFor : size <= sharpestUnknown;

/**
 * The stream to go on with when the browser's slow to get to a place in the original: one that Stash re-encodes, as that
 * starts with a keyframe wherever it's started from. It's the sharpest that should be quick to start, if there is one,
 * and otherwise the sharpest that most servers should keep up with.
 *
 * @see docs/video-player.md § "Videos that are slow to seek"
 */
export function getLighterStream(
  sources: VideoSource[],
  failed: ReadonlySet<string>,
  file: ConvertedFile | undefined,
): { source: VideoSource; isQuick: boolean } | null {
  if (!file) return null;
  const sharpestFirst = sources
    .map((source) => ({ source, size: getStreamSize(source, file) ?? Infinity }))
    .filter(
      ({ source, size }) =>
        size <= sharpest &&
        !source.errored &&
        !failed.has(source.fullStashLabel) &&
        getStreamWork(source, file) === "re-encode",
    )
    .sort((a, b) => b.size - a.size);
  const mp4s = sharpestFirst.filter(({ source }) => source.format === "MP4");
  const quick = mp4s.find(({ source, size }) => source.offset && isQuickToConvert(file, size));
  if (quick) return { source: quick.source, isQuick: true };
  // Safari isn't offered MP4
  const others = mp4s.length ? mp4s : sharpestFirst.filter(({ source }) => source.format === "HLS");
  const sharpEnough = others.filter(({ size }) => size >= leastSharp);
  const other = sharpEnough.find(({ size }) => isReasonableToConvert(file, size)) ?? sharpEnough.at(-1) ?? others[0];
  return other ? { source: other.source, isQuick: false } : null;
}
