/**
 * The seek keys' jumps: the amount tapping one jumps depends on "Use Stash Seek Intervals", and the Shift and Ctrl/Alt
 * variants of them jump by Stash's own amounts only when it's on.
 *
 * @see docs/keyboard-shortcuts.md § "Where shortcuts live"
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, renderHook } from "@testing-library/react";
import { useShortcutSeeking } from "../../../src/hooks/useShortcutSeeking";
import type { Seeking } from "../../../src/hooks/useSeeking";
import { resetStores } from "../support/stores";

const seeking = { seek: vi.fn(), isSeeking: vi.fn(() => false) } as unknown as Seeking;
const seekForwards = vi.fn();
const seekBackwards = vi.fn();

function mount(useStashSeekIntervals: boolean) {
  return renderHook(() => useShortcutSeeking({
    isCurrentVideo: true,
    useStashSeekIntervals,
    playerRef: { current: null },
    seeking,
    seekForwards,
    seekBackwards,
  }));
}

/** Press and release a key, as a tap, giving whether the press was left for the browser (not handled) */
function tap(key: string, modifiers: KeyboardEventInit = {}) {
  // fireEvent returns false when the event's default was prevented
  const pressLeftAlone = fireEvent.keyDown(window, { key, ...modifiers });
  fireEvent.keyUp(window, { key, ...modifiers });
  return pressLeftAlone;
}

beforeEach(() => {
  resetStores();
  vi.clearAllMocks();
  // A key no shortcut has forgets any sequence an earlier test left part way through
  fireEvent.keyDown(window, { key: "F24" });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("tapping a seek key", () => {
  it("jumps by an amount from the video's length by default", () => {
    mount(false);

    tap("ArrowRight");
    tap("ArrowLeft");

    expect(seekForwards).toHaveBeenCalledExactlyOnceWith(undefined);
    expect(seekBackwards).toHaveBeenCalledExactlyOnceWith(undefined);
  });

  it("jumps 10 seconds with Stash seek intervals on", () => {
    mount(true);

    tap("ArrowRight");
    tap("ArrowLeft");

    expect(seekForwards).toHaveBeenCalledExactlyOnceWith(10);
    expect(seekBackwards).toHaveBeenCalledExactlyOnceWith(10);
  });
});

describe("tapping a seek key with a modifier", () => {
  it.each([
    ["Shift", "ArrowRight", { shiftKey: true }, seekForwards, 5],
    ["Shift", "ArrowLeft", { shiftKey: true }, seekBackwards, 5],
    ["Ctrl", "ArrowRight", { ctrlKey: true }, seekForwards, 60],
    ["Ctrl", "ArrowLeft", { ctrlKey: true }, seekBackwards, 60],
    ["Alt", "ArrowRight", { altKey: true }, seekForwards, 60],
    ["Alt", "ArrowLeft", { altKey: true }, seekBackwards, 60],
  ] as const)("jumps with %s and %s as Stash's player does, with Stash seek intervals on", (_, key, modifiers, seek, seconds) => {
    mount(true);

    const leftAlone = tap(key, modifiers);

    expect(seek).toHaveBeenCalledExactlyOnceWith(seconds);
    expect(leftAlone).toBe(false);
    expect(seeking.seek).not.toHaveBeenCalled();
  });

  it("leaves the keys alone with Stash seek intervals off, so Video.js still sees them", () => {
    mount(false);

    const leftAlone = tap("ArrowRight", { shiftKey: true });
    tap("ArrowLeft", { ctrlKey: true });

    expect(leftAlone).toBe(true);
    expect(seekForwards).not.toHaveBeenCalled();
    expect(seekBackwards).not.toHaveBeenCalled();
  });

  it("never starts a hold-to-seek, however long the key is held", () => {
    vi.useFakeTimers();
    mount(true);

    fireEvent.keyDown(window, { key: "ArrowRight", shiftKey: true });
    act(() => { vi.advanceTimersByTime(1000); });
    fireEvent.keyUp(window, { key: "ArrowRight", shiftKey: true });

    expect(seeking.seek).not.toHaveBeenCalled();
  });
});

describe("holding a seek key", () => {
  it("seeks at 2x until it's released, whichever the setting", () => {
    vi.useFakeTimers();
    mount(true);

    fireEvent.keyDown(window, { key: "ArrowRight" });
    act(() => { vi.advanceTimersByTime(400); });
    expect(seeking.seek).toHaveBeenLastCalledWith(2);

    fireEvent.keyUp(window, { key: "ArrowRight" });
    expect(seeking.seek).toHaveBeenLastCalledWith(null);
    expect(seekForwards).not.toHaveBeenCalled();
  });
});
