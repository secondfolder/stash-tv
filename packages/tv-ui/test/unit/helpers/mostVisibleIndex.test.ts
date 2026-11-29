/**
 * Which slide the feed makes current as it's scrolled.
 *
 * @see docs/media-loading.md § "The current slide"
 */

import { describe, expect, it } from "vitest";
import { getMostVisibleIndex } from "../../../src/helpers/mostVisibleIndex";

const slides = [document.createElement("div"), document.createElement("div"), document.createElement("div")];
const slideIndexes = new Map<Element, number>(slides.map((slide, index) => [slide, index]));
const indexOf = (target: Element) => slideIndexes.get(target);
const entry = (index: number, intersectionRatio: number) => ({ target: slides[index], intersectionRatio });

describe("getMostVisibleIndex", () => {
  it("picks the slide with the largest share on screen", () => {
    expect(getMostVisibleIndex([entry(0, 0.2), entry(1, 0.8)], indexOf)).toEqual({ index: 1, visibility: 0.8 });
  });

  it("goes by each slide's latest entry when a batch spans several frames", () => {
    // Slide 1 was on screen a frame ago, then the feed moved on to slide 2
    const batch = [entry(1, 1), entry(2, 0), entry(1, 0), entry(2, 1)];

    expect(getMostVisibleIndex(batch, indexOf)).toEqual({ index: 2, visibility: 1 });
  });

  it("finds nothing when no slide is visible", () => {
    expect(getMostVisibleIndex([entry(0, 0), entry(1, 0)], indexOf)).toBeUndefined();
  });

  it("ignores elements that aren't slides", () => {
    const other = { target: document.createElement("div"), intersectionRatio: 1 };

    expect(getMostVisibleIndex([other, entry(0, 0.5)], indexOf)).toEqual({ index: 0, visibility: 0.5 });
  });
});
