import { afterEach, describe, expect, it, vi } from "vitest";
import { choosePlaybackEnd, choosePlaybackStart } from "../../../src/features/playback/playback-range";
import { markerMediaItem, sceneMediaItem } from "../support/mediaItems";

/**
 * Which part of its video a slide plays, by the start and end position settings.
 *
 * @see docs/video-player.md § "The part of a video played"
 */

const marker = markerMediaItem({ seconds: 30, scene: {} });
const scene = (fields = {}) => sceneMediaItem({ resume_time: 42, ...fields });

/** Have every random choice be this far through what it could be */
const randomly = (fraction: number) => vi.spyOn(Math, "random").mockReturnValue(fraction);

afterEach(() => vi.restoreAllMocks());

describe("choosePlaybackStart", () => {
  it("carries on from where a scene was last left", () => {
    expect(choosePlaybackStart(scene(), { startPosition: "resume", duration: 100 })).toBe(42);
  });

  it("starts at the beginning when set to", () => {
    expect(choosePlaybackStart(scene(), { startPosition: "beginning", duration: 100 })).toBe(0);
  });

  it("always starts a marker at its start", () => {
    expect(choosePlaybackStart(marker, { startPosition: "random", duration: 20 })).toBe(0);
  });

  it("starts at one of the scene's markers at random", () => {
    randomly(0.5);
    const scene_markers = [{ seconds: 5 }, { seconds: 15 }, { seconds: 25 }];
    expect(choosePlaybackStart(scene({ scene_markers }), { startPosition: "random", duration: 100 })).toBe(15);
  });

  it.each([
    [0, 5],
    [0.9999, 94],
  ])("starts a scene without markers anywhere but its very start or end (%d through)", (fraction, start) => {
    randomly(fraction);
    expect(choosePlaybackStart(scene(), { startPosition: "random", duration: 100 })).toBe(start);
  });
});

describe("choosePlaybackEnd", () => {
  const settings = {
    start: 10,
    duration: 100,
    looping: false,
    endPosition: "fixed-length",
    playLength: 30,
    minPlayLength: 20,
    maxPlayLength: 40,
    scenePreviewOnly: false,
  } as const;

  it("ends a fixed length after the start", () => {
    expect(choosePlaybackEnd(scene(), settings)).toBe(40);
  });

  it("ends no later than the video does", () => {
    expect(choosePlaybackEnd(scene(), { ...settings, start: 90 })).toBe(100);
  });

  it.each([
    [0, 30],
    [0.9999, 50],
  ])("ends after a random length between the least and most set (%d through)", (fraction, end) => {
    randomly(fraction);
    expect(choosePlaybackEnd(scene(), { ...settings, endPosition: "random-length" })).toBe(end);
  });

  it("plays what's left when that's shorter than the least set", () => {
    randomly(0.5);
    expect(choosePlaybackEnd(scene(), { ...settings, start: 95, endPosition: "random-length" })).toBe(100);
  });

  it("only gives the video's own end when it loops", () => {
    expect(choosePlaybackEnd(scene(), { ...settings, endPosition: "video-end" })).toBeUndefined();
    expect(choosePlaybackEnd(scene(), { ...settings, endPosition: "video-end", looping: true })).toBe(100);
  });

  it("leaves markers and previews to play to their ends", () => {
    expect(choosePlaybackEnd(marker, settings)).toBeUndefined();
    expect(choosePlaybackEnd(scene(), { ...settings, scenePreviewOnly: true })).toBeUndefined();
  });
});
