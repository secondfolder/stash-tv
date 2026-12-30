import { describe, it, expect } from "vitest";
import {
  getVideoZoomOptions,
  nextVideoZoomLevel,
  resolveVideoZoomLevel,
} from "../../../src/features/playback/video-zoom";
import type { VideoZoomLevel } from "../../../src/config/video-zoom-levels";

/**
 * Which zoom levels a video offers in a slide, and which it uses when the saved one isn't offered.
 *
 * @see docs/video-player.md § "Zoom"
 */

const portraitPhone = { width: 400, height: 800 };

function availableLevels(...args: Parameters<typeof getVideoZoomOptions>) {
  return getVideoZoomOptions(...args)
    .filter((option) => option.available)
    .map((option) => option.level);
}

describe("getVideoZoomOptions", () => {
  it("offers every level for a small landscape video on a portrait screen", () => {
    // Fits at 400/640 = 0.625 CSS px per video px; actual size on a 3x screen is 0.33
    const levels = availableLevels({ video: { width: 640, height: 360 }, frame: portraitPhone, devicePixelRatio: 3 });

    expect(levels).toEqual([1, 2, 3, 4, 5]);
  });

  it("doesn't offer actual size when it isn't noticeably smaller than fitting", () => {
    // Fits at 0.625; actual size on a 1.7x screen is 0.59, 94% of fitting
    const levels = availableLevels({ video: { width: 640, height: 360 }, frame: portraitPhone, devicePixelRatio: 1.7 });

    expect(levels).toEqual([3, 4, 5]);
  });

  it("offers actual size without the level between it and fitting when they're close", () => {
    // Fits at 0.625; actual size on a 2x screen is 0.5, 80% of fitting
    const levels = availableLevels({ video: { width: 640, height: 360 }, frame: portraitPhone, devicePixelRatio: 2 });

    expect(levels).toEqual([1, 3, 4, 5]);
  });

  it("doesn't offer actual size when the video is bigger than the screen", () => {
    const levels = availableLevels({ video: { width: 3840, height: 2160 }, frame: portraitPhone, devicePixelRatio: 3 });

    expect(levels).toEqual([3, 4, 5]);
  });

  it("offers only covering when the video is the screen's shape", () => {
    const levels = availableLevels({ video: { width: 1080, height: 2160 }, frame: portraitPhone, devicePixelRatio: 2 });

    expect(levels).toEqual([5]);
  });

  it("offers fitting without the level between it and covering when they're close", () => {
    // A 9:16 video on a 1:2 screen: covering is only 1.125 times fitting
    const levels = availableLevels({ video: { width: 1080, height: 1920 }, frame: portraitPhone, devicePixelRatio: 2 });

    expect(levels).toEqual([3, 5]);
  });

  it("scales the video relative to fitting it", () => {
    const options = getVideoZoomOptions({
      video: { width: 640, height: 360 },
      frame: portraitPhone,
      devicePixelRatio: 3,
    });
    const scale = (level: VideoZoomLevel) => options.find((option) => option.level === level)?.scale;

    expect(scale(3)).toBe(1);
    // Covering 800 px tall at 360 video px: 800/360 over fitting's 400/640
    expect(scale(5)).toBeCloseTo(800 / 360 / (400 / 640));
    expect(scale(4)).toBeCloseTo(Math.sqrt(800 / 360 / (400 / 640)));
    expect(scale(1)).toBeCloseTo(1 / 3 / (400 / 640));
  });
});

describe("resolveVideoZoomLevel", () => {
  it("uses the saved level when the video offers it", () => {
    const options = getVideoZoomOptions({
      video: { width: 640, height: 360 },
      frame: portraitPhone,
      devicePixelRatio: 3,
    });

    expect(resolveVideoZoomLevel(options, 2)).toBe(2);
  });

  it("uses fitting for actual size when the video's bigger than the screen", () => {
    const options = getVideoZoomOptions({
      video: { width: 3840, height: 2160 },
      frame: portraitPhone,
      devicePixelRatio: 3,
    });

    expect(resolveVideoZoomLevel(options, 1)).toBe(3);
    expect(resolveVideoZoomLevel(options, 2)).toBe(3);
  });

  it("uses the nearest size when the saved level isn't offered", () => {
    // Fitting and covering are close, so fitting (and the level between) are nearest to covering
    const options = getVideoZoomOptions({
      video: { width: 1080, height: 2100 },
      frame: portraitPhone,
      devicePixelRatio: 2,
    });

    expect(resolveVideoZoomLevel(options, 3)).toBe(5);
    expect(resolveVideoZoomLevel(options, 4)).toBe(5);
  });

  it("uses fitting for the level below it when actual size is too close to fitting to be offered", () => {
    // Actual size (0.59) is 94% of fitting (0.625), so neither it nor the level between are offered
    const options = getVideoZoomOptions({
      video: { width: 640, height: 360 },
      frame: portraitPhone,
      devicePixelRatio: 1.7,
    });

    expect(resolveVideoZoomLevel(options, 2)).toBe(3);
  });
});

describe("nextVideoZoomLevel", () => {
  it("goes to the next level the video offers, skipping those it doesn't", () => {
    const options = getVideoZoomOptions({
      video: { width: 3840, height: 2160 },
      frame: portraitPhone,
      devicePixelRatio: 3,
    });

    expect(nextVideoZoomLevel(options, 3)).toBe(4);
  });

  it("goes back to the smallest level after the largest", () => {
    const options = getVideoZoomOptions({
      video: { width: 3840, height: 2160 },
      frame: portraitPhone,
      devicePixelRatio: 3,
    });

    expect(nextVideoZoomLevel(options, 5)).toBe(3);
  });
});
