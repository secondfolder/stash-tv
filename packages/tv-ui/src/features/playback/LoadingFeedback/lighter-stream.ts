import type { VideoSource } from "../ScenePlayer/video.js/source-selector-access";
import { getSharpestUseful } from "../screen-size";
import { getStreamSize } from "./lower-quality";
import { getStreamWork, type OriginalFile } from "./stream-work";

/** Anything sharper takes most servers long, and these are only for getting past a problem */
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
/** How much of what the server's been seen to manage to count on, as that varies */
const countOn = 0.85;

type ConvertedFile = Pick<OriginalFile, "video_codec" | "width" | "height" | "frame_rate">;

const pixelsToRead = ({ width, height, frame_rate }: ConvertedFile) => (width * height * (frame_rate || 30)) / 1e6;

/** How much of a weak server's time converting to this size should take. Over 1, it can't keep up */
export function shareOfTime(file: ConvertedFile, size: number) {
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

/** The streams that Stash re-encodes, up to 1080p and no sharper than the screen can show, sharpest first */
function getReencoded(sources: VideoSource[], failed: ReadonlySet<string>, file: ConvertedFile) {
  const reencoded = sources
    .map((source) => ({ source, size: getStreamSize(source, file) ?? Infinity }))
    .filter(
      ({ source, size }) =>
        size <= sharpest &&
        !source.errored &&
        !failed.has(source.fullStashLabel) &&
        getStreamWork(source, file) === "re-encode",
    )
    .sort((a, b) => b.size - a.size);
  const sharpestUseful = getSharpestUseful(
    reencoded.map(({ size }) => size),
    file,
  );
  return reencoded.filter(({ size }) => size <= sharpestUseful);
}

/**
 * The stream to go on with when the browser's slow to get to a place in the original: one that Stash re-encodes, as that
 * starts with a keyframe wherever it's started from. It's the sharpest that should be quick to start, if there is one,
 * and otherwise the sharpest that most servers should keep up with.
 *
 * @param managed What this server's been seen to manage, if it couldn't keep up (see `getServerSpeed()`). Nothing that
 * it wouldn't keep up with is given then
 * @see docs/video-player.md § "Videos that are slow to seek"
 */
export function getLighterStream(
  sources: VideoSource[],
  failed: ReadonlySet<string>,
  file: ConvertedFile | undefined,
  managed: number | null = null,
): { source: VideoSource; isQuick: boolean } | null {
  if (!file) return null;
  const sharpestFirst = getReencoded(sources, failed, file).filter(
    ({ size }) => managed === null || shareOfTime(file, size) <= managed * countOn,
  );
  const mp4s = sharpestFirst.filter(({ source }) => source.format === "MP4");
  const quick = mp4s.find(({ source, size }) => source.offset && isQuickToConvert(file, size));
  if (quick) return { source: quick.source, isQuick: true };
  // Safari isn't offered MP4
  const others = mp4s.length ? mp4s : sharpestFirst.filter(({ source }) => source.format === "HLS");
  const sharpEnough = others.filter(({ size }) => size >= leastSharp);
  const other = sharpEnough.find(({ size }) => isReasonableToConvert(file, size)) ?? sharpEnough.at(-1) ?? others[0];
  return other ? { source: other.source, isQuick: false } : null;
}

/**
 * The stream to go on with when one that's converted falls behind: the sharpest in the same format that should keep up,
 * going by how fast this one arrived.
 *
 * @param speed How fast it arrived, where 1 is as fast as it's meant to play
 * @see docs/video-player.md § "Videos that fall behind"
 */
export function getStreamToKeepUp(
  playing: VideoSource,
  speed: number,
  sources: VideoSource[],
  failed: ReadonlySet<string>,
  file: ConvertedFile | undefined,
): VideoSource | null {
  const size = getStreamSize(playing, file);
  if (!file || !size) return null;
  const managed = speed * shareOfTime(file, size);
  return (
    getReencoded(sources, failed, file).find(
      (other) =>
        other.source.format === playing.format &&
        other.size < size &&
        other.size >= leastSharp &&
        shareOfTime(file, other.size) <= managed * countOn,
    )?.source ?? null
  );
}
