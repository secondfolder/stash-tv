import { describe, it, expect, beforeEach } from "vitest";
import React from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
// RTL cleanup runs centrally in test/setup.ts
import { buttonDefinition, ZoomActionButton } from "../../../src/features/action-buttons/buttons/ZoomActionButton";
import { MediaItemStateContextProvider } from "../../../src/shared/state/mediaItemState";
import { useTvConfig } from "../../../src/config/tvConfig";
import { getVideoZoomOptions, resolveVideoZoomLevel } from "../../../src/features/playback/video-zoom";
import type { VideoZoomLevel } from "../../../src/config/video-zoom-levels";
import type { VideoZoom } from "../../../src/shared/state/mediaItemState";
import { resetStores } from "../support/stores";
import { useFeedback } from "../../../src/shared/components/FeedbackOverlay";
import { isSidePanelOpen } from "../../helpers/actionButtons";
import { actionButtonRoot, displayedIconState, holdActionButton, sidePanel } from "../../helpers/actionButtons";

/**
 * The zoom button: tapping changes to the next level the video offers, and holding opens a panel with every level
 * listed, the one the video's shown at highlighted, the saved one pinned, and those the video doesn't offer greyed
 * out but still choosable.
 *
 * @see docs/video-player.md § "Zoom"
 */

beforeEach(() => {
  resetStores();
});

/** The zoom a slide works out for a 4K video on a portrait phone, which offers levels 3 to 5, with the saved level */
function zoomFor4kVideo(saved: VideoZoomLevel): VideoZoom {
  const options = getVideoZoomOptions({
    video: { width: 3840, height: 2160 },
    frame: { width: 400, height: 800 },
    devicePixelRatio: 3,
  });
  const level = resolveVideoZoomLevel(options, saved);
  return {
    options,
    level,
    scale: options.find((option) => option.level === level)!.scale,
    frame: { width: 400, height: 800 },
  };
}

function renderButton(saved: VideoZoomLevel) {
  useTvConfig.getState().set("videoZoomLevel", saved);
  render(
    <MediaItemStateContextProvider initialValues={{ videoZoom: zoomFor4kVideo(saved) }}>
      <ZoomActionButton />
    </MediaItemStateContextProvider>,
  );
  return screen.getByRole("button", { name: "Zoom" });
}

async function openPanel(saved: VideoZoomLevel) {
  await holdActionButton(renderButton(saved));
  return within(sidePanel());
}

describe("ZoomActionButton", () => {
  it("changes to the next level the video offers when tapped, saying which", async () => {
    // A 4K video doesn't offer levels 1 and 2, so after the largest it goes back to 3
    const button = renderButton(5);

    await userEvent.click(button);

    expect(useTvConfig.getState().videoZoomLevel).toBe(3);
    expect(useFeedback.getState().contents).toBe("Zoom level 3 - Fits window without cropping");
    expect(isSidePanelOpen()).toBe(false);
  });

  it("opens its panel, without changing level, when held", async () => {
    await openPanel(5);

    expect(isSidePanelOpen()).toBe(true);
    expect(useTvConfig.getState().videoZoomLevel).toBe(5);
  });

  it("lists all five levels with what each does", async () => {
    const panel = await openPanel(5);

    expect(panel.getAllByRole("button").map((button) => button.textContent)).toEqual([
      "Level 1Actual size if smaller than fit",
      "Level 2Between actual size and fit",
      "Level 3Fits window without cropping",
      "Level 4Between fit and cover",
      "Level 5Fully covers window",
    ]);
  });

  it("highlights the level the video's shown at, and pins the saved one, when they differ", async () => {
    // Actual size isn't offered for a 4K video, so it's shown fitted instead
    const panel = await openPanel(1);

    const level1 = panel.getByRole("button", { name: /Level 1/ });
    const level3 = panel.getByRole("button", { name: /Level 3/ });
    expect(level3).toHaveClass("btn-primary");
    expect(level1).not.toHaveClass("btn-primary");
    expect(level1).toHaveAttribute("aria-pressed", "true");
    expect(level3).toHaveAttribute("aria-pressed", "false");
  });

  it("greys out the levels the video doesn't offer", async () => {
    const panel = await openPanel(5);

    const greyedOut = panel.getAllByRole("button").filter((button) => button.classList.contains("unavailable"));
    expect(greyedOut.map((button) => button.textContent?.slice(0, 7))).toEqual(["Level 1", "Level 2"]);
  });

  it("saves the level chosen, even one the video doesn't offer", async () => {
    const panel = await openPanel(5);

    await userEvent.click(panel.getByRole("button", { name: /Level 2/ }));

    expect(useTvConfig.getState().videoZoomLevel).toBe(2);
  });

  it("shows as active while the video isn't covering the window", async () => {
    const root = actionButtonRoot(renderButton(3));
    expect(await displayedIconState(root, buttonDefinition.icon)).toBe("active");
  });

  it("shows as inactive while the video covers the window", async () => {
    const root = actionButtonRoot(renderButton(5));
    expect(await displayedIconState(root, buttonDefinition.icon)).toBe("inactive");
  });
});
