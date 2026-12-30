import { describe, expect, it } from "vitest";
import {
  gestureArea,
  isPlayedSpeed,
  seekFeedback,
  showsThumbnail,
  analogRateIndex,
} from "../../../src/features/playback/seek-speed";

/**
 * Seek speeds for the hold list, the arrow keys and gamepads: which rate a stick or trigger's pushed to, and what the
 * feedback overlay shows for each.
 *
 * @see docs/video-player.md § "Gestures"
 */

describe("gestureArea", () => {
  it.each([
    [0, "left"],
    [99, "left"],
    [150, "middle"],
    [201, "right"],
    [299, "right"],
  ])("puts %d across a 300 wide video in its %s third", (x, area) => {
    expect(gestureArea(x, 300)).toBe(area);
  });
});

/** @see docs/gamepad.md § "Analog seeking" */
describe("analogRateIndex", () => {
  const rates = [30, 10, 4, 2, 1.5];
  const rateAt = (amount: number, previous: number | null = null) =>
    rates[analogRateIndex(previous, amount, rates.length)!];

  it("goes from the slowest rate just past the deadzone to the fastest all the way, each for as much of the way", () => {
    expect([0.2, 0.4, 0.6, 0.75, 0.9, 1].map((amount) => rateAt(amount))).toEqual([1.5, 2, 4, 10, 30, 30]);
  });

  it("doesn't flicker between two rates", () => {
    // 1.5x is up to 0.36
    expect(rateAt(0.37)).toBe(2);
    expect(rateAt(0.37, 4)).toBe(1.5);
    expect(rateAt(0.39, 4)).toBe(2);
    expect(rateAt(0.35, 3)).toBe(2);
    expect(rateAt(0.33, 3)).toBe(1.5);
    expect(rateAt(1, 4)).toBe(30);
  });

  it("is none for a video too short to have any", () => {
    expect(analogRateIndex(null, 1, 0)).toBeNull();
  });
});

describe("isPlayedSpeed and showsThumbnail", () => {
  it("plays speeds from 0.1x up to (not including) 5x, and skips the rest", () => {
    expect([0, 0.1, 4, 5, -0.5].map(isPlayedSpeed)).toEqual([false, true, true, false, false]);
  });

  it("shows the thumbnail preview above 5 forwards or 2 backwards", () => {
    expect([5, 10, -2, -3].map(showsThumbnail)).toEqual([false, true, false, true]);
  });
});

describe("seekFeedback", () => {
  it.each([
    [1.5, "1.5x", "play"],
    [0.1, "0.1x", "play"],
    [0, "", "pause"],
    [-1.5, "−1.5x", "backward"],
    [10, "10x", "forward"],
    [-240, "−240x", "backward"],
  ])("shows %d as %j with a %s icon", (speed, text, icon) => {
    expect(seekFeedback(speed)).toEqual({ text, icon });
  });
});
