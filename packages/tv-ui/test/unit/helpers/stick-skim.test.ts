import { describe, expect, it } from "vitest";
import { stickSkim, type StickSkim } from "../../../src/features/playback/stick-skim";

/**
 * What a gamepad's stick skims at, by its angle.
 *
 * @see docs/gamepad.md § "Playback rates with a stick"
 */

/** Pushed `amount` of the way at `angle` degrees above the horizontal, to the right (past 90, to the left) */
const pushed = (angle: number, amount = 1) => ({
  x: amount * Math.cos((angle * Math.PI) / 180),
  y: -amount * Math.sin((angle * Math.PI) / 180),
});
const rateCount = 6;
const from = (angle: number, previous: StickSkim | null = null, amount = 1) =>
  stickSkim(previous, pushed(angle, amount), rateCount);

describe("stickSkim()", () => {
  it("plays to the right and rewinds to the left, faster the higher up it points", () => {
    expect([80, 50, 20, -20, -50, -80].map((angle) => from(angle))).toEqual(
      [0, 1, 2, 3, 4, 5].map((index) => ({ direction: "forwards", index })),
    );
    expect([100, 160, 200, 260].map((angle) => from(angle))).toEqual(
      [0, 2, 3, 5].map((index) => ({ direction: "backwards", index })),
    );
  });

  it("does nothing until it's pushed half way, then carries on until it's nearly back", () => {
    expect(from(20, null, 0.4)).toBeNull();
    const skim = from(20, null, 0.6);
    expect(skim).not.toBeNull();
    // Whatever its angle on the way
    expect(from(-60, skim, 0.4)).toEqual(skim);
    expect(from(20, skim, 0.2)).toBeNull();
  });

  it("doesn't flicker between two rates", () => {
    const skim = from(35);
    expect(from(29, skim)).toEqual(skim);
    expect(from(25, skim)).toEqual({ direction: "forwards", index: 2 });
  });

  it("only goes the other way once it's clearly past straight up or down", () => {
    const skim = from(85);
    expect(from(97, skim)).toEqual({ direction: "forwards", index: 0 });
    expect(from(103, skim)).toEqual({ direction: "backwards", index: 0 });
    expect(from(-97, from(-85))).toEqual({ direction: "forwards", index: 5 });
    expect(from(180, from(0))).toMatchObject({ direction: "backwards" });
  });

  it("does nothing for a video too short to skim", () => {
    expect(stickSkim(null, pushed(20), 0)).toBeNull();
  });
});
