import { describe, expect, it } from "vitest";
import { frameIndexAt, parseThumbnailsVtt, spriteSize } from "../../../src/helpers/thumbnails-vtt";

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
      { start: 18.15, end: 36.3, image: "http://stash:9999/scene/abc_sprite.jpg", x: 160, y: 0, width: 160, height: 90 },
      { start: 3600, end: 3618.15, image: "http://stash:9999/scene/abc_sprite.jpg", x: 0, y: 90, width: 160, height: 90 },
    ]);
  });

  it("gives nothing for a file that isn't a thumbnails VTT", () => {
    expect(parseThumbnailsVtt("<html>Not found</html>", "http://stash/x.vtt")).toEqual([]);
  });

  it("reads timestamps without hours", () => {
    expect(parseThumbnailsVtt("WEBVTT\n\n00:05.000 --> 00:10.000\ns.jpg#xywh=0,0,1,1\n", "http://stash/x.vtt")[0]).toMatchObject({ start: 5, end: 10 });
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
