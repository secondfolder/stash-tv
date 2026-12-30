/**
 * The current slide's UI fades out once the user has been idle, with a mouse or a touch screen, and comes back on any interaction. A slide that
 * becomes current starts with its UI shown.
 *
 * @see docs/state-and-config.md § "UI visibility & auto-hide"
 */

import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useUiAutoHide } from "../../../src/app/useUiAutoHide";
import { useUiVisible } from "../../../src/shared/hooks/useUiVisible";
import { useGlobalState } from "../../../src/base/globalState";
import { useTvConfig } from "../../../src/config/tvConfig";
import { resetStores } from "../support/stores";
import { useSceneInfoEditorState } from "../../../src/features/scene-info/SceneInfo/sceneInfoEditorState";

const DELAY_MS = 3000;

function Feed({ paused = false }: { paused?: boolean }) {
  useUiAutoHide();
  const { shown } = useUiVisible();
  return (
    <div data-testid="feed" data-ui-shown={shown}>
      <div className="MediaSlide current-video">
        <video
          data-testid="video"
          ref={(video) => {
            video && Object.defineProperty(video, "paused", { value: paused, configurable: true });
          }}
        />
        <button className="hide-on-ui-hide">A control</button>
        <button className="dim-on-ui-hide">Hide UI</button>
        <div className="vjs-control-bar">
          <div className="vjs-progress-control" data-testid="progress-bar" />
        </div>
      </div>
    </div>
  );
}

/** Whether the current slide's UI is hidden */
const uiIdle = () => {
  const { uiIdleMediaItemId, currentMediaItemId } = useGlobalState.getState();
  return uiIdleMediaItemId !== null && uiIdleMediaItemId === currentMediaItemId;
};

function changeSlide(mediaItemId: string) {
  act(() => useGlobalState.getState().set("currentMediaItemId", mediaItemId));
}

/** jsdom has no PointerEvent, so this is a MouseEvent with what the hook reads of one */
function pointerEvent(type: string, { pointerType = "mouse", pointerId = 1, clientX = 0, clientY = 0 } = {}) {
  const event = new MouseEvent(type, { bubbles: true, clientX, clientY });
  Object.defineProperties(event, {
    pointerType: { value: pointerType },
    pointerId: { value: pointerId },
    isPrimary: { value: pointerId === 1 },
  });
  return event;
}

let pointerX = 0;
/** A pointer event at a new position each time, as the hook ignores pointermoves where the pointer didn't move */
function pointer(type: "pointermove" | "pointerdown", target: Element, pointerType = "mouse") {
  pointerX += 1;
  fireEvent(target, pointerEvent(type, { pointerType, clientX: pointerX }));
}

function finger(type: "pointerdown" | "pointermove" | "pointerup" | "pointercancel", target: Element, pointerId = 1) {
  fireEvent(target, pointerEvent(type, { pointerType: "touch", pointerId }));
}

function touch(target: Element) {
  finger("pointerdown", target);
  finger("pointerup", target);
}

function waitOutDelay() {
  act(() => {
    vi.advanceTimersByTime(DELAY_MS);
  });
}

beforeEach(() => {
  resetStores();
  useTvConfig.getState().set("showGuideOverlay", false);
  useGlobalState.getState().set("currentMediaItemId", "item-1");
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});

afterEach(() => {
  vi.useRealTimers();
  document.body.classList.remove("modal-open");
});

describe("useUiAutoHide", () => {
  it("hides the UI once the mouse has been idle for the delay", () => {
    render(<Feed />);

    pointer("pointermove", screen.getByTestId("video"));
    act(() => {
      vi.advanceTimersByTime(DELAY_MS - 1);
    });
    expect(uiIdle()).toBe(false);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(uiIdle()).toBe(true);
    expect(screen.getByTestId("feed").dataset.uiShown).toBe("false");
  });

  /** @see docs/video-player.md § "Showing markers while seeking" */
  it("doesn't hide the UI while the video's seeked through, but does the delay after", () => {
    render(<Feed />);
    pointer("pointermove", screen.getByTestId("video"));
    const setTimelineUse = (seeking: boolean) =>
      act(() => useGlobalState.getState().set("timelineUse", { mediaItemId: "item-1", seeking }));

    setTimelineUse(true);
    waitOutDelay();
    expect(uiIdle()).toBe(false);

    setTimelineUse(false);
    waitOutDelay();
    expect(uiIdle()).toBe(true);
  });

  it("never hides the UI for someone who's used neither a mouse nor a touch screen", () => {
    render(<Feed />);

    fireEvent.keyDown(window, { key: "a" });
    waitOutDelay();

    expect(uiIdle()).toBe(false);
  });

  describe("on a touch screen", () => {
    it.each(["pointerup", "pointercancel"] as const)(
      "hides the UI the delay after the last finger's gone (%s)",
      (type) => {
        render(<Feed />);
        const video = screen.getByTestId("video");

        finger("pointerdown", video);
        finger("pointerdown", video, 2);
        waitOutDelay();
        finger(type, video);
        waitOutDelay();
        expect(uiIdle()).toBe(false);

        finger(type, video, 2);
        act(() => {
          vi.advanceTimersByTime(DELAY_MS - 1);
        });
        expect(uiIdle()).toBe(false);
        act(() => {
          vi.advanceTimersByTime(1);
        });
        expect(uiIdle()).toBe(true);
      },
    );

    it("isn't held up by a finger whose lifting was missed", () => {
      render(<Feed />);
      finger("pointerdown", screen.getByTestId("video"), 2);

      touch(screen.getByTestId("video"));
      waitOutDelay();

      expect(uiIdle()).toBe(true);
    });

    it("hides the UI after a control's pressed, as a finger doesn't rest on it", () => {
      render(<Feed />);

      touch(screen.getByRole("button", { name: "A control" }));
      waitOutDelay();

      expect(uiIdle()).toBe(true);
    });

    it.each(["SceneInfo active", "folder-contents-popover", "PopoverPanel", "EntityPopover"])(
      "keeps the UI while a panel's open (%s)",
      (className) => {
        render(
          <>
            <Feed />
            <div className={className} />
          </>,
        );

        touch(screen.getByTestId("video"));
        waitOutDelay();

        expect(uiIdle()).toBe(false);
      },
    );

    it("waits a second even when set to hide it immediately, so there's time to press something", () => {
      useTvConfig.getState().set("uiAutoHideDelay", 0);
      render(<Feed />);

      touch(screen.getByTestId("video"));
      act(() => {
        vi.advanceTimersByTime(999);
      });
      expect(uiIdle()).toBe(false);

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(uiIdle()).toBe(true);
    });

    it("keeps a press that wakes the UI from the control it's on, but not from the video or progress bar", () => {
      const pressed = vi.fn();
      render(<Feed />);
      const reached = (target: Element) => {
        pressed.mockClear();
        target.addEventListener("pointerdown", pressed, { once: true });
        touch(target);
        return pressed.mock.calls.length > 0;
      };
      const control = screen.getByRole("button", { name: "A control" });
      touch(control);

      waitOutDelay();
      expect(reached(control)).toBe(false);
      expect(useGlobalState.getState().pressWokeUi).toBe(true);
      expect(reached(control)).toBe(true);
      expect(useGlobalState.getState().pressWokeUi).toBe(false);

      waitOutDelay();
      expect(reached(screen.getByTestId("video"))).toBe(true);
      waitOutDelay();
      expect(reached(screen.getByTestId("progress-bar"))).toBe(true);
    });
  });

  it.each([
    ["moving the mouse", () => pointer("pointermove", screen.getByTestId("video"))],
    ["pressing a key", () => fireEvent.keyDown(window, { key: "a" })],
    ["scrolling", () => fireEvent.wheel(window)],
    ["a touch", () => pointer("pointerdown", screen.getByTestId("video"), "touch")],
  ])("shows the UI again on %s", (_, interact) => {
    render(<Feed />);
    pointer("pointermove", screen.getByTestId("video"));
    waitOutDelay();
    expect(uiIdle()).toBe(true);

    interact();

    expect(uiIdle()).toBe(false);
  });

  it("ignores pointermoves where the mouse didn't move", () => {
    render(<Feed />);
    const video = screen.getByTestId("video");
    fireEvent(video, pointerEvent("pointermove", { clientX: 5, clientY: 5 }));
    waitOutDelay();

    fireEvent(video, pointerEvent("pointermove", { clientX: 5, clientY: 5 }));

    expect(uiIdle()).toBe(true);
  });

  it("keeps the UI while the mouse rests over a control", () => {
    render(<Feed />);

    pointer("pointermove", screen.getByRole("button", { name: "A control" }));
    waitOutDelay();

    expect(uiIdle()).toBe(false);
  });

  it("keeps the UI while the video is paused, then hides it once it plays", () => {
    const { rerender } = render(<Feed paused />);

    pointer("pointermove", screen.getByTestId("video"));
    waitOutDelay();
    expect(uiIdle()).toBe(false);

    rerender(<Feed paused={false} />);
    fireEvent(screen.getByTestId("video"), new Event("play"));
    waitOutDelay();
    expect(uiIdle()).toBe(true);
  });

  it.each([
    ["the settings are open", () => useGlobalState.getState().set("showSettings", true)],
    [
      "the scene info panel is being edited",
      () => useSceneInfoEditorState.getState().set("draft", { layout: [], fieldOptions: {} }),
    ],
    ["a thumbnail panel is open", () => useGlobalState.getState().set("thumbnailPanel", { kind: "feed", columns: 1 })],
    ["the guide is showing", () => useTvConfig.getState().set("showGuideOverlay", true)],
    ["a modal is open", () => document.body.classList.add("modal-open")],
  ])("keeps the UI while %s", (_, block) => {
    render(<Feed />);
    act(block);

    pointer("pointermove", screen.getByTestId("video"));
    waitOutDelay();

    expect(uiIdle()).toBe(false);
  });

  it("defaults to 3 seconds", () => {
    expect(useTvConfig.getState().getDefault("uiAutoHideDelay")).toBe(3);
  });

  it("starts the next slide with its UI shown, leaving the previous one's hidden", () => {
    render(<Feed />);
    pointer("pointermove", screen.getByTestId("video"));
    waitOutDelay();

    changeSlide("item-2");

    expect(uiIdle()).toBe(false);
    expect(useGlobalState.getState().uiIdleMediaItemId).toBe("item-1");
  });

  it("hides the next slide's UI once the mouse has been idle for the delay on it", () => {
    render(<Feed />);
    pointer("pointermove", screen.getByTestId("video"));
    act(() => {
      vi.advanceTimersByTime(DELAY_MS - 1000);
    });

    changeSlide("item-2");
    act(() => {
      vi.advanceTimersByTime(DELAY_MS - 1);
    });
    expect(uiIdle()).toBe(false);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(uiIdle()).toBe(true);
    expect(useGlobalState.getState().uiIdleMediaItemId).toBe("item-2");
  });

  it("doesn't hide the UI when auto-hide is off", () => {
    useTvConfig.getState().set("uiAutoHideDelay", -1);
    render(<Feed />);

    pointer("pointermove", screen.getByTestId("video"));
    waitOutDelay();

    expect(uiIdle()).toBe(false);
  });

  it("hides the UI immediately once the mouse has stopped, not between its moves", () => {
    useTvConfig.getState().set("uiAutoHideDelay", 0);
    render(<Feed />);

    pointer("pointermove", screen.getByTestId("video"));
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(uiIdle()).toBe(false);

    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(uiIdle()).toBe(true);
  });

  it.each([
    [0, "0.1s"],
    [1, "0.3s"],
    [3, "1s"],
    [10, "1s"],
  ])("fades the UI out quicker the sooner it hides: after %ss, over %s", (delay, fade) => {
    useTvConfig.getState().set("uiAutoHideDelay", delay);
    render(<Feed />);

    expect(document.documentElement.style.getPropertyValue("--ui-idle-transition-duration")).toBe(fade);
  });

  it("brings the UI back when auto-hide is turned off while it's hidden", () => {
    render(<Feed />);
    pointer("pointermove", screen.getByTestId("video"));
    waitOutDelay();

    act(() => useTvConfig.getState().set("uiAutoHideDelay", -1));

    expect(uiIdle()).toBe(false);
  });

  it("lets a press that wakes the UI only wake it, not click the control under it", () => {
    const onClick = vi.fn();
    render(<Feed />);
    const button = screen.getByRole("button", { name: "Hide UI" });
    button.addEventListener("click", onClick);
    pointer("pointermove", screen.getByTestId("video"));
    waitOutDelay();

    pointer("pointerdown", button, "touch");
    fireEvent.click(button);

    expect(uiIdle()).toBe(false);
    expect(onClick).not.toHaveBeenCalled();

    // The next press isn't waking the UI, so it clicks as usual
    pointer("pointerdown", button, "touch");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("still lets a press that wakes the UI click the video", () => {
    const onClick = vi.fn();
    render(<Feed />);
    const video = screen.getByTestId("video");
    video.addEventListener("click", onClick);
    pointer("pointermove", video);
    waitOutDelay();

    pointer("pointerdown", video, "touch");
    fireEvent.click(video);

    expect(onClick).toHaveBeenCalledOnce();
  });

  it("stops and shows the UI once unmounted", () => {
    const { unmount } = render(<Feed />);
    pointer("pointermove", screen.getByTestId("video"));
    waitOutDelay();

    unmount();

    expect(uiIdle()).toBe(false);
  });
});
