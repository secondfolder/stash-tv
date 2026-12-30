import React, { useMemo, useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { useDemonstrations } from "../../../src/components/GuideOverlay/useDemonstrations";
import { type Demonstration, pullOutOverview } from "../../../src/components/GuideOverlay/demonstrations";
import type { GuideNote } from "../../../src/components/GuideOverlay/guide-screens";
import { dispatchGamepadAction } from "../../../src/features/input/shortcut-actions/input";
import {
  type HoldListDemo,
  type JumpListDemo,
  type OverviewDemo,
  type TimelineDemo,
  useGestureDemos,
  type VideoDemo,
} from "../../../src/base/gestureDemos";
import { useGlobalState } from "../../../src/base/globalState";

/** When the guide's demonstrations run and stop. @see docs/guide.md § "Demonstrations" */

const page = { width: 390, height: 844 };

function makeDemos() {
  const holdList = {
    open: vi.fn(),
    pointAt: vi.fn(),
    release: vi.fn(),
    isResting: vi.fn(() => false),
    close: vi.fn(),
  } satisfies HoldListDemo;
  const jumpList = { open: vi.fn(() => true), choose: vi.fn(), use: vi.fn(), close: vi.fn() } satisfies JumpListDemo;
  const timeline = {
    hasFrames: true,
    stripHeight: () => 200,
    begin: () => true,
    position: () => 0,
    scrubTo: vi.fn(),
    pull: vi.fn(),
    letGo: vi.fn(),
    show: vi.fn(),
    hide: vi.fn(),
    pick: vi.fn(),
    isOpen: () => false,
    end: vi.fn(),
  } satisfies TimelineDemo;
  const video = { begin: vi.fn(() => true), position: () => 0, end: vi.fn() } satisfies VideoDemo;
  const overview = {
    handle: () => ({ x: 384, y: 100 }),
    firstColumn: () => ({ distance: 200, inwards: -1 as const }),
    pull: vi.fn(),
    letGo: vi.fn(),
    cancel: vi.fn(),
  } satisfies OverviewDemo;
  return { video, holdList, jumpList, timeline, overview };
}

const Guide = ({ demonstration, autoplay = true }: { demonstration: Demonstration; autoplay?: boolean }) => {
  const fingerRef = useRef<HTMLDivElement>(null);
  const notes = useMemo(
    (): GuideNote[] => [{ title: "A gesture", touch: "How to do it", demonstration }],
    [demonstration],
  );
  const { stopped, showAgain } = useDemonstrations({ notes, autoplay, fingerRef, page });
  return (
    <>
      <div className="GuideOverlay">
        <div ref={fingerRef} />
        {stopped && <button onClick={showAgain}>Show gesture again</button>}
      </div>
      <main>The app</main>
    </>
  );
};

describe("useDemonstrations", () => {
  let demos: ReturnType<typeof makeDemos>;
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  /** A demonstration that goes on for a second */
  const demonstration = vi.fn<Demonstration>((stage) => stage.wait(1000));

  beforeEach(() => {
    vi.useFakeTimers();
    demonstration.mockClear();
    demos = makeDemos();
    useGestureDemos.setState(demos);
  });
  afterEach(() => {
    vi.useRealTimers();
    useGestureDemos.setState(useGestureDemos.getInitialState());
    useGlobalState.setState(useGlobalState.getInitialState());
  });

  it("shows it over and over, putting the app back each time", async () => {
    render(<Guide demonstration={demonstration} />);
    await wait(1500);
    expect(demonstration).toHaveBeenCalledTimes(1);
    expect(demos.timeline.end).not.toHaveBeenCalled();
    // The first has ended, and the second started
    await wait(2000);
    expect(demonstration).toHaveBeenCalledTimes(2);
    expect(demos.timeline.end).toHaveBeenCalledTimes(1);
  });

  it("leaves what one opens open once it's done, and doesn't show it again", async () => {
    render(<Guide demonstration={pullOutOverview} />);
    await wait(4000);
    expect(demos.overview.pull).toHaveBeenLastCalledWith(200);
    expect(demos.overview.letGo).toHaveBeenCalledTimes(1);
    demos.overview.pull.mockClear();
    await wait(10_000);
    expect(demos.overview.pull).not.toHaveBeenCalled();
  });

  it.each([
    ["a press", () => screen.getByText("The app").dispatchEvent(new Event("pointerdown", { bubbles: true }))],
    [
      "a key",
      () =>
        screen.getByText("The app").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })),
    ],
    [
      "a shortcut with the focus in the guide",
      () =>
        document
          .querySelector(".GuideOverlay div")!
          .dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", bubbles: true })),
    ],
    ["a gamepad", () => dispatchGamepadAction({ kind: "analog-seek", value: 0.5 })],
  ])("stops at once for %s, until it's asked for again", async (_, use) => {
    render(<Guide demonstration={demonstration} />);
    await wait(1500);
    act(use);
    // Not a moment later, as the app's about to act on it
    expect(demos.timeline.end).toHaveBeenCalledTimes(1);
    expect(demos.holdList.close).toHaveBeenCalledTimes(1);
    expect(demos.jumpList.close).toHaveBeenCalledTimes(1);
    // After what was playing it
    expect(demos.video.end).toHaveBeenCalledTimes(1);
    expect(demos.video.end.mock.invocationCallOrder[0]).toBeGreaterThan(
      demos.jumpList.close.mock.invocationCallOrder[0],
    );
    await wait(10_000);
    expect(demonstration).toHaveBeenCalledTimes(1);

    act(() => screen.getByRole("button", { name: "Show gesture again" }).click());
    await wait(1500);
    expect(demonstration).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("button", { name: "Show gesture again" })).toBeNull();
  });

  it("goes on through presses on the guide itself, and a gamepad letting go", async () => {
    render(<Guide demonstration={demonstration} />);
    await wait(1500);
    act(() => {
      document.querySelector(".GuideOverlay div")!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      document
        .querySelector(".GuideOverlay div")!
        .dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      dispatchGamepadAction({ kind: "analog-seek", value: 0 });
    });
    await wait(3000);
    expect(demonstration).toHaveBeenCalledTimes(2);
  });

  it("puts the app back when it's taken away", async () => {
    const { unmount } = render(<Guide demonstration={demonstration} />);
    await wait(1500);
    unmount();
    expect(demos.timeline.end).toHaveBeenCalledTimes(1);
    await wait(10_000);
    expect(demonstration).toHaveBeenCalledTimes(1);
  });

  it("starts over when another slide's gestures take its place", async () => {
    render(<Guide demonstration={demonstration} />);
    await wait(1500);
    const next = makeDemos();
    useGestureDemos.setState(next);
    await wait(3000);
    expect(demos.timeline.end).toHaveBeenCalledTimes(1);
    expect(demonstration).toHaveBeenCalledTimes(2);
    expect(demonstration.mock.lastCall![1].timeline).toBe(next.timeline);
  });

  it("waits to be asked when the user's already doing it", async () => {
    render(<Guide demonstration={demonstration} autoplay={false} />);
    await wait(5000);
    expect(demonstration).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Show gesture again" })).toBeTruthy();
  });

  it("waits to be asked with a panel of the user's open", async () => {
    useGlobalState.getState().set("tvConfigLoaded", true);
    useGlobalState.getState().set("thumbnailPanel", { kind: "timeline" });
    render(<Guide demonstration={demonstration} />);
    await wait(5000);
    expect(demonstration).not.toHaveBeenCalled();
  });
});
