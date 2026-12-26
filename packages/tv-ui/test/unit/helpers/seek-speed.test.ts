import { describe, expect, it } from "vitest";
import {
  gestureArea,
  isPlayedSpeed,
  seekFeedback,
  showsThumbnail,
  analogSeekSpeed,
  roundSeekSpeed,
} from "../../../src/helpers/seek-speed";

/**
 * Seek speeds for the jump menu, the arrow keys and gamepads: the steps a stick's are rounded to, and what the feedback
 * overlay shows for each.
 *
 * @see docs/video-player.md § "Gestures"
 */

/** @see docs/gamepad.md § "Analog seeking" */
describe("roundSeekSpeed", () => {
  it.each([
    [0.04, 0],
    [1.46, 1.5],
    [2, 2],
    [-1, -1],
    [2.4, 2],
    [-1.6, -2],
    [5, 5],
    [8, 10],
    [-15, -15],
    [50, 45],
    [100, 90],
    [200, 180],
    [-300, -300],
  ])("rounds %d to %d", (speed, rounded) => {
    expect(roundSeekSpeed(speed)).toBeCloseTo(rounded);
  });
});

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
describe("analogSeekSpeed", () => {
  it("is 0 in the deadzone", () => {
    expect(analogSeekSpeed(0.1, 600)).toBe(0);
    expect(analogSeekSpeed(-0.19, 600)).toBe(0);
  });

  it("is 1.5x either way just past the deadzone", () => {
    expect(analogSeekSpeed(0.2, 600)).toBe(1.5);
    expect(analogSeekSpeed(-0.2, 600)).toBe(-1.5);
  });

  it("rises with the 4th power of how much further it's pushed", () => {
    // A quarter of the rest of the way further: +1
    expect(analogSeekSpeed(0.4, 600)).toBeCloseTo(2.5);
    // Half of it: +16
    expect(analogSeekSpeed(-0.6, 600)).toBeCloseTo(-17.5);
    // All of it: +256
    expect(analogSeekSpeed(1, 6000)).toBeCloseTo(257.5);
  });

  it("changes by at most a third of the video's duration", () => {
    expect(analogSeekSpeed(1, 30)).toBe(11.5);
    expect(analogSeekSpeed(-1, 30)).toBe(-11.5);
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
