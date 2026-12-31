import { act, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useVirtualizer, useWindowVirtualizer } from "../../../src/shared/hooks/useVirtualizer";

/** @see docs/testing-unit-integration.md § "Why teardown is clean (parallel execution history)" */

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});

afterEach(() => {
  vi.useRealTimers();
});

const scrollElement = document.createElement("div");
const virtualizers = [
  {
    of: "an element",
    scroller: scrollElement,
    useIt: (onChange: () => void) =>
      useVirtualizer({ count: 3, estimateSize: () => 10, getScrollElement: () => scrollElement, onChange }),
  },
  {
    of: "the window",
    scroller: window,
    useIt: (onChange: () => void) => useWindowVirtualizer({ count: 3, estimateSize: () => 10, onChange }),
  },
];

it.each(virtualizers)("notices scrolling $of stop", ({ scroller, useIt }) => {
  const { result } = renderHook(() => useIt(() => {}));
  fireEvent.scroll(scroller);
  expect(result.current.isScrolling).toBe(true);

  act(() => vi.advanceTimersByTime(1000));

  expect(result.current.isScrolling).toBe(false);
});

it.each(virtualizers)("reports nothing once it's unmounted, just after scrolling $of", ({ scroller, useIt }) => {
  const onChange = vi.fn();
  const { unmount } = renderHook(() => useIt(onChange));
  fireEvent.scroll(scroller);
  expect(onChange).toHaveBeenCalled();
  unmount();
  onChange.mockClear();

  act(() => vi.advanceTimersByTime(1000));

  expect(onChange).not.toHaveBeenCalled();
});
