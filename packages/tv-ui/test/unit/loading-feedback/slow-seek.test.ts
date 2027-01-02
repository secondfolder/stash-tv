import { describe, expect, it, vi } from "vitest";
import { getLighterStream } from "../../../src/features/playback/LoadingFeedback/lighter-stream";
import { isSlowSeek } from "../../../src/features/playback/LoadingFeedback/slow-seek";
import type { VideoSource } from "../../../src/features/playback/ScenePlayer/video.js/source-selector-access";

/** @see docs/video-player.md § "Videos that are slow to seek" */

const { NETWORK_IDLE, NETWORK_LOADING } = HTMLMediaElement;

describe("Whether it's the seeking that's slow", () => {
  const seekingTo = (place: number, loaded: [number, number][], networkState: number = NETWORK_LOADING) => ({
    seeking: true,
    currentTime: place,
    networkState,
    buffered: {
      length: loaded.length,
      start: (i: number) => loaded[i]?.[0] ?? 0,
      end: (i: number) => loaded[i]?.[1] ?? 0,
    },
  });

  // What Firefox on a Mac said of videos that are slow to seek, and of others over slow connections
  it.each<[string, boolean, ReturnType<typeof seekingTo>, number]>([
    ["more keeps arriving, but none of it's for there", true, seekingTo(540, [[0, 0.7]]), 15],
    ["it's all there already", true, seekingTo(540, [[0, 600]], NETWORK_IDLE), 0],
    [
      "what's there is still arriving",
      false,
      seekingTo(540, [
        [0, 0.3],
        [540, 540.3],
      ]),
      15,
    ],
    ["what leads up to there is still arriving", false, seekingTo(540, [[532, 535]]), 15],
    // Firefox reads on to the end of an MKV
    [
      "there's plenty there and more's arriving",
      true,
      seekingTo(1036.5, [
        [0, 87],
        [1033, 1046],
      ]),
      15,
    ],
    ["nothing's arriving", false, seekingTo(540, [[0, 0.7]]), 1],
    ["it's going to the start", false, seekingTo(0.5, [[0, 600]], NETWORK_IDLE), 0],
    ["it's got there", false, { ...seekingTo(540, [[0, 600]], NETWORK_IDLE), seeking: false }, 0],
  ])("when %s: %s", (_, slow, element, arrivals) => {
    expect(isSlowSeek(element, 3900, arrivals)).toBe(false);
    expect(isSlowSeek(element, 4000, arrivals)).toBe(slow);
  });
});

describe("The stream that gets there sooner", () => {
  const source = (format: string, height?: number): VideoSource => ({
    id: `${format}${height}`,
    src: `http://stash/scene/1/${format}`,
    fullStashLabel: height ? `${format} (${height}p)` : format,
    format,
    resolutionName: height ? "Named" : "Original",
    height: height ?? 2160,
    offset: format === "MP4",
  });
  const sources = [
    source("Direct stream"),
    source("MKV"),
    ...["WEBM", "MP4", "HLS"].flatMap((format) => [
      source(format),
      ...[1080, 720, 480, 240].map((height) => source(format, height)),
    ]),
  ];
  const file = (video_codec: string, width: number, height: number, frame_rate: number) => ({
    video_codec,
    width,
    height,
    frame_rate,
  });
  const lighter = (original: ReturnType<typeof file>, failed: string[] = [], from = sources) => {
    const found = getLighterStream(from, new Set(failed), original);
    return found && [found.source.fullStashLabel, found.isQuick];
  };

  it.each([
    ["the sharpest that a weak server keeps up with", file("hevc", 2560, 1440, 30), ["MP4 (1080p)", true]],
    ["a lower one if that's what it takes", file("hevc", 1920, 1080, 60), ["MP4 (720p)", true]],
    ["the same for a portrait video", file("hevc", 1080, 1920, 60), ["MP4 (720p)", true]],
    ["the sharpest, but not surely quick, for 4K", file("hevc", 3840, 2160, 24), ["MP4 (1080p)", false]],
    ["not surely quick for a codec that wasn't timed", file("av1", 2560, 1440, 24), ["MP4 (1080p)", false]],
    ["720p without a frame rate", file("hevc", 2560, 1440, 0), ["MP4 (720p)", false]],
    ["lower if most servers wouldn't keep up", file("hevc", 3840, 1920, 60), ["MP4 (480p)", false]],
    ["no lower than 480p", file("hevc", 7680, 4320, 60), ["MP4 (480p)", false]],
  ])("is %s", (_, original, expected) => {
    expect(lighter(original)).toEqual(expected);
  });

  /** @see docs/video-player.md § "Streams and the screen's size" */
  it("is no sharper than the screen can show", () => {
    vi.stubGlobal("screen", { width: 1366, height: 768 });
    expect(lighter(file("hevc", 2560, 1440, 30))).toEqual(["MP4 (720p)", true]);
    vi.unstubAllGlobals();
  });

  it("is never one that's only repackaged", () => {
    expect(lighter(file("h264", 1280, 720, 30), [], [source("MKV"), source("MP4"), source("MP4", 1440)])).toBeNull();
  });

  it("is HLS if there's no MP4 left to try, but not surely quick", () => {
    const original = file("hevc", 2560, 1440, 30);
    expect(
      lighter(
        original,
        [],
        sources.filter(({ format }) => format !== "MP4"),
      ),
    ).toEqual(["HLS (1080p)", false]);
    expect(lighter(original, ["MP4 (1080p)"])).toEqual(["MP4 (720p)", true]);
  });
});
