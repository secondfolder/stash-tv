import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getConversionReason,
  getStreamWork,
  isHeavyToConvert,
} from "../../../src/features/playback/LoadingFeedback/stream-work";
import { judgeChunks, readChunk, type Chunk } from "../../../src/features/playback/LoadingFeedback/chunk-timings";
import {
  forgetConnectionSpeed,
  judgeConnection,
  noteConnectionSpeed,
} from "../../../src/features/playback/LoadingFeedback/connection-speed";
import { findFailureCause, type Failure } from "../../../src/features/playback/LoadingFeedback/failure-cause";
import { getLowerQuality } from "../../../src/features/playback/LoadingFeedback/lower-quality";
import type { VideoSource } from "../../../src/features/playback/ScenePlayer/video.js/source-selector-access";
import { getFileExtension } from "../../../src/shared/helpers/getFileExtension";

const source = (format: string, height?: number, fields: Partial<VideoSource> = {}): VideoSource => ({
  id: `${format} ${height}`,
  src: `http://stash/scene/1/${format}`,
  fullStashLabel: height ? `${format} (${height}p)` : format,
  format,
  resolutionName: height ? "Named" : "Original",
  height: height ?? 1080,
  ...fields,
});

/** @see docs/video-player.md § "What Stash does to each stream" */
describe("What Stash does to a stream", () => {
  const h264 = { video_codec: "h264", width: 1920, height: 1080 };

  it.each([
    [source("Direct stream"), h264, "none"],
    [source("MKV"), { ...h264, video_codec: "hevc" }, "repackage"],
    [source("MP4"), h264, "repackage"],
    [source("MP4"), { ...h264, video_codec: "hevc" }, "re-encode"],
    [source("WEBM"), h264, "re-encode"],
    [source("WEBM"), { ...h264, video_codec: "vp9" }, "repackage"],
    [source("HLS"), h264, "re-encode"],
    [source("DASH"), { ...h264, video_codec: "vp9" }, "re-encode"],
    [source("MP4"), undefined, "re-encode"],
  ] as const)("%#: %o", (stream, file, work) => {
    expect(getStreamWork(stream, file)).toBe(work);
  });

  it("re-encodes for a named size, even the video's own, unless its longer side is within it", () => {
    expect(getStreamWork(source("MP4", 1080), h264)).toBe("re-encode");
    expect(getStreamWork(source("MP4", 2160), h264)).toBe("repackage");
    expect(getStreamWork(source("MP4", 2160), { ...h264, width: 2560, height: 1440 })).toBe("re-encode");
  });

  it("calls 4K heavy to convert, but not 1080p at 60fps", () => {
    expect(isHeavyToConvert({ width: 3840, height: 2160, frame_rate: 23.976 })).toBe(true);
    expect(isHeavyToConvert({ width: 1920, height: 1080, frame_rate: 60 })).toBe(false);
  });

  it.each([
    [{ path: "/a/b.wmv", video_codec: "wmv3", audio_codec: "wmav2" }, /^WMV videos usually/],
    [{ path: "/a/b.mp4", video_codec: "hevc", audio_codec: "aac" }, /^HEVC videos/],
    [{ path: "/a/b.mp4", video_codec: "h264", audio_codec: "ac3" }, /^The sound/],
  ])("gives a reason for converting %o", (file, reason) => {
    expect(getConversionReason(file)).toMatch(reason);
  });

  it("gives no reason when the file's details don't suggest one", () => {
    expect(getConversionReason({ path: "/a/b.mp4", video_codec: "h264", audio_codec: "aac" })).toBeNull();
  });

  it.each([
    ["/videos/clip.mp4", "mp4"],
    ["/videos/a.name.with.dots.mkv", "mkv"],
    ["C:\\Videos\\clip.wmv", "wmv"],
    ["/videos.old/clip", null],
    ["/videos/.hidden", null],
  ])("reads the extension of %s", (path, extension) => {
    expect(getFileExtension(path)).toBe(extension);
  });
});

/** @see docs/video-player.md § "Chunk timings" */
describe("Chunk timings", () => {
  const timing = {
    name: "http://stash/scene/12/stream.m3u8/7.ts?resolution=LOW",
    startTime: 90,
    requestStart: 100,
    responseStart: 1000,
    responseEnd: 1010,
    transferSize: 43_300,
    encodedBodySize: 43_000,
  };

  it("reads how long a chunk took to start and to arrive", () => {
    expect(readChunk(timing)).toEqual({
      sceneId: "12",
      index: 7,
      requestedAt: 90,
      wait: 900,
      download: 10,
      bytes: 43_000,
      failed: false,
    });
    expect(readChunk({ ...timing, name: "/scene/12/stream.mpd/3_v.webm" })?.index).toBe(3);
  });

  it.each([
    ["DASH's sound", { name: "http://stash/scene/12/stream.mpd/3_a.webm" }],
    ["the playlist", { name: "http://stash/scene/12/stream.m3u8" }],
    ["one from the cache", { transferSize: 0 }],
    ["one the server said hadn't changed", { transferSize: 300 }],
  ])("leaves out %s", (_, changes) => {
    expect(readChunk({ ...timing, ...changes })).toBeNull();
  });

  it("doesn't take times the browser hides for no wait", () => {
    const hidden = { requestStart: 0, responseStart: 0, transferSize: 0, encodedBodySize: 0 };
    expect(readChunk({ ...timing, ...hidden })).toMatchObject({ wait: null, download: null, failed: false });
  });

  it("knows a failure by its status, or its size where the browser doesn't give that", () => {
    expect(readChunk({ ...timing, responseStatus: 500 })?.failed).toBe(true);
    expect(readChunk({ ...timing, transferSize: 366, encodedBodySize: 66 })?.failed).toBe(true);
    expect(readChunk({ ...timing, transferSize: 366, encodedBodySize: 66, responseStatus: 200 })?.failed).toBe(false);
  });

  const chunk = (wait: number | null, download: number | null, failed = false): Chunk => ({
    sceneId: "1",
    index: 0,
    requestedAt: 0,
    wait,
    download,
    bytes: 1000,
    failed,
  });

  it.each([
    ["server", [chunk(900, 1), chunk(900, 1)]],
    ["connection", [chunk(50, 2500), chunk(50, 2500)]],
    ["both", [chunk(900, 2500), chunk(900, 2500)]],
    // Stash hands them out every 200ms, so a short wait doesn't show it was converting
    ["neither", [chunk(210, 700), chunk(210, 700)]],
    ["unknown", [chunk(900, 1)]],
    ["unknown", [chunk(900, 1), chunk(15_000, 1, true)]],
    ["unknown", [chunk(null, null), chunk(null, null)]],
    // Only the last few count
    ["neither", [chunk(900, 1), chunk(900, 1), chunk(20, 1), chunk(20, 1), chunk(20, 1)]],
  ] as const)("finds %s slow", (verdict, chunks) => {
    expect(judgeChunks([...chunks])).toBe(verdict);
  });

  it("needs chunks to arrive sooner when the video plays faster", () => {
    expect(judgeChunks([chunk(50, 1500), chunk(50, 1500)], 1)).toBe("neither");
    expect(judgeChunks([chunk(50, 1500), chunk(50, 1500)], 2)).toBe("connection");
  });
});

/** @see docs/video-player.md § "How fast the connection is" */
describe("How fast the connection is", () => {
  beforeEach(forgetConnectionSpeed);

  it("isn't known until it's been noted", () => {
    expect(judgeConnection(5_000_000)).toBe("unknown");
  });

  it("only rules the connection out by a speed that may have been faster", () => {
    noteConnectionSpeed({ bitsPerSecond: 10, atLeast: true });
    expect(judgeConnection(5)).toBe("fast-enough");
    expect(judgeConnection(20)).toBe("unknown");
  });

  it("is slow once a video's been held up by it", () => {
    noteConnectionSpeed({ bitsPerSecond: 10, atLeast: false });
    expect(judgeConnection(20)).toBe("slow");
    expect(judgeConnection(10)).toBe("fast-enough");
  });

  it("keeps the fastest it's gone, until it's seen to be slower", () => {
    noteConnectionSpeed({ bitsPerSecond: 10, atLeast: true });
    noteConnectionSpeed({ bitsPerSecond: 5, atLeast: true });
    expect(judgeConnection(10)).toBe("fast-enough");
    noteConnectionSpeed({ bitsPerSecond: 5, atLeast: false });
    expect(judgeConnection(10)).toBe("slow");
  });

  it("is forgotten after 5 minutes", () => {
    noteConnectionSpeed({ bitsPerSecond: 10, atLeast: true }, 0);
    expect(judgeConnection(5, 300_000)).toBe("fast-enough");
    expect(judgeConnection(5, 300_001)).toBe("unknown");
  });
});

/** @see docs/video-player.md § "When a video fails" */
describe("Why a video failed", () => {
  const failure: Failure = {
    errorCode: 4,
    directUrl: "http://stash/scene/1/stream",
    manifestUrl: null,
    picked: false,
    isPreview: false,
  };
  /** Has Stash answer requests for the file, and for a playlist */
  const answer = (direct: Response | Error, manifest?: Response) => {
    const fetch = vi.fn(async (url: string) => {
      const response = url.endsWith("/stream") ? direct : manifest;
      if (response instanceof Response) return response;
      throw response;
    });
    vi.stubGlobal("fetch", fetch);
    return fetch;
  };
  const manifestUrl = "http://stash/scene/1/stream.m3u8";
  const ok = () => new Response("x", { status: 206 });

  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["missing-file", new Response("", { status: 404 })],
    ["refused", new Response("", { status: 401 })],
    ["refused", new Response("", { status: 403 })],
    ["unreachable", new TypeError("Failed to fetch")],
    ["unplayable", ok()],
  ] as const)("%s, by whether Stash sends the file", async (cause, direct) => {
    answer(direct);
    expect(await findFailureCause(failure)).toBe(cause);
  });

  it.each([
    ["no-cache-folder", 503, "cannot live transcode with HLS because cache dir is unset"],
    ["not-converting", 503, "Live transcoding disabled"],
    ["conversion-failed", 500, "ffprobe failed"],
    ["unplayable", 200, "#EXTM3U"],
  ] as const)("%s, by the playlist", async (cause, status, body) => {
    answer(ok(), new Response(body, { status }));
    expect(await findFailureCause({ ...failure, manifestUrl })).toBe(cause);
  });

  it("knows a chunk that timed out from one that couldn't be converted", async () => {
    answer(ok());
    const chunks = { ...failure, errorCode: null, manifestUrl };
    expect(await findFailureCause({ ...chunks, chunksTimedOut: true })).toBe("conversion-timed-out");
    expect(await findFailureCause({ ...chunks, chunksTimedOut: false })).toBe("conversion-failed");
  });

  it("tells a network error, and a stream the user picked, from one that won't play", async () => {
    answer(ok());
    expect(await findFailureCause({ ...failure, errorCode: 2 })).toBe("stopped-loading");
    expect(await findFailureCause({ ...failure, picked: true })).toBe("picked-stream");
  });

  it("asks nothing about a preview, whose scene's file may be fine", async () => {
    const fetch = answer(ok());
    expect(await findFailureCause({ ...failure, isPreview: true })).toBe("preview");
    expect(fetch).not.toHaveBeenCalled();
  });
});

/** @see docs/video-player.md § "The buttons" */
describe("The lower quality offered", () => {
  const file = { width: 1920, height: 1080 };
  const sources = [
    source("Direct stream"),
    source("MP4"),
    ...[1080, 720, 480].flatMap((h) => [source("MP4", h), source("HLS", h)]),
  ];
  const lowerThan = (playing: VideoSource, failed: string[] = [], from = sources) =>
    getLowerQuality(playing, from, new Set(failed), file)?.fullStashLabel;

  it("is the next size down, in HLS", () => {
    expect(lowerThan(source("Direct stream"))).toBe("HLS (720p)");
    expect(lowerThan(source("MP4", 720))).toBe("HLS (480p)");
  });

  it("is another format if HLS wouldn't play or isn't offered", () => {
    expect(lowerThan(source("MP4"), ["HLS (720p)"])).toBe("MP4 (720p)");
    expect(
      lowerThan(
        source("MP4"),
        [],
        sources.filter(({ format }) => format !== "HLS"),
      ),
    ).toBe("MP4 (720p)");
  });

  it("is none at the lowest", () => {
    expect(lowerThan(source("HLS", 480))).toBeUndefined();
  });
});
