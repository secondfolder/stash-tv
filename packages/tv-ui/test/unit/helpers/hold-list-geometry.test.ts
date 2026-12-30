import { describe, expect, it } from "vitest";
import {
  closeButtonDistance,
  holdListLayout,
  holdListScale,
  optionsThatFit,
  pressHit,
  rowY,
  skipButtonsY,
  slideHit,
  tapHit,
} from "../../../src/shared/helpers/hold-list-geometry";

/**
 * Where the rows of the list opened by holding the video go, and what a pointer on it is over.
 *
 * @see docs/video-player.md § "The hold list"
 */

const phone = { width: 390, height: 800 };
const middle = { x: 195, y: 400 };

describe("holdListLayout()", () => {
  it("goes up from where the video's held, starting there", () => {
    const layout = holdListLayout(middle, phone, 6);
    expect(layout.goes).toBe("up");
    expect(rowY(layout, 0)).toBe(400);
    expect(rowY(layout, 5)).toBeLessThan(rowY(layout, 4));
  });

  it("has the skip buttons as far from the first row as the next one is", () => {
    for (const slide of [phone, { width: 800, height: 360 }]) {
      const layout = holdListLayout({ x: 195, y: 200 }, slide, 6);
      expect(Math.abs(skipButtonsY(layout) - rowY(layout, 0))).toBeCloseTo(Math.abs(rowY(layout, 1) - rowY(layout, 0)));
    }
  });

  it("goes down where there isn't room above", () => {
    const layout = holdListLayout({ x: 195, y: 100 }, phone, 6);
    expect(layout.goes).toBe("down");
    expect(rowY(layout, 0)).toBe(100);
    expect(rowY(layout, 5)).toBeGreaterThan(rowY(layout, 4));
  });

  it("goes down where there isn't room below for the skip buttons on the other side", () => {
    expect(holdListLayout({ x: 195, y: 780 }, phone, 6).goes).toBe("up");
    expect(holdListLayout({ x: 195, y: 20 }, phone, 2).goes).toBe("down");
  });

  it("goes whichever way has more room if neither has enough, with every row on the slide", () => {
    const sideways = { width: 800, height: 320 };
    for (const y of [40, 150, 170, 280]) {
      const layout = holdListLayout({ x: 400, y }, sideways, 6);
      expect(layout.goes).toBe(y >= 160 ? "up" : "down");
      for (const index of [0, 5]) {
        expect(rowY(layout, index)).toBeGreaterThan(0);
        expect(rowY(layout, index)).toBeLessThan(320);
      }
    }
  });

  it("goes the same way with the skip buttons where they were when its options change", () => {
    const sideways = { width: 800, height: 320 };
    for (const y of [60, 150, 250]) {
      const point = { x: 400, y };
      const before = holdListLayout(point, sideways, 7);
      const after = holdListLayout(point, sideways, 3, { previous: before });
      expect(after.goes).toBe(before.goes);
      expect(skipButtonsY(after)).toBe(skipButtonsY(before));
    }
  });

  it("keeps the labels on the slide when held near its edge", () => {
    expect(holdListLayout({ x: 5, y: 400 }, phone, 6).labelsX).toBeGreaterThan(40);
    expect(holdListLayout({ x: 385, y: 400 }, phone, 6).labelsX).toBeLessThan(350);
  });
});

describe("optionsThatFit()", () => {
  const rates = [1, 1.5, 2, 4, 10, 30, 100, 300, 1000, 3000];

  it("is every option on a phone held upright", () => {
    expect(optionsThatFit(rates, middle, phone)).toEqual(rates);
  });

  it("leaves some out on its side, keeping the first where it's held and the last", () => {
    const sideways = { width: 800, height: 360 };
    for (const y of [40, 180, 320]) {
      const point = { x: 400, y };
      const fitting = optionsThatFit(rates, point, sideways);
      expect(fitting[0]).toBe(1);
      expect(fitting.at(-1)).toBe(3000);
      expect(new Set(fitting).size).toBe(fitting.length);
      const layout = holdListLayout(point, sideways, fitting.length);
      expect(rowY(layout, 0)).toBe(y);
      expect(layout.rowHeight).toBeGreaterThanOrEqual(26);
    }
  });
});

describe("optionsThatFit() with which way they go settled", () => {
  it("only counts the room that way", () => {
    const options = [1, 2, 3, 4, 5, 6, 7, 8];
    const slide = { height: 400 };
    expect(optionsThatFit(options, { x: 0, y: 100 }, slide, { goes: "down" })).toEqual(options);
    expect(optionsThatFit(options, { x: 0, y: 100 }, slide, { goes: "up" }).length).toBeLessThan(5);
  });
});

describe("slideHit()", () => {
  const layout = holdListLayout(middle, phone, 6);

  it("is on the first row, neither way, where the video was held", () => {
    expect(slideHit(layout, middle, null)).toEqual({ on: "row", index: 0, direction: null });
  });

  it("is on the row it's level with, and the way it's to the side", () => {
    expect(slideHit(layout, { x: 195, y: rowY(layout, 3) }, null)).toEqual({ on: "row", index: 3, direction: null });
    expect(slideHit(layout, { x: 240, y: rowY(layout, 3) }, null)).toEqual({
      on: "row",
      index: 3,
      direction: "forwards",
    });
    expect(slideHit(layout, { x: 20, y: rowY(layout, 3) }, null)).toEqual({
      on: "row",
      index: 3,
      direction: "backwards",
    });
  });

  it("stays on the last row past it", () => {
    expect(slideHit(layout, { x: 195, y: 0 }, null)).toMatchObject({ index: 5 });
  });

  it("is on the nearer skip button the other way", () => {
    expect(slideHit(layout, { x: 205, y: skipButtonsY(layout) }, null)).toEqual({ on: "skip", direction: "forwards" });
    expect(slideHit(layout, { x: 185, y: skipButtonsY(layout) }, null)).toEqual({ on: "skip", direction: "backwards" });
  });

  it("points to a side until most of the way back to the middle", () => {
    const point = { x: 195 + 9, y: 400 };
    expect(slideHit(layout, point, null)).toMatchObject({ direction: null });
    expect(slideHit(layout, point, { on: "row", index: 1, direction: "forwards" })).toMatchObject({
      direction: "forwards",
    });
    expect(slideHit(layout, point, { on: "row", index: 1, direction: "backwards" })).toMatchObject({ direction: null });
  });

  it("can point to both sides when held right by the edge", () => {
    const atEdge = holdListLayout({ x: 12, y: 400 }, phone, 6);
    expect(slideHit(atEdge, { x: 2, y: 400 }, null)).toMatchObject({ direction: "backwards" });
  });
});

describe("tapHit()", () => {
  const layout = holdListLayout(middle, phone, 4);

  it("is on a row, whichever side of its middle", () => {
    for (const x of [160, 230]) {
      expect(tapHit(layout, { x, y: rowY(layout, 2) })).toEqual({ on: "row", index: 2, direction: null });
    }
  });

  it("is on a skip button, or the close button past them", () => {
    expect(tapHit(layout, { x: 225, y: skipButtonsY(layout) })).toEqual({ on: "skip", direction: "forwards" });
    expect(tapHit(layout, { x: 165, y: skipButtonsY(layout) })).toEqual({ on: "skip", direction: "backwards" });
    expect(tapHit(layout, { x: 195, y: skipButtonsY(layout, closeButtonDistance) })).toEqual({ on: "close" });
  });

  it("splits the space between the first row and the skip buttons between them", () => {
    const between = (rowY(layout, 0) + skipButtonsY(layout)) / 2;
    expect(tapHit(layout, { x: 195, y: between - 2 })).toMatchObject({ on: "row" });
    expect(tapHit(layout, { x: 195, y: between + 2 })).toMatchObject({ on: "skip" });
  });

  it("is on nothing outside the list", () => {
    expect(tapHit(layout, { x: 195, y: rowY(layout, 5) })).toBeNull();
    expect(tapHit(layout, { x: 380, y: rowY(layout, 2) })).toBeNull();
  });
});

describe("pressHit()", () => {
  const layout = holdListLayout(middle, phone, 4);
  const start = { x: 195, y: rowY(layout, 2) };
  const pressed = tapHit(layout, start);

  it("is as a tap until it's swiped to a side, then that way however far", () => {
    expect(pressHit(layout, start, { x: 205, y: start.y }, pressed)).toEqual(pressed);
    expect(pressHit(layout, start, { x: 165, y: start.y }, pressed)).toEqual({
      on: "row",
      index: 2,
      direction: "backwards",
    });
    expect(pressHit(layout, start, { x: 380, y: start.y }, pressed)).toEqual({
      on: "row",
      index: 2,
      direction: "forwards",
    });
  });

  it("keeps to its row as a swipe drifts, but not once it's well off the list", () => {
    const swiped = pressHit(layout, start, { x: 240, y: start.y }, pressed);
    expect(pressHit(layout, start, { x: 260, y: start.y - 35 }, swiped)).toMatchObject({ index: 2 });
    expect(pressHit(layout, start, { x: 260, y: rowY(layout, 6) }, swiped)).toBeNull();
  });

  it("isn't swiped from a skip button", () => {
    const button = { x: 220, y: skipButtonsY(layout) };
    expect(pressHit(layout, button, { x: 165, y: button.y }, null)).toEqual({ on: "skip", direction: "backwards" });
  });
});

describe("scaled up, for the guide", () => {
  const sideways = { width: 800, height: 360 };
  it("is as big as wanted where its rows fit, and never smaller than usual", () => {
    expect(holdListScale(middle, phone, 6, 1.5)).toBe(1.5);
    expect(holdListScale(middle, phone, 6, 0.8)).toBe(1);
    const point = { x: 400, y: 234 };
    const scale = holdListScale(point, sideways, 7, 3);
    expect(scale).toBeGreaterThan(1);
    expect(scale).toBeLessThan(3);
    const layout = holdListLayout(point, sideways, 7, { scale });
    expect(rowY(layout, 6)).toBeGreaterThan(0);
  });

  it("is pressed where it's drawn", () => {
    const layout = holdListLayout(middle, phone, 4, { scale: 1.5 });
    const x = layout.labelsX;
    for (let index = 0; index < 4; index++)
      expect(tapHit(layout, { x, y: rowY(layout, index) })).toMatchObject({ on: "row", index });
    expect(tapHit(layout, { x: x + 28 * 1.5, y: skipButtonsY(layout) })).toEqual({ on: "skip", direction: "forwards" });
    expect(tapHit(layout, { x, y: skipButtonsY(layout, closeButtonDistance * 1.5) })).toEqual({ on: "close" });
    // What takes its place is as big
    expect(holdListLayout(middle, phone, 3, { previous: layout }).scale).toBe(1.5);
  });
});
