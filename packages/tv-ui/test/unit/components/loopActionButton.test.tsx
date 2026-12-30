import { describe, it, expect, beforeEach, vi } from "vitest";
import React from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
// RTL cleanup runs centrally in test/setup.ts
import { LoopActionButton } from "../../../src/components/action-buttons/buttons/LoopActionButton";
import { MediaItemStateContextProvider } from "../../../src/shared/state/mediaItemState";
import { useTvConfig } from "../../../src/config/tvConfig";
import type { CustomLoop } from "../../../src/shared/state/mediaItemState";
import { resetStores } from "../support/stores";
import { holdActionButton, isSidePanelOpen, sidePanel } from "../../helpers/actionButtons";

/**
 * The loop button on a slide: tapping stops whatever's looping, and holding opens a panel for looping part of the video.
 * (Its plain on/off setting is covered with the other toggles, and the looping itself by the E2E tests.)
 *
 * @see docs/video-player.md § "Looping part of a video"
 */

beforeEach(() => {
  resetStores();
});

function renderButton(state: Partial<CustomLoop> = {}) {
  const customLoop: CustomLoop = {
    range: null,
    type: null,
    markerId: null,
    getMarkersHere: () => [],
    loopMarker: vi.fn(),
    loopManually: vi.fn(),
    setManualRange: vi.fn(),
    clear: vi.fn(),
    ...state,
  };
  render(
    <MediaItemStateContextProvider initialValues={{ customLoop }}>
      <LoopActionButton />
    </MediaItemStateContextProvider>,
  );
  return customLoop;
}

describe("LoopActionButton", () => {
  it("stops both a loop of part of the video and looping it all when tapped", async () => {
    useTvConfig.getState().set("looping", true);
    const { clear } = renderButton({ type: "manual", range: { start: 1, end: 5 } });

    await userEvent.click(screen.getByRole("button", { name: "Stop manual loop" }));

    expect(clear).toHaveBeenCalled();
    expect(useTvConfig.getState().looping).toBe(false);
  });

  it("opens its panel, without changing whether it's looping, when held", async () => {
    renderButton();

    await holdActionButton(screen.getByRole("button", { name: "Loop scene" }));

    expect(isSidePanelOpen()).toBe(true);
    expect(useTvConfig.getState().looping).toBe(false);
  });

  it("offers just a manual loop when no markers are playing", async () => {
    const { loopManually } = renderButton();
    await holdActionButton(screen.getByRole("button", { name: "Loop scene" }));
    const panel = within(sidePanel());

    expect(sidePanel()).toHaveTextContent(/^\s*Manual loop\s*$/);
    await userEvent.click(panel.getByRole("button", { name: "Manual loop" }));

    expect(loopManually).toHaveBeenCalled();
  });

  it("stops the loop when the one that's looping is chosen again", async () => {
    const { clear, loopManually } = renderButton({ type: "manual", range: { start: 1, end: 5 } });
    await holdActionButton(screen.getByRole("button", { name: "Stop manual loop" }));

    await userEvent.click(within(sidePanel()).getByRole("button", { name: "Manual loop", pressed: true }));

    expect(clear).toHaveBeenCalled();
    expect(loopManually).not.toHaveBeenCalled();
  });
});
