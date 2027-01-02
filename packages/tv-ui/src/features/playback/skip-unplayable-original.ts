import type { VideoJsPlayer } from "video.js";
import { getLogger } from "@logtape/logtape";
import { getFileExtension } from "../../shared/helpers/getFileExtension";
import { usesSafarisPlayer } from "../../shared/helpers/usesSafarisPlayer";

const logger = getLogger(["stash-tv", "skip-unplayable-original"]);

/** The types of file that Safari may not play, which others turn down as soon as they see one */
const fileTypes: Record<string, string> = {
  mkv: "video/x-matroska",
  avi: "video/x-msvideo",
  wmv: "video/x-ms-wmv",
  flv: "video/x-flv",
};

/**
 * Goes straight on from an original that Safari can't play to a stream it can. Safari downloads the whole file before
 * it says that it can't.
 *
 * @param getPath The path of the scene's file
 * @see docs/video-player.md § "Originals that Safari can't play"
 */
export function skipUnplayableOriginal(player: VideoJsPlayer, getPath: () => string | undefined) {
  if (!usesSafarisPlayer()) return;
  let asking: AbortController | undefined;
  const stopAsking = () => asking?.abort();
  player.on("dispose", stopAsking);
  player.on("loadstart", async () => {
    stopAsking();
    const src = player.currentSrc();
    const type = fileTypes[getFileExtension(getPath() ?? "")?.toLowerCase() ?? ""];
    if (!type || !isOriginal(src) || document.createElement("video").canPlayType(type)) return;
    const { signal } = (asking = new AbortController());
    const isTranscode = await isSentAsMp4(src, signal);
    if (isTranscode !== false || signal.aborted || player.isDisposed() || player.currentSrc() !== src) return;
    logger.debug("Skipping an original that Safari can't play");
    // What it'd say once it had downloaded it, which has Stash's player go on to the next stream
    player.error(MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED);
  });
}

/** Whether it's Stash's direct stream. A preview isn't, though it poses as one */
function isOriginal(src: string) {
  return !!src && new URL(src, location.href).pathname.endsWith("/stream");
}

/** Whether Stash sends an MP4 it made earlier, in place of the file. Null if it didn't say */
async function isSentAsMp4(src: string, signal: AbortSignal) {
  try {
    const response = await fetch(src, { headers: { Range: "bytes=0-0" }, cache: "no-store", signal });
    // All of it's on its way if the range was ignored
    if (response.status !== 206) await response.body?.cancel();
    const type = response.headers.get("content-type");
    return response.ok && type ? type.startsWith("video/mp4") : null;
  } catch {
    return null;
  }
}
