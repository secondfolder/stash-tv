/**
 * Finds out why a video wouldn't play.
 *
 * ⚠️ Only what's safe to ask Stash for is asked for: repeating a request for a converted stream or a chunk can start or
 * restart a conversion. @see docs/video-player.md § "When a video fails"
 */

export type FailureCause =
  | "missing-file"
  | "conversion-timed-out"
  | "conversion-failed"
  | "no-cache-folder"
  | "not-converting"
  | "refused"
  | "unreachable"
  | "stopped-loading"
  | "picked-stream"
  | "unplayable"
  | "preview";

export type Failure = {
  /** The player's error, or null if it reported none and the same chunk kept failing */
  errorCode: number | null;
  chunksTimedOut?: boolean;
  /** What plays the file as it is, whether or not Stash offers it */
  directUrl: string | null;
  /** The playlist of the HLS or DASH stream that failed, if it was one */
  manifestUrl: string | null;
  /** Whether the user picked the stream, so no other was tried */
  picked: boolean;
  isPreview: boolean;
};

const answerTimeout = 10_000;

export async function findFailureCause(failure: Failure): Promise<FailureCause> {
  if (failure.isPreview) return "preview";

  const direct = failure.directUrl ? await ask(failure.directUrl, { headers: { Range: "bytes=0-0" } }) : null;
  if (direct === "unreachable") return "unreachable";
  if (direct?.status === 404) return "missing-file";
  if (direct?.status === 401 || direct?.status === 403) return "refused";

  if (failure.errorCode === null) return failure.chunksTimedOut ? "conversion-timed-out" : "conversion-failed";

  const manifest = failure.manifestUrl ? await ask(failure.manifestUrl, { readError: true }) : null;
  if (manifest && manifest !== "unreachable" && manifest.status >= 500) {
    if (manifest.status !== 503) return "conversion-failed";
    return manifest.error.includes("cache dir") ? "no-cache-folder" : "not-converting";
  }

  if (failure.errorCode === MediaError.MEDIA_ERR_NETWORK) return "stopped-loading";
  return failure.picked ? "picked-stream" : "unplayable";
}

/** Stash's answer to a request, without downloading what it sends. Null if it didn't answer in time */
async function ask(url: string, { headers, readError }: { headers?: HeadersInit; readError?: boolean }) {
  const controller = new AbortController();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, answerTimeout);
  try {
    const response = await fetch(url, { headers, cache: "no-store", signal: controller.signal });
    return { status: response.status, error: readError && !response.ok ? await response.text() : "" };
  } catch {
    return timedOut ? null : "unreachable";
  } finally {
    clearTimeout(timeout);
    controller.abort();
  }
}
