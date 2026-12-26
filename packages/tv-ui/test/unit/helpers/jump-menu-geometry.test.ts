/**
 * The jump menu's shape, and what a point on it is over.
 *
 * @see docs/video-player.md § "The jump menu"
 */

import { describe, expect, it } from "vitest";
import { optionAtAngle, pieGeometry, pieHit, pointAt, stickPie, type StickPieState } from "../../../src/helpers/jump-menu-geometry";
import { jumpOptions } from "../../../src/helpers/jump-options";

describe("pieGeometry", () => {
  it("is only as big as the video's jumps need", () => {
    const widths = [180, 600, 1800, 7200, 14400].map((duration) =>
      2 * pieGeometry(jumpOptions(duration, { hasMarkers: false })).outerRing.to);

    expect(widths).toEqual([...widths].sort((a, b) => a - b));
    expect(widths[0]).toBe(230);
    expect(widths.at(-1)).toBeLessThan(330);
  });
});

describe("optionAtAngle", () => {
  it("splits each half into equal slices, from the top down, mirrored on the left", () => {
    expect([-80, 0, 80].map((angle) => optionAtAngle(angle, 3))).toEqual([
      { direction: "forwards", index: 0 },
      { direction: "forwards", index: 1 },
      { direction: "forwards", index: 2 },
    ]);
    expect([-100, 180, 100].map((angle) => optionAtAngle(angle, 3))).toEqual([
      { direction: "backwards", index: 0 },
      { direction: "backwards", index: 1 },
      { direction: "backwards", index: 2 },
    ]);
  });

  it("has nothing in a ring with no options", () => {
    expect(optionAtAngle(0, 0)).toBeNull();
  });
});

describe("pieHit", () => {
  const geometry = pieGeometry(jumpOptions(12, { hasMarkers: true }));
  const hitAt = (radius: number, angle: number) => pieHit(pointAt(radius, angle), geometry, { jumps: 3, rates: 3 });

  it("tells the zones apart by distance", () => {
    const { innerRing, outerRing } = geometry;
    expect([10, innerRing.labels, outerRing.labels, outerRing.to + 20].map((radius) => hitAt(radius, 0).zone))
      .toEqual(["centre", "inner", "outer", "beyond"]);
  });

  it("gives the option pointed at, and none outside the rings", () => {
    expect(hitAt(geometry.innerRing.labels, 60).option).toEqual({ direction: "forwards", index: 2 });
    expect(hitAt(geometry.outerRing.labels, -120).option).toEqual({ direction: "backwards", index: 0 });
    expect(hitAt(10, 0).option).toBeNull();
    expect(hitAt(300, 0).option).toBeNull();
  });
});

/** @see docs/gamepad.md § "The jump menu on a stick" */
describe("stickPie", () => {
  const counts = { jumps: 3, rates: 3 };

  /** Moves a stick through points (how far, at what angle, and when), giving what each came to */
  function move(points: [amount: number, angle: number, time: number][]) {
    let state: StickPieState | null = null;
    return points.map(([amount, angle, time]) => {
      const result = stickPie(state, pointAt(amount, angle), counts, time);
      state = result.state;
      return result;
    });
  }

  it("points at nothing until it's pushed far enough, then at jumps, then nearly all the way at rates", () => {
    const [barely, part, most] = move([[0.25, 0, 0], [0.5, 0, 10], [0.95, 0, 20]]);
    expect(barely).toEqual({ state: null, hit: null, chosen: null });
    expect(part.hit).toEqual({ zone: "inner", direction: "forwards", option: { direction: "forwards", index: 1 } });
    expect(most.hit).toEqual({ zone: "outer", direction: "forwards", option: { direction: "forwards", index: 1 } });
  });

  it("chooses the jump it rested on, not those it passes snapping back", () => {
    const [, , , released] = move([[0.7, -60, 0], [0.6, 0, 500], [0.4, 60, 510], [0.1, 170, 520]]);
    expect(released.chosen).toEqual({ direction: "forwards", index: 0 });
  });

  it("chooses the jump it was pushed furthest at if it was only flicked", () => {
    const [, , , released] = move([[0.4, 0, 0], [0.8, -60, 15], [0.5, 60, 30], [0.1, 60, 45]]);
    expect(released.chosen).toEqual({ direction: "forwards", index: 0 });
  });

  it("chooses nothing once it's skimmed, pointing at no jump on the way back", () => {
    const [, eased, released] = move([[1, 180, 0], [0.5, 180, 500], [0.1, 180, 1000]]);
    expect(eased.hit).toEqual({ zone: "inner", direction: "backwards", option: null });
    expect(released.chosen).toBeNull();
  });

  it("stays on the rates until it's come back a little", () => {
    const [, wavering, back] = move([[0.95, 0, 0], [0.85, 0, 10], [0.75, 0, 20]]);
    expect(wavering.hit?.zone).toBe("outer");
    expect(back.hit?.zone).toBe("inner");
  });
});
