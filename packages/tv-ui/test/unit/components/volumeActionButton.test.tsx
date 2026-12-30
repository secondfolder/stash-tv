import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import React from "react";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
// RTL cleanup runs centrally in test/setup.ts
import {
  VolumeActionButton,
  buttonDefinition,
} from "../../../src/components/action-buttons/buttons/VolumeActionButton";
import { useTvConfig } from "../../../src/config/tvConfig";
import { resetStores } from "../support/stores";
import { actionButtonRoot, displayedIconState, holdActionButton, isSidePanelOpen } from "../../helpers/actionButtons";

/**
 * The volume button: tapping mutes, or unmutes back to the volume it was muted at. Holding opens a volume slider,
 * except on iOS, where a video's volume can't be set from code.
 *
 * @see docs/action-buttons.md § "Per-Button Behaviour"
 */

const iPhoneUserAgent =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

beforeEach(() => {
  resetStores();
});

afterEach(() => {
  vi.restoreAllMocks();
});

function volumeButton() {
  return screen.getByRole("button", { name: "Volume" });
}

describe("VolumeActionButton tapped", () => {
  it("unmutes to full volume when nothing's been muted", async () => {
    useTvConfig.getState().set("volume", 0);
    render(<VolumeActionButton />);

    await userEvent.click(volumeButton());

    expect(useTvConfig.getState().volume).toBe(1);
  });

  it("mutes, then unmutes back to the volume it was at", async () => {
    useTvConfig.getState().set("volume", 0.4);
    render(<VolumeActionButton />);

    await userEvent.click(volumeButton());
    expect(useTvConfig.getState().volume).toBe(0);

    await userEvent.click(volumeButton());
    expect(useTvConfig.getState().volume).toBe(0.4);
  });

  it("shows the muted icon only while muted", async () => {
    useTvConfig.getState().set("volume", 0);
    render(<VolumeActionButton />);
    const displayedState = () => displayedIconState(actionButtonRoot(volumeButton()), buttonDefinition.icon);
    expect(await displayedState()).toBe("inactive");

    await userEvent.click(volumeButton());

    expect(await displayedState()).toBe("active");
  });

  it("opens no volume slider", async () => {
    render(<VolumeActionButton />);

    await userEvent.click(volumeButton());

    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
  });
});

describe("VolumeActionButton held", () => {
  it("opens a slider showing the current volume, without muting", async () => {
    useTvConfig.getState().set("volume", 0.4);
    render(<VolumeActionButton />);

    await holdActionButton(volumeButton());

    expect(await screen.findByRole("slider", { name: "Volume" })).toHaveAttribute("aria-valuenow", "40");
    expect(useTvConfig.getState().volume).toBe(0.4);
  });

  it("sets the volume from the slider", async () => {
    useTvConfig.getState().set("volume", 0.4);
    render(<VolumeActionButton />);
    await holdActionButton(volumeButton());
    const slider = await screen.findByRole("slider", { name: "Volume" });

    act(() => slider.focus());
    await userEvent.keyboard("{End}");

    expect(useTvConfig.getState().volume).toBe(1);
  });

  it("opens nothing on iOS, where volume can't be set, so a hold just mutes or unmutes as a tap does", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(iPhoneUserAgent);
    useTvConfig.getState().set("volume", 0);
    render(<VolumeActionButton />);

    await holdActionButton(volumeButton());

    expect(isSidePanelOpen()).toBe(false);
    expect(useTvConfig.getState().volume).toBe(1);
  });
});
