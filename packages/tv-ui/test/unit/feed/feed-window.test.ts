import { describe, expect, it } from "vitest";
import { feedWindow, nearWindowEdge } from "../../../src/features/feed/feed-window";

/** @see docs/media-loading.md § "The feed's window" */
describe("feedWindow", () => {
  it("lays out the whole feed when it fits", () => {
    expect(feedWindow(30, 25, 100)).toEqual({ start: 0, end: 30 });
  });

  it("centres a window on the position in a bigger feed", () => {
    expect(feedWindow(1000, 500, 100)).toEqual({ start: 450, end: 550 });
  });

  it("keeps the window within the feed at either end", () => {
    expect(feedWindow(1000, 10, 100)).toEqual({ start: 0, end: 100 });
    expect(feedWindow(1000, 995, 100)).toEqual({ start: 900, end: 1000 });
  });
});

describe("nearWindowEdge", () => {
  it("is near an edge with more of the feed beyond it", () => {
    expect(nearWindowEdge({ start: 100, end: 200 }, 1000, 105, 10)).toBe(true);
    expect(nearWindowEdge({ start: 100, end: 200 }, 1000, 195, 10)).toBe(true);
  });

  it("isn't near an edge that's the end of the feed", () => {
    expect(nearWindowEdge({ start: 0, end: 100 }, 100, 2, 10)).toBe(false);
    expect(nearWindowEdge({ start: 0, end: 100 }, 100, 98, 10)).toBe(false);
  });
});
