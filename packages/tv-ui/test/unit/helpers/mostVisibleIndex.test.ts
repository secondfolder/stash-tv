/**
 * Which slide the feed makes current as it's scrolled.
 *
 * @see docs/media-loading.md § "The current slide"
 */

import { describe, expect, it } from "vitest";
import { getMostVisibleIndex } from "../../../src/app/mostVisibleIndex";

const slides = [document.createElement("div"), document.createElement("div"), document.createElement("div")];
const slideIndexes = new Map<Element, number>(slides.map((slide, index) => [slide, index]));
const indexOf = (target: Element) => slideIndexes.get(target);
const entry = (index: number, intersectionRatio: number, time = 0) => ({
  target: slides[index],
  intersectionRatio,
  time,
});

describe("getMostVisibleIndex", () => {
  it("picks the slide with the largest share on screen", () => {
    expect(getMostVisibleIndex([entry(0, 0.2), entry(1, 0.8)], indexOf)).toEqual({ index: 1, visibility: 0.8 });
  });

  it("goes by each slide's latest entry when a batch spans several frames", () => {
    // Slide 1 was on screen a frame ago, then the feed moved on to slide 2
    const batch = [entry(1, 1), entry(2, 0), entry(1, 0), entry(2, 1)];

    expect(getMostVisibleIndex(batch, indexOf)).toEqual({ index: 2, visibility: 1 });
  });

  it("ignores entries from before the time given", () => {
    const batch = [entry(0, 0, 10), entry(1, 1, 10)];

    expect(getMostVisibleIndex(batch, indexOf, 11)).toBeUndefined();
    expect(getMostVisibleIndex([...batch, entry(1, 0, 12), entry(2, 1, 12)], indexOf, 11)?.index).toBe(2);
  });

  it("finds nothing when no slide is visible", () => {
    expect(getMostVisibleIndex([entry(0, 0), entry(1, 0)], indexOf)).toBeUndefined();
  });

  it("ignores elements that aren't slides", () => {
    const other = { target: document.createElement("div"), intersectionRatio: 1, time: 0 };

    expect(getMostVisibleIndex([other, entry(0, 0.5)], indexOf)).toEqual({ index: 0, visibility: 0.5 });
  });
});
