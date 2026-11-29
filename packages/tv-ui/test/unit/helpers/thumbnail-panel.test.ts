import { describe, expect, it } from "vitest";
import {
  PANEL_GAP,
  PANEL_PADDING,
  HANDLE_MIN_LENGTH,
  columnsFor,
  contentLength,
  handleLength,
  gridLayout,
  scrollOffsetFor,
  snapLevel,
  stripExtentFor,
  stripLayout,
  tilePosition,
} from "../../../src/helpers/thumbnail-panel";

/** @see docs/thumbnail-panels.md § "Layout" */
describe("columnsFor", () => {
  it("fits one column in a strip one thumbnail wide", () => {
    expect(columnsFor(stripExtentFor(100), 100)).toBe(1);
  });

  it("adds a column once another thumbnail fits, more or less", () => {
    expect(columnsFor(200, 100)).toBe(2);
    expect(columnsFor(330, 100)).toBe(3);
  });

  it("never has fewer than one column", () => {
    expect(columnsFor(0, 100)).toBe(1);
  });
});

/** @see docs/thumbnail-panels.md § "Levels" */
describe("snapLevel", () => {
  it("settles on the nearest level", () => {
    expect(snapLevel(40, 100, 1000)).toBe("closed");
    expect(snapLevel(60, 100, 1000)).toBe("strip");
    expect(snapLevel(540, 100, 1000)).toBe("strip");
    expect(snapLevel(560, 100, 1000)).toBe("grid");
  });
});

describe("tilePosition", () => {
  it("lays a grid out in rows, after the room left for its header", () => {
    const layout = gridLayout(10, 2 * PANEL_PADDING + 3 * 100 + 2 * PANEL_GAP, 3, 0.5, 50);
    expect(layout.tileWidth).toBe(100);
    expect(tilePosition(layout, 4)).toEqual({ x: PANEL_PADDING + 100 + PANEL_GAP, y: 50 + 50 + PANEL_GAP });
  });

  it("lays a strip out along one row", () => {
    const layout = stripLayout(10, 100, 0.5);
    expect(tilePosition(layout, 2)).toEqual({ x: PANEL_PADDING + 2 * (100 + PANEL_GAP), y: PANEL_PADDING });
  });
});

describe("scrollOffsetFor", () => {
  const layout = gridLayout(100, 2 * PANEL_PADDING + 100, 1, 1);

  it("puts the tile's middle where it's asked for in the view", () => {
    const { y } = tilePosition(layout, 10);
    expect(scrollOffsetFor(layout, 10, 200, 400)).toBe(y + 50 - 200);
  });

  it("can't scroll before the start or past the end", () => {
    expect(scrollOffsetFor(layout, 0, 200, 400)).toBe(0);
    expect(scrollOffsetFor(layout, 99, 0, 400)).toBe(contentLength(layout) - 400);
  });
});

/** @see docs/thumbnail-panels.md § "The handle" */
describe("handleLength", () => {
  it("fills the track for one item, and half of it for two", () => {
    expect(handleLength(600, 1)).toBe(600);
    expect(handleLength(600, 2)).toBe(300);
  });

  it("gets shorter as the channel grows, towards its minimum without reaching it", () => {
    const lengths = [4, 16, 256, 100_000].map(count => handleLength(600, count));
    expect(lengths).toEqual([...lengths].sort((a, b) => b - a));
    expect(lengths.at(-1)).toBeGreaterThan(HANDLE_MIN_LENGTH);
    expect(lengths.at(-1)).toBeLessThan(HANDLE_MIN_LENGTH + 40);
  });

  it("is never shorter than its minimum on a short track", () => {
    expect(handleLength(80, 50)).toBe(HANDLE_MIN_LENGTH);
  });
});
