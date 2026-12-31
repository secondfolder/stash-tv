import { median } from "./median";

/**
 * How long each chunk of an HLS or DASH stream took to start arriving, and then to arrive, from the browser's own
 * timings. Stash doesn't answer a request for a chunk until it's been converted, so the first is the server's time and
 * the second the connection's.
 *
 * @see docs/video-player.md § "Chunk timings"
 */

/** The length of Stash's chunks */
export const chunkSeconds = 2;

export type Chunk = {
  sceneId: string;
  /** Which chunk of the video it is */
  index: number;
  requestedAt: number;
  /** In milliseconds, or null if the browser doesn't say (as when the stream is from another origin) */
  wait: number | null;
  download: number | null;
  bytes: number | null;
  failed: boolean;
};

type Timing = Pick<
  PerformanceResourceTiming,
  "name" | "startTime" | "requestStart" | "responseStart" | "responseEnd" | "transferSize" | "encodedBodySize"
> & { responseStatus?: number };

/** Smaller than any chunk of video, so a response this size is an error's text. (Safari doesn't give the status) */
const smallestChunk = 1000;

/** The chunk of video a request was for, or null if it was for something else or came from the browser's cache */
export function readChunk(timing: Timing): Chunk | null {
  // DASH's audio (`_a.webm`) is converted separately, so says nothing about the video
  const match = timing.name.match(/\/scene\/([^/]+)\/stream\.(?:m3u8\/(\d+)\.ts|mpd\/(\d+)_v\.webm)(?:\?|$)/);
  if (!match) return null;
  const { transferSize, encodedBodySize, responseStatus } = timing;
  if (encodedBodySize > 0 && transferSize < encodedBodySize) return null;
  const timed = timing.requestStart > 0 && timing.responseStart > 0;
  return {
    sceneId: match[1],
    index: Number(match[2] ?? match[3]),
    requestedAt: timing.startTime,
    wait: timed ? timing.responseStart - timing.requestStart : null,
    download: timed ? timing.responseEnd - timing.responseStart : null,
    bytes: encodedBodySize || null,
    failed: responseStatus ? responseStatus >= 400 : encodedBodySize > 0 && encodedBodySize < smallestChunk,
  };
}

const listeners = new Set<(chunk: Chunk) => void>();
let observer: PerformanceObserver | null = null;

/** Calls the listener with each chunk once it's arrived. Returns a function to stop */
export function onChunk(listener: (chunk: Chunk) => void): () => void {
  listeners.add(listener);
  if (!observer && typeof PerformanceObserver !== "undefined") {
    observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const chunk = entry instanceof PerformanceResourceTiming ? readChunk(entry) : null;
        if (chunk) for (const each of listeners) each(chunk);
      }
    });
    observer.observe({ type: "resource" });
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size) return;
    observer?.disconnect();
    observer = null;
  };
}

/** Which of the server and the connection is too slow, going by the last few chunks */
export type ChunkVerdict = "server" | "connection" | "both" | "neither" | "unknown";

/** Stash hands chunks out every 200ms, so one that was ready can take that long, and the connection's delay more */
const longWait = 500;

export function judgeChunks(chunks: Chunk[], playbackRate = 1): ChunkVerdict {
  const timed = chunks.filter((chunk) => !chunk.failed && chunk.wait !== null && chunk.download !== null).slice(-3);
  if (timed.length < 2) return "unknown";
  const slowServer = median(timed.map((chunk) => chunk.wait ?? 0)) > longWait;
  const slowConnection = median(timed.map((chunk) => chunk.download ?? 0)) > (chunkSeconds * 1000) / playbackRate;
  if (slowServer && slowConnection) return "both";
  if (slowServer) return "server";
  return slowConnection ? "connection" : "neither";
}
