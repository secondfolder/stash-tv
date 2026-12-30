import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import type { VideoJsPlayer } from "video.js";
import { useVideoDemo } from "../../../src/features/playback/useVideoDemo";
import { freshStashConfiguration, WithPlayer, WithStashConfiguration } from "../support/render";
import React from "react";

/** The video while the guide shows a gesture. @see docs/guide.md § "Demonstrations" */

function setup({
  time = 10,
  paused = true,
  trackActivity = true,
  start,
  end,
}: {
  time?: number;
  paused?: boolean;
  trackActivity?: boolean;
  start?: number;
  end?: number;
} = {}) {
  const state = { time, paused };
  const setEnabled = vi.fn();
  const player = {
    isDisposed: () => false,
    duration: () => 100,
    currentTime: (to?: number) => (to === undefined ? state.time : (state.time = to)),
    paused: () => state.paused,
    play: () => {
      state.paused = false;
    },
    pause: () => {
      state.paused = true;
    },
    trackActivity: () => ({ setEnabled }),
  } as unknown as VideoJsPlayer;
  const configuration = { ...freshStashConfiguration, ui: { ...freshStashConfiguration.ui, trackActivity } };
  const { result } = renderHook(() => useVideoDemo({ start, end }), {
    wrapper: ({ children }) => (
      <WithPlayer player={player}>
        <WithStashConfiguration configuration={configuration}>{children}</WithStashConfiguration>
      </WithPlayer>
    ),
  });
  return { state, setEnabled, demo: result.current };
}

describe("useVideoDemo", () => {
  it.each([true, false])("puts the video back as it was (paused: %s)", (paused) => {
    const { state, demo } = setup({ paused });
    demo.begin();
    state.time = 60;
    state.paused = !paused;
    demo.end();
    expect(state).toEqual({ time: 10, paused });
    expect(demo.isRunning()).toBe(false);
  });

  it.each([true, false])(
    "doesn't count as watching it, then goes by the user's setting (%s) again",
    (trackActivity) => {
      const { setEnabled, demo } = setup({ trackActivity });
      demo.begin();
      expect(setEnabled).toHaveBeenLastCalledWith(false);
      demo.end();
      expect(setEnabled).toHaveBeenLastCalledWith(trackActivity);
    },
  );

  it("leaves the video alone if nothing was shown with it", () => {
    const { state, setEnabled, demo } = setup({ paused: false });
    demo.end();
    expect(state).toEqual({ time: 10, paused: false });
    expect(setEnabled).not.toHaveBeenCalled();
  });

  it("goes by the part of the video that's played", () => {
    const { state, demo } = setup({ time: 45, start: 40, end: 50 });
    expect(demo.position()).toBe(0.5);
    demo.stayWithin("end");
    expect(state.time).toBeCloseTo(49.9);
    demo.stayWithin("start");
    expect(state.time).toBe(40);
  });
});
