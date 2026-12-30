/**
 * Action buttons, and folders' buttons, say what they are in a tooltip while a mouse or pen rests on them.
 *
 * @see docs/action-buttons.md § "Tooltips"
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LoopActionButton } from "../../../src/components/action-buttons/buttons/LoopActionButton";
import { ActionButtonStack } from "../../../src/components/action-buttons/ActionButtonStack";
import { HOVER_TOOLTIP_DELAY } from "../../../src/hooks/useHoverTooltip";
import { MediaItemStateContextProvider } from "../../../src/store/mediaItemState";
import { useTvConfig } from "../../../src/store/tvConfig";
import { useGlobalState } from "../../../src/store/globalState";
import { sceneMediaItem } from "../support/mediaItems";
import { resetStores } from "../support/stores";

let user: ReturnType<typeof userEvent.setup>;

beforeEach(() => {
  resetStores();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
});

afterEach(() => {
  vi.useRealTimers();
});

/** Waits out the delay before a tooltip shows */
function waitOutDelay() {
  act(() => {
    vi.advanceTimersByTime(HOVER_TOOLTIP_DELAY);
  });
}

/**
 * Waits for the tooltip to fade out and go. Its fade can end during user-event's own advancing of the timers, outside
 * `act`, so React removes it asynchronously.
 */
async function expectTooltipGone() {
  waitOutDelay();
  await waitFor(() => expect(screen.queryByRole("tooltip")).not.toBeInTheDocument());
}

describe("Action button tooltips", () => {
  it("shows a button's title once the mouse has rested on it", async () => {
    render(<LoopActionButton />);

    await user.hover(screen.getByRole("button", { name: "Loop scene" }));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    waitOutDelay();

    expect(screen.getByRole("tooltip")).toHaveTextContent("Loop scene");
  });

  it("hides it when the mouse leaves", async () => {
    render(<LoopActionButton />);
    const button = screen.getByRole("button", { name: "Loop scene" });
    await user.hover(button);
    waitOutDelay();

    await user.hover(document.body);

    await expectTooltipGone();
  });

  it("hides it when the button is pressed", async () => {
    render(<LoopActionButton />);
    const button = screen.getByRole("button", { name: "Loop scene" });
    await user.hover(button);
    waitOutDelay();

    await user.click(button);

    await expectTooltipGone();
  });

  it("shows it for a pen hovering over the button", async () => {
    render(<LoopActionButton />);

    // user-event only has pointers other than the mouse once they press, so it can't hover a pen. The pen enters the
    // whole `.ActionButton`, which the tooltip is for. jsdom has no PointerEvent, so it's a MouseEvent with a pointerType.
    const actionButton = screen.getByRole("button", { name: "Loop scene" }).closest(".ActionButton");
    if (!actionButton) throw new Error("No .ActionButton around the button");
    const penEnter = new MouseEvent("pointerenter");
    Object.defineProperty(penEnter, "pointerType", { value: "pen" });
    fireEvent(actionButton, penEnter);
    waitOutDelay();

    expect(screen.getByRole("tooltip")).toHaveTextContent("Loop scene");
  });

  it("never shows it for touch", async () => {
    render(<LoopActionButton />);

    await user.pointer({ keys: "[TouchA]", target: screen.getByRole("button", { name: "Loop scene" }) });
    waitOutDelay();

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("hides it along with the UI", async () => {
    useGlobalState.getState().set("currentMediaItemId", "item-1");
    render(<LoopActionButton />);
    await user.hover(screen.getByRole("button", { name: "Loop scene" }));
    waitOutDelay();

    act(() => useGlobalState.getState().set("uiIdleMediaItemId", "item-1"));

    await expectTooltipGone();
  });

  it("says a folder's button opens the folder", async () => {
    useTvConfig.getState().set("actionButtonStackConfig", [
      {
        id: "a",
        type: "folder",
        pinned: false,
        contents: [{ id: "a.1", type: "button", buttonType: "loop", pinned: false }],
      },
    ]);
    render(
      <MediaItemStateContextProvider>
        <ActionButtonStack
          mediaItem={sceneMediaItem()}
          sceneInfoOpen={false}
          setSceneInfoOpen={() => {}}
          playerRef={{ current: null }}
          player={null}
        />
      </MediaItemStateContextProvider>,
    );

    await user.hover(screen.getByRole("button", { name: "Open folder" }));
    waitOutDelay();

    expect(screen.getByRole("tooltip")).toHaveTextContent("Open folder");
  });
});
