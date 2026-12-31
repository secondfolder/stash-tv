import React, { useEffect, useState } from "react";
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import VideoScroller from "../../../src/app/VideoScroller";

// A feed of three positions, none loaded yet, so that it's the scroller alone that's rendered
vi.mock("../../../src/features/feed/useMediaItems", () => {
  const feed = {
    positions: [undefined, undefined, undefined],
    requestMediaItems: () => {},
    removeMediaItem: () => {},
    startIndex: undefined,
    clearFeedStart: () => {},
  };
  return { useMediaItems: () => feed };
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});

afterEach(() => {
  vi.useRealTimers();
});

const sizeTesters = () => document.querySelectorAll(".VideoScroller--size-tester").length;

/**
 * Unmounts the feed as soon as it's mounted, as changing channel twice in a row does: after its effects have had the
 * virtualizer forget the slides' sizes, and before the render that would measure them again.
 */
function FeedLeftStraightAway() {
  const [shown, setShown] = useState(true);
  useEffect(() => setShown(false), []);
  return shown ? <VideoScroller /> : null;
}

/** @see docs/testing-unit-integration.md § "Why teardown is clean (parallel execution history)" */
it("doesn't measure its slides once it's unmounted", () => {
  const { container } = render(<FeedLeftStraightAway />);
  expect(container).toBeEmptyDOMElement();

  act(() => vi.advanceTimersByTime(1000));

  expect(sizeTesters()).toBe(0);
});

it("measures its slides with an element it removes when it's unmounted", () => {
  const { unmount } = render(<VideoScroller />);
  expect(sizeTesters()).toBe(1);

  unmount();

  expect(sizeTesters()).toBe(0);
});
