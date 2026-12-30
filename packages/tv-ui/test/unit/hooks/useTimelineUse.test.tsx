/**
 * Seeking or jumping through a video shows its markers, until as long after as the UI takes to auto-hide, and keeps the
 * UI from auto-hiding.
 *
 * @see docs/video-player.md § "Showing markers while seeking"
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useTimelineUse } from "../../../src/features/playback/useTimelineUse";
import { useUiAutoHide } from "../../../src/hooks/useUiAutoHide";
import { useGlobalState } from "../../../src/base/globalState";
import { useTvConfig } from "../../../src/config/tvConfig";
import { resetStores } from "../support/stores";

const renderTimelineUse = () =>
  renderHook(
    ({ isCurrentVideo }) => {
      useUiAutoHide();
      return useTimelineUse({ mediaItemId: "item-1", isCurrentVideo });
    },
    { initialProps: { isCurrentVideo: true } },
  );

const wait = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

beforeEach(() => {
  resetStores();
  useTvConfig.getState().set("showGuideOverlay", false);
  useGlobalState.getState().set("currentMediaItemId", "item-1");
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});

afterEach(() => vi.useRealTimers());

describe("useTimelineUse", () => {
  it.each([
    { setting: 3, seconds: 3 },
    { setting: 5, seconds: 5 },
    { setting: -1, seconds: 3 },
    // Immediately, but they need to be seen
    { setting: 0, seconds: 1 },
  ])("lasts $seconds seconds after a jump with the UI's auto-hide delay at $setting", ({ setting, seconds }) => {
    useTvConfig.getState().set("uiAutoHideDelay", setting);
    const { result } = renderTimelineUse();
    expect(result.current.inUse).toBe(false);
    act(() => result.current.jumped());
    wait(seconds * 1000 - 1);
    expect(result.current.inUse).toBe(true);
    wait(1);
    expect(result.current.inUse).toBe(false);
  });

  it("starts again from each jump", () => {
    const { result } = renderTimelineUse();
    act(() => result.current.jumped());
    wait(2000);
    act(() => result.current.jumped());
    wait(2000);
    expect(result.current.inUse).toBe(true);
    wait(1000);
    expect(result.current.inUse).toBe(false);
  });

  it("lasts for as long as a seek does, then the delay", () => {
    const { result } = renderTimelineUse();
    act(() => result.current.setSeeking(true));
    wait(60_000);
    expect(result.current.inUse).toBe(true);
    act(() => result.current.setSeeking(false));
    wait(2999);
    expect(result.current.inUse).toBe(true);
    wait(1);
    expect(result.current.inUse).toBe(false);
  });

  it("ends when its slide stops being current, and ignores the seek that ends with it", () => {
    const { result, rerender } = renderTimelineUse();
    act(() => result.current.setSeeking(true));
    rerender({ isCurrentVideo: false });
    act(() => result.current.setSeeking(false));
    expect(result.current.inUse).toBe(false);
    expect(useGlobalState.getState().timelineUse).toBeNull();
  });

  it("brings back an auto-hidden UI", () => {
    const { result } = renderTimelineUse();
    act(() => useGlobalState.getState().set("uiIdleMediaItemId", "item-1"));
    act(() => result.current.jumped());
    expect(useGlobalState.getState().uiIdleMediaItemId).toBeNull();
  });
});
