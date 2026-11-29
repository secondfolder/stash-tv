import { describe, expect, it } from "vitest";
import {
  PANEL_GAP,
  PANEL_PADDING,
  HANDLE_MIN_LENGTH,
  acrossFor,
  columnsFor,
  contentLength,
  handleLength,
  gridLayout,
  rubberBandBetween,
  rubberBandToWhole,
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

/** @see docs/thumbnail-panels.md § "Rubber banding" */
describe("rubberBandBetween", () => {
  const stops = [0, 100, 200];

  it("rests on a stop", () => {
    expect(rubberBandBetween(stops, 100)).toEqual({ index: 1, shown: 100 });
  });

  it("moves less than it's dragged, and less and less the further it goes", () => {
    const near = rubberBandBetween(stops, 110).shown - 100;
    const far = rubberBandBetween(stops, 140).shown - 100;
    expect(near).toBeGreaterThan(0);
    expect(near).toBeLessThan(10);
    expect(far).toBeGreaterThan(near);
    expect(far - near).toBeLessThan(30);
  });

  it("gives way to the next stop once it's nearer, held back from that side", () => {
    const before = rubberBandBetween(stops, 149);
    const after = rubberBandBetween(stops, 151);
    expect(before.index).toBe(1);
    expect(after.index).toBe(2);
    expect(before.shown).toBeLessThan(150);
    expect(after.shown).toBeGreaterThan(150);
  });

  it("is held back past the last stop as it is before it", () => {
    expect(rubberBandBetween(stops, 220).shown - 200).toBeCloseTo(200 - rubberBandBetween(stops, 180).shown);
  });
});

describe("rubberBandToWhole", () => {
  it("holds a value to the nearest whole number", () => {
    expect(rubberBandToWhole(3)).toBe(3);
    expect(rubberBandToWhole(3.3)).toBeGreaterThan(3);
    expect(rubberBandToWhole(3.3)).toBeLessThan(3.3);
    expect(rubberBandToWhole(3.7)).toBeLessThan(4);
    expect(rubberBandToWhole(3.7)).toBeGreaterThan(3.7);
  });
});

describe("acrossFor", () => {
  it("fits its columns, with the padding around them and the gaps between", () => {
    const across = acrossFor(3, 100);
    expect(gridLayout(9, across, 3, 0.5).tileWidth).toBeCloseTo(100);
    expect(columnsFor(across, 100)).toBe(3);
  });
});
