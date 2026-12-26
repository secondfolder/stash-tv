/**
 * Which jumps and skim rates a video offers, by how long it is, and where the ones that aren't a length of time go.
 *
 * @see docs/video-player.md § "Jumps and skim rates"
 */

import { describe, expect, it } from "vitest";
import { frameJumpTime, jumpOptions, markerToJumpTo, skimRates } from "../../../src/helpers/jump-options";

const labels = (duration: number, hasMarkers = false) => jumpOptions(duration, { hasMarkers }).map(({ label }) => label);

describe("jumpOptions", () => {
  it.each([
    ["10 seconds", 10, ["5s", "1 frame"]],
    ["45 seconds", 45, ["10s", "5s", "1 frame"]],
    ["3 minutes", 180, ["30s", "10s", "5s", "1 frame"]],
    ["10 minutes", 600, ["20%", "1m", "30s", "5s", "1 frame"]],
    ["30 minutes", 1800, ["20%", "10%", "1m", "30s", "5s", "1 frame"]],
    ["2 hours", 7200, ["20%", "10%", "5%", "1m", "30s", "5s", "1 frame"]],
    ["4 hours", 14400, ["20%", "10%", "5%", "1%", "1m", "30s", "5s", "1 frame"]],
  ])("offers a video of %s only jumps that suit its length, biggest first", (_, duration, expected) => {
    expect(labels(duration)).toEqual(expected);
  });

  it("offers a marker only for a video with markers", () => {
    expect(labels(10, true)).toEqual(["5s", "1 frame", "Marker"]);
  });
});

describe("skimRates", () => {
  it("offers only rates the video lasts at least 2 seconds at", () => {
    expect(skimRates(2)).toEqual([]);
    expect(skimRates(12)).toEqual([4, 2, 1.5]);
    expect(skimRates(59)).toEqual([10, 4, 2, 1.5]);
    expect(skimRates(60)).toEqual([30, 10, 4, 2, 1.5]);
  });
});

describe("frameJumpTime", () => {
  it("goes to the middle of the next or previous frame", () => {
    expect(frameJumpTime(1, 25, "forwards")).toBeCloseTo(1.06);
    expect(frameJumpTime(1, 25, "backwards")).toBeCloseTo(0.98);
  });

  it("goes one frame at a time when repeated", () => {
    const frames = [0, 1, 2, 3].reduce<number[]>((times) => [...times, frameJumpTime(times.at(-1) ?? 0, 30, "forwards")], []);
    expect(frames.map((time) => Math.floor(time * 30))).toEqual([1, 2, 3, 4]);
  });

  it("stops at the start", () => {
    expect(frameJumpTime(0.01, 25, "backwards")).toBe(0);
  });
});

describe("markerToJumpTo", () => {
  const markers = [30, 10, 20].map((seconds) => ({ seconds, end_seconds: null }));

  it("goes to the next marker, or none past the last", () => {
    expect(markerToJumpTo(markers, 10, "forwards")?.seconds).toBe(20);
    expect(markerToJumpTo(markers, 30, "forwards")).toBeNull();
  });

  it("goes back to the marker that's playing, or soon after its start to the one before", () => {
    expect(markerToJumpTo(markers, 25, "backwards")?.seconds).toBe(20);
    expect(markerToJumpTo(markers, 21, "backwards")?.seconds).toBe(10);
    expect(markerToJumpTo(markers, 11, "backwards")).toBeNull();
  });
});
