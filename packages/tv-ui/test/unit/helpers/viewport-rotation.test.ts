import { describe, it, expect } from "vitest";
import {
  isSideways,
  rotateArrowKey,
  rotateBy,
  rotatedOrientation,
  rotateMovement,
  rotatePoint,
  rotateRect,
} from "../../../src/helpers/viewport-rotation";

/**
 * Turning the page by quarter turns: which way a turn goes, and where a point, a move, a box or an arrow key on the
 * screen is on the turned page.
 *
 * @see docs/state-and-config.md § "Viewport rotation"
 */

describe("rotateBy", () => {
  it("turns a quarter turn either way, wrapping round", () => {
    expect(rotateBy(0, "clockwise")).toBe(90);
    expect(rotateBy(270, "clockwise")).toBe(0);
    expect(rotateBy(0, "anticlockwise")).toBe(270);
    expect(rotateBy(90, "anticlockwise")).toBe(0);
  });

  it("calls only a quarter turn sideways", () => {
    expect([0, 90, 180, 270].map((rotation) => isSideways(rotation as 0))).toEqual([false, true, false, true]);
  });
});

describe("rotatePoint", () => {
  // The page as it's laid out: 800 wide by 400 high, on a 400 by 800 screen when turned sideways
  const sideways = { width: 800, height: 400 };

  it("puts the screen's bottom left at the page's top left when it's turned 90° anticlockwise", () => {
    expect(rotatePoint(270, { x: 0, y: 800 }, sideways)).toEqual({ x: 0, y: 0 });
    expect(rotatePoint(270, { x: 400, y: 0 }, sideways)).toEqual({ x: 800, y: 400 });
  });

  it("puts the screen's top right at the page's top left when it's turned 90° clockwise", () => {
    expect(rotatePoint(90, { x: 400, y: 0 }, sideways)).toEqual({ x: 0, y: 0 });
    expect(rotatePoint(90, { x: 0, y: 800 }, sideways)).toEqual({ x: 800, y: 400 });
  });

  it("puts the screen's bottom right at the page's top left when it's upside down", () => {
    expect(rotatePoint(180, { x: 400, y: 800 }, { width: 400, height: 800 })).toEqual({ x: 0, y: 0 });
  });

  it("turns moves the same way as points", () => {
    // Down the screen is along the page with it turned 90° clockwise, and up it turned anticlockwise
    expect(rotateMovement(90, { x: 0, y: 10 })).toEqual({ x: 10, y: -0 });
    expect(rotateMovement(270, { x: 0, y: 10 })).toEqual({ x: -10, y: 0 });
    expect(rotateMovement(180, { x: 3, y: 4 })).toEqual({ x: -3, y: -4 });
  });
});

describe("rotateRect", () => {
  // The page's box on a 400 by 800 screen, and a 100 by 50 box (on the screen) in its top left corner
  const page = { x: 0, y: 0, width: 400, height: 800 };
  const element = { x: 0, y: 0, width: 100, height: 50 };

  it("swaps a box's width and height for a quarter turn, measuring it from the page's sides", () => {
    // Turned anticlockwise, the screen's top left is the page's top right
    expect(rotateRect(270, page, element)).toEqual({ x: 750, y: 0, width: 50, height: 100 });
    // Turned clockwise, it's the page's bottom left
    expect(rotateRect(90, page, element)).toEqual({ x: 0, y: 300, width: 50, height: 100 });
  });

  it("keeps a box's size upside down, measuring it from the opposite corner", () => {
    expect(rotateRect(180, page, element)).toEqual({ x: 300, y: 750, width: 100, height: 50 });
  });
});

describe("rotateArrowKey", () => {
  it("turns arrow keys back a quarter turn for each quarter turn the page is turned clockwise", () => {
    expect(rotateArrowKey(270, "ArrowRight")).toBe("ArrowDown");
    expect(rotateArrowKey(90, "ArrowRight")).toBe("ArrowUp");
    expect(rotateArrowKey(180, "ArrowRight")).toBe("ArrowLeft");
    expect(rotateArrowKey(0, "ArrowRight")).toBe("ArrowRight");
  });

  it("leaves other keys alone", () => {
    expect(rotateArrowKey(90, "a")).toBe("a");
  });
});

describe("rotatedOrientation", () => {
  it("swaps landscape and portrait only for a quarter turn", () => {
    expect(rotatedOrientation("portrait", 90)).toBe("landscape");
    expect(rotatedOrientation("landscape", 270)).toBe("portrait");
    expect(rotatedOrientation("portrait", 180)).toBe("portrait");
    expect(rotatedOrientation("square", 90)).toBe("square");
  });
});
