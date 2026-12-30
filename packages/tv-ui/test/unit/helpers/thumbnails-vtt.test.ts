import { afterEach, describe, expect, it, vi } from "vitest";
import {
  everyNthFrame,
  frameIndexAt,
  frameStepFor,
  frameSteps,
  parseThumbnailsVtt,
  loadSpriteFrames,
  spriteSize,
} from "../../../src/features/playback/thumbnails-vtt";

const vtt = `WEBVTT

00:00:00.000 --> 00:00:18.150
abc_sprite.jpg#xywh=0,0,160,90

00:00:18.150 --> 00:00:36.300
abc_sprite.jpg#xywh=160,0,160,90

01:00:00.000 --> 01:00:18.150
abc_sprite.jpg#xywh=0,90,160,90
`;

/** @see docs/thumbnail-panels.md § "Timeline frames" */
describe("parseThumbnailsVtt", () => {
  it("gives each cue's times and part of the sprite, resolving the sprite against the VTT's URL", () => {
    const frames = parseThumbnailsVtt(vtt, "http://stash:9999/scene/abc_thumbs.vtt?apikey=1");
    expect(frames).toEqual([
      { start: 0, end: 18.15, image: "http://stash:9999/scene/abc_sprite.jpg", x: 0, y: 0, width: 160, height: 90 },
      {
        start: 18.15,
        end: 36.3,
        image: "http://stash:9999/scene/abc_sprite.jpg",
        x: 160,
        y: 0,
        width: 160,
        height: 90,
      },
      {
        start: 3600,
        end: 3618.15,
        image: "http://stash:9999/scene/abc_sprite.jpg",
        x: 0,
        y: 90,
        width: 160,
        height: 90,
      },
    ]);
  });

  it("gives nothing for a file that isn't a thumbnails VTT", () => {
    expect(parseThumbnailsVtt("<html>Not found</html>", "http://stash/x.vtt")).toEqual([]);
  });

  it("reads timestamps without hours", () => {
    expect(
      parseThumbnailsVtt("WEBVTT\n\n00:05.000 --> 00:10.000\ns.jpg#xywh=0,0,1,1\n", "http://stash/x.vtt")[0],
    ).toMatchObject({ start: 5, end: 10 });
  });
});

describe("spriteSize", () => {
  it("is as big as the frames reach", () => {
    expect(spriteSize(parseThumbnailsVtt(vtt, "http://stash/x.vtt"))).toEqual({ width: 320, height: 180 });
  });
});

describe("frameIndexAt", () => {
  it("is the frame starting at or before the time", () => {
    const frames = parseThumbnailsVtt(vtt, "http://stash/x.vtt");
    expect(frameIndexAt(frames, 20)).toBe(1);
    expect(frameIndexAt(frames, 0)).toBe(0);
  });
});

/** @see docs/thumbnail-panels.md § "Timeline frames" */
describe("frameSteps", () => {
  it("only has steps showing a different number of frames, the smallest for each", () => {
    // Every ninth and every tenth of 81 frames are 9 either way
    expect(frameSteps(81, 10)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    // Of 12: 12, 6, 4, 3 (every fourth or fifth), 2 (every sixth up to every tenth)
    expect(frameSteps(12, 10)).toEqual([1, 2, 3, 4, 6]);
  });

  it("is only every frame with one or none", () => {
    expect(frameSteps(1, 10)).toEqual([1]);
    expect(frameSteps(0, 10)).toEqual([1]);
  });
});

describe("frameStepFor", () => {
  it("is the step showing as many frames as the one saved", () => {
    expect(frameStepFor(frameSteps(81, 10), 81, 10)).toBe(9);
    expect(frameStepFor(frameSteps(12, 10), 12, 5)).toBe(4);
    expect(frameStepFor(frameSteps(12, 10), 12, 2)).toBe(2);
  });
});

describe("everyNthFrame", () => {
  const frames = [0, 1, 2, 3, 4].map((start) => ({
    start,
    end: start + 1,
    image: "sprite.jpg",
    x: start * 10,
    y: 0,
    width: 10,
    height: 10,
  }));

  it("keeps every step'th frame, each lasting until the last one it skips ends", () => {
    expect(everyNthFrame(frames, 2).map((frame) => [frame.start, frame.end, frame.x])).toEqual([
      [0, 2, 0],
      [2, 4, 20],
      [4, 5, 40],
    ]);
  });

  it("keeps them all with a step of one", () => {
    expect(everyNthFrame(frames, 1)).toEqual(frames);
  });
});

/** @see docs/thumbnail-panels.md § "Timeline frames" */
describe("loadSpriteFrames", () => {
  afterEach(() => vi.unstubAllGlobals());
  const answers = (...responses: Response[]) => {
    const fetch = vi.fn(async () => responses.shift() ?? new Response(vtt));
    vi.stubGlobal("fetch", fetch);
    return fetch;
  };

  it("asks again after a server error", async () => {
    answers(new Response("", { status: 500 }));

    expect(await loadSpriteFrames("http://stash/busy.vtt")).toEqual([]);
    expect(await loadSpriteFrames("http://stash/busy.vtt")).not.toEqual([]);
  });

  it("asks once for a scene without a sprite, which Stash answers with a 404", async () => {
    const fetch = answers(new Response("", { status: 404 }));

    await loadSpriteFrames("http://stash/none.vtt");

    expect(await loadSpriteFrames("http://stash/none.vtt")).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
