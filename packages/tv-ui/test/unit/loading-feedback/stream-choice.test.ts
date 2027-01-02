import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VideoJsPlayer } from "video.js";
import { getSharpestUseful } from "../../../src/features/playback/screen-size";
import { skipUnplayableOriginal } from "../../../src/features/playback/skip-unplayable-original";
import { orderStreamsForScreen } from "../../../src/features/playback/stream-order";

afterEach(() => vi.unstubAllGlobals());

/** @see docs/video-player.md § "Streams and the screen's size" */
describe("The sharpest stream that's useful on a screen", () => {
  const sizes = [2160, 1440, 1080, 720, 480, 240];
  const landscape = { width: 3840, height: 2160 };
  const portrait = { width: 2160, height: 3840 };

  it.each([
    ["a 4K screen", { width: 3840, height: 2160 }, landscape, 2160],
    ["a 1080p screen", { width: 1920, height: 1080 }, landscape, 1080],
    ["a 1366×768 screen, which 720p nearly fills", { width: 1366, height: 768 }, landscape, 720],
    ["a phone, which can be turned", { width: 750, height: 1334 }, landscape, 720],
    ["a portrait video", { width: 750, height: 1334 }, portrait, 720],
    ["a wide video, which doesn't fill the height", { width: 1920, height: 1080 }, { width: 3840, height: 1600 }, 720],
    ["a screen bigger than any", { width: 7680, height: 4320 }, landscape, Infinity],
    ["an unknown screen", null, landscape, Infinity],
  ])("is right for %s", (_, screen, file, expected) => {
    expect(getSharpestUseful(sizes, file, screen)).toBe(expected);
  });

  it("goes by the screen's own pixels, and not by the page being zoomed out", () => {
    vi.stubGlobal("screen", { width: 375, height: 667 });
    vi.stubGlobal("devicePixelRatio", 2);
    expect(getSharpestUseful(sizes, landscape)).toBe(720);
    vi.stubGlobal("screen", { width: 1920, height: 1080 });
    vi.stubGlobal("devicePixelRatio", 0.5);
    expect(getSharpestUseful(sizes, landscape)).toBe(1080);
  });
});

/** @see docs/video-player.md § "Streams and the screen's size" */
describe("The order streams are tried in", () => {
  const labels = ["Direct stream", "MP4", "MP4 Full HD (1080p)", "MP4 HD (720p)", "HLS", "HLS HD (720p)"];
  const order = (video_codec: string) =>
    orderStreamsForScreen(
      labels.map((label) => ({ src: `http://stash/${label}`, label })),
      { width: 3840, height: 2160, video_codec },
    ).map(({ label }) => label);

  it("leaves what's sharper than the screen until last in each format, if it's re-encoded", () => {
    vi.stubGlobal("screen", { width: 1280, height: 720 });
    expect(order("hevc")).toEqual([
      "Direct stream",
      "MP4 HD (720p)",
      "MP4",
      "MP4 Full HD (1080p)",
      "HLS HD (720p)",
      "HLS",
    ]);
    // H.264 is only repackaged for an MP4 of the same size
    expect(order("h264").slice(0, 3)).toEqual(["Direct stream", "MP4", "MP4 HD (720p)"]);
  });

  it("is Stash's own if the screen can show it all", () => {
    vi.stubGlobal("screen", { width: 3840, height: 2160 });
    expect(order("hevc")).toEqual(labels);
  });
});

/** @see docs/video-player.md § "Originals that Safari can't play" */
describe("An original that Safari can't play", () => {
  const load = async (path: string, src = "http://stash/scene/1/stream") => {
    const listeners = new Map<string, () => unknown>();
    const error = vi.fn();
    const player = {
      on: (event: string, listener: () => unknown) => listeners.set(event, listener),
      currentSrc: () => src,
      isDisposed: () => false,
      error,
    } as unknown as VideoJsPlayer;
    skipUnplayableOriginal(player, () => path);
    await listeners.get("loadstart")?.();
    return error;
  };
  const sendAs = (type: string, status = 206) => {
    const ask = vi.fn(async () => new Response("x", { status, headers: { "content-type": type } }));
    vi.stubGlobal("fetch", ask);
    return ask;
  };

  beforeEach(() => {
    vi.stubGlobal("WebKitPlaybackTargetAvailabilityEvent", class {});
    vi.spyOn(HTMLMediaElement.prototype, "canPlayType").mockImplementation((type) =>
      type === "video/x-matroska" ? "" : "maybe",
    );
  });

  it("is failed at once, so the next stream's tried", async () => {
    sendAs("video/x-matroska");
    expect(await load("/videos/clip.MKV")).toHaveBeenCalledWith(4);
  });

  it("is left alone if Stash sends an MP4 it made from it, or doesn't say", async () => {
    sendAs("video/mp4");
    expect(await load("/videos/clip.mkv")).not.toHaveBeenCalled();
    sendAs("text/plain", 404);
    expect(await load("/videos/clip.mkv")).not.toHaveBeenCalled();
    vi.stubGlobal("fetch", async () => Promise.reject(new TypeError()));
    expect(await load("/videos/clip.mkv")).not.toHaveBeenCalled();
  });

  it("isn't asked about for a type it can play, another stream, a preview, or in another browser", async () => {
    const ask = sendAs("video/x-matroska");
    await load("/videos/clip.mp4");
    await load("/videos/clip.avi");
    await load("/videos/clip.mkv", "http://stash/scene/1/stream.m3u8?resolution=ORIGINAL");
    await load("/videos/clip.mkv", "http://stash/scene/1/preview");
    vi.unstubAllGlobals();
    vi.stubGlobal("fetch", ask);
    await load("/videos/clip.mkv");
    expect(ask).not.toHaveBeenCalled();
  });
});
