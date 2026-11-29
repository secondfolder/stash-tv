import { describe, expect, it } from "vitest";
import { frameDifference, frameDifferences, framesStartingRuns, mostDistinctRuns, sceneRuns } from "../../../src/helpers/frame-similarity";

/** A frame whose every pixel is `level` grey */
const flat = (level: number) => new Float32Array(16 * 9 * 3).fill(level);

/** @see docs/thumbnail-panels.md § "Timeline frames" */
describe("frameDifference", () => {
  it("is 0 for frames that look the same, and the mean difference of their colours otherwise", () => {
    expect(frameDifference(flat(0.5), flat(0.5))).toBe(0);
    expect(frameDifference(flat(0), flat(1))).toBe(1);
    expect(frameDifference(flat(0.2), flat(0.5))).toBeCloseTo(0.3);
  });
});

describe("mostDistinctRuns", () => {
  // Three shots: two dark frames, three mid grey, one light
  const differences = frameDifferences([0.1, 0.11, 0.5, 0.52, 0.51, 0.9].map(flat));

  it("keeps the most distinct frames, as many as asked for", () => {
    expect(mostDistinctRuns(differences, 3)).toEqual([0, 2, 5]);
    expect(mostDistinctRuns(differences, 6)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(mostDistinctRuns(differences, 1)).toEqual([0]);
    // The frames looking most alike are the first to go: the dark ones, and the last two mid greys
    expect(mostDistinctRuns(differences, 4)).toEqual([0, 2, 3, 5]);
  });

  it("spreads the frames kept evenly through frames that look the same", () => {
    const same = frameDifferences(new Array(12).fill(0).map(() => flat(0.5)));
    expect(mostDistinctRuns(same, 6)).toEqual([0, 2, 4, 6, 8, 10]);
    expect(mostDistinctRuns(same, 4)).toEqual([0, 3, 6, 9]);
  });

  it("can't keep more frames than there are", () => {
    expect(mostDistinctRuns(differences, 10)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(mostDistinctRuns([], 3)).toEqual([]);
  });
});

/** @see docs/thumbnail-panels.md § "Timeline frames" */
describe("sceneRuns", () => {
  it("splits frames into the scenes they fall into", () => {
    expect(sceneRuns(frameDifferences([0.1, 0.11, 0.5, 0.52, 0.51, 0.9].map(flat)), 0.12)).toEqual([0, 2, 5]);
    expect(sceneRuns(frameDifferences(new Array(12).fill(0).map(() => flat(0.5))), 0.12)).toEqual([0]);
  });

  it("splits a slow drift where it's gone too far from the scene's first frame, though each frame's close to the last", () => {
    expect(sceneRuns(frameDifferences([0, 0.05, 0.1, 0.15, 0.2, 0.25].map(flat)), 0.12)).toEqual([0, 3]);
  });
});

describe("framesStartingRuns", () => {
  const frames = [0, 1, 2, 3, 4].map(start => ({ start, end: start + 1, image: "sprite.jpg", x: start * 10, y: 0, width: 10, height: 10 }));

  it("shows each run's first frame, lasting until its last one ends", () => {
    expect(framesStartingRuns(frames, [0, 2, 4]).map(frame => [frame.start, frame.end, frame.x])).toEqual([[0, 2, 0], [2, 4, 20], [4, 5, 40]]);
    expect(framesStartingRuns(frames, [0, 1, 2, 3, 4])).toEqual(frames);
  });
});
