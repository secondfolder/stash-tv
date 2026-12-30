import { describe, expect, it } from "vitest";
import {
  COLUMN_LEAN,
  PANEL_GAP,
  PANEL_PADDING,
  HANDLE_MIN_LENGTH,
  acrossFor,
  centredAlong,
  columnsFor,
  contentLength,
  handleLength,
  gridLayout,
  rubberBandBetween,
  rubberBandToWhole,
  scrollOffsetFor,
  spreadAcross,
  rowsAcross,
  rowsLayout,
  stopIndexOf,
  tilePosition,
} from "../../../src/shared/helpers/thumbnail-panel";

/** @see docs/thumbnail-panels.md § "Layout" */
describe("columnsFor", () => {
  it("fits one column in a strip one thumbnail wide", () => {
    expect(columnsFor(acrossFor(1, 100), 100)).toBe(1);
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
describe("stopIndexOf", () => {
  const stops = [
    { lines: 0, extent: 0 },
    { lines: 1, extent: 100 },
    { lines: 2, extent: 200 },
    { lines: "grid" as const, extent: 1000 },
  ];

  it("finds the stop for a number of lines, or the grid", () => {
    expect(stopIndexOf(stops, 0)).toBe(0);
    expect(stopIndexOf(stops, 2)).toBe(2);
    expect(stopIndexOf(stops, "grid")).toBe(3);
  });

  it("is the grid for more lines than fit, as when the tiles have grown", () => {
    expect(stopIndexOf(stops, 5)).toBe(3);
  });
});

describe("acrossFor", () => {
  it("leaves the room asked for before the first line, for a header", () => {
    expect(acrossFor(2, 100, 50)).toBe(50 + 2 * 100 + PANEL_GAP + PANEL_PADDING);
  });
});

describe("tilePosition", () => {
  it("lays a grid out in rows, after the room left for its header", () => {
    const layout = gridLayout(10, 2 * PANEL_PADDING + 3 * 100 + 2 * PANEL_GAP, 3, 0.5, 50);
    expect(layout.tileWidth).toBe(100);
    expect(tilePosition(layout, 4)).toEqual({ x: PANEL_PADDING + 100 + PANEL_GAP, y: 50 + 50 + PANEL_GAP });
  });

  it("lays a strip out along one row, below the room left for its header", () => {
    const layout = rowsLayout(10, rowsAcross(1, 50, 40, 20), 1, 0.5, 40, 20);
    expect(layout.tileWidth).toBeCloseTo(100);
    expect(tilePosition(layout, 2)).toEqual({ x: PANEL_PADDING + 2 * (100 + PANEL_GAP), y: 40 + PANEL_PADDING });
  });

  it("lays rows out down each column, then on to the top of the next, each row leaning a little further along", () => {
    const layout = rowsLayout(10, rowsAcross(3, 50), 3, 0.5);
    const step = 100 + PANEL_GAP;
    const at = (index: number) => tilePosition(layout, index);
    // Down the first column
    expect(at(1).y).toBeCloseTo(at(0).y + 50 + PANEL_GAP);
    expect(at(2).y).toBeCloseTo(at(1).y + 50 + PANEL_GAP);
    // Then the top of the next
    expect(at(3)).toEqual({ x: at(0).x + step, y: at(0).y });
    // The last row a third of the way to the next column
    expect(at(2).x - at(0).x).toBeCloseTo(step * COLUMN_LEAN);
    // So every frame is further along than the one before
    for (let index = 1; index < 10; index++) expect(at(index).x).toBeGreaterThan(at(index - 1).x);
  });

  it("with fewer tiles than rows, they're centred in the room for them all", () => {
    const rowStep = 50 + PANEL_GAP;
    const full = rowsLayout(5, rowsAcross(5, 50), 5, 0.5);
    const two = rowsLayout(2, rowsAcross(5, 50), 5, 0.5);
    const middle = (layout: typeof full, count: number) =>
      (tilePosition(layout, 0).y + tilePosition(layout, count - 1).y + 50) / 2;
    expect(middle(two, 2)).toBeCloseTo(middle(full, 5));
    expect(tilePosition(two, 1).y - tilePosition(two, 0).y).toBeCloseTo(rowStep);
  });

  it("with fewer tiles than rows, the last tile leans as far as the last row would, however many rows there's room for", () => {
    const step = 100 + PANEL_GAP;
    for (const rows of [2, 3, 5]) {
      const layout = rowsLayout(2, rowsAcross(rows, 50), rows, 0.5);
      expect(tilePosition(layout, 1).x - tilePosition(layout, 0).x).toBeCloseTo(step * COLUMN_LEAN);
    }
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
    const lengths = [4, 16, 256, 100_000].map((count) => handleLength(600, count));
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

  it("once it's given way, goes all the way to the stop it's heading for, held back only past it", () => {
    expect(rubberBandBetween(stops, 151, 1)).toEqual({ index: 2, shown: 200 });
    expect(rubberBandBetween(stops, 210, 1).shown).toBeGreaterThan(200);
    // Heading back the other way from there, it's held back towards the stop it's leaving
    expect(rubberBandBetween(stops, 190, -1).shown).toBeLessThan(200);
    expect(rubberBandBetween(stops, 190, -1).shown).toBeGreaterThan(190);
    expect(rubberBandBetween(stops, 149, -1)).toEqual({ index: 1, shown: 100 });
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

  it("goes all the way to the whole number it's heading for", () => {
    expect(rubberBandToWhole(3.7, 1)).toBe(4);
    expect(rubberBandToWhole(3.3, -1)).toBe(3);
    expect(rubberBandToWhole(3.3, 1)).toBeGreaterThan(3);
  });
});

describe("acrossFor", () => {
  it("fits its columns, with the padding around them and the gaps between", () => {
    const across = acrossFor(3, 100);
    expect(gridLayout(9, across, 3, 0.5).tileWidth).toBeCloseTo(100);
    expect(columnsFor(across, 100)).toBe(3);
  });
});

/** @see docs/thumbnail-panels.md § "Layout" */
describe("spreadAcross", () => {
  const layout = gridLayout(9, acrossFor(3, 100), 3, 0.5);
  const lefts = (spread: ReturnType<typeof spreadAcross>) => [0, 1, 2].map((index) => tilePosition(spread, index).x);

  it("leaves the layout as it is with the room it was made for", () => {
    expect(spreadAcross(layout, layout.across)).toBe(layout);
  });

  it("keeps the columns' size, sharing out the room between the spaces either side and between them", () => {
    const spread = spreadAcross(layout, layout.across + 40);
    expect(spread.tileWidth).toBe(100);
    const [a, b, c] = lefts(spread);
    const gap = b - a - 100;
    expect(c - b - 100).toBeCloseTo(gap);
    expect(a).toBeCloseTo(PANEL_PADDING + 10);
    expect(gap).toBeCloseTo(PANEL_GAP + 10);
  });

  it("spreads a horizontal layout's rows down the room it has, leaving its header's and scroll bar's room", () => {
    const rows = rowsLayout(10, rowsAcross(2, 50, 40, 20), 2, 0.5, 40, 20);
    const spread = spreadAcross(rows, rows.across + 30);
    expect(spread.tileHeight).toBe(50);
    expect(tilePosition(spread, 0).y).toBeCloseTo(40 + PANEL_PADDING + 10);
    expect(tilePosition(spread, 1).y - tilePosition(spread, 0).y).toBeCloseTo(50 + PANEL_GAP + 10);
  });

  it("with less room, keeps the spaces and the tiles' length along the scroll axis, squeezing them across it", () => {
    // Columns narrower, as tall as they were, as far apart
    const narrower = spreadAcross(layout, layout.across - 30);
    expect(narrower.tileWidth).toBeCloseTo(90);
    expect(narrower.tileHeight).toBe(layout.tileHeight);
    const [a, b, c] = lefts(narrower);
    expect(a).toBeCloseTo(PANEL_PADDING);
    expect(b - a - 90).toBeCloseTo(PANEL_GAP);
    expect(c - b - 90).toBeCloseTo(PANEL_GAP);
    // Rows shorter, as wide as they were, their header's and scroll bar's room kept
    const rows = rowsLayout(10, rowsAcross(2, 50, 40, 20), 2, 0.5, 40, 20);
    const shorter = spreadAcross(rows, rows.across - 20);
    expect(shorter.tileHeight).toBeCloseTo(40);
    expect(shorter.tileWidth).toBe(rows.tileWidth);
    expect(tilePosition(shorter, 0).y).toBeCloseTo(40 + PANEL_PADDING);
    expect(tilePosition(shorter, 1).y - tilePosition(shorter, 0).y).toBeCloseTo(40 + PANEL_GAP);
  });
});

/** @see docs/thumbnail-panels.md § "Layout" */
describe("centredAlong", () => {
  it("centres a layout that's all in view along its scroll axis, its rows keeping their lean", () => {
    const rows = rowsLayout(3, rowsAcross(2, 50), 2, 0.5);
    const centred = centredAlong(rows, 1000);
    const room = 1000 - contentLength(rows);
    expect(tilePosition(centred, 0).x).toBeCloseTo(tilePosition(rows, 0).x + room / 2);
    expect(tilePosition(centred, 1).x - tilePosition(centred, 0).x).toBeCloseTo(rows.stagger);
    // As much room after its last tile (its lean included) as before its first
    expect(1000 - contentLength(centred)).toBeCloseTo(room / 2);
  });

  it("leaves a layout with more to scroll than's in view as it is", () => {
    const rows = rowsLayout(100, rowsAcross(2, 50), 2, 0.5);
    expect(centredAlong(rows, 500)).toBe(rows);
  });
});
