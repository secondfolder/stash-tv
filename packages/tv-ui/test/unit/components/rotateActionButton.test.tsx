import { describe, it, expect, beforeEach, afterEach } from "vitest";
import React, { useState } from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
// RTL cleanup runs centrally in test/setup.ts
import {
  buttonDefinition,
  RotateActionButton,
} from "../../../src/components/action-buttons/buttons/RotateActionButton";
import { MediaItemStateContextProvider, useProvideMediaItemState } from "../../../src/shared/state/mediaItemState";
import { useTvConfig } from "../../../src/config/tvConfig";
import { isSideways, type Rotation } from "../../../src/base/viewport-rotation";
import { resetStores } from "../support/stores";
import {
  actionButtonRoot,
  closeSidePanelByClickingOutside,
  displayedIconState,
  holdActionButton,
  isSidePanelOpen,
  sidePanel,
} from "../../helpers/actionButtons";

/**
 * The rotate button: tapping turns the screen (or, with its settings, only the video) a quarter turn and back, or
 * another quarter turn each time, its title saying what a tap will do. Holding opens a panel for turning either one
 * either way, which stays open while it's used.
 *
 * @see docs/action-buttons.md § "Rotate Button"
 */

const originalSize = { width: window.innerWidth, height: window.innerHeight };
let screenSize = { width: 400, height: 800 };
let unsubscribe: () => void;

/** Measure the window as useViewportRotate makes it measure: the turned page's size, swapped when it's sideways */
function measureTurnedPage() {
  const { width, height } = screenSize;
  const sideways = isSideways(useTvConfig.getState().viewportRotation);
  Object.assign(
    window,
    sideways ? { innerWidth: height, innerHeight: width } : { innerWidth: width, innerHeight: height },
  );
  window.dispatchEvent(new Event("resize"));
}

/** Use a screen of this size */
function setScreenSize(width: number, height: number) {
  screenSize = { width, height };
  measureTurnedPage();
}

beforeEach(() => {
  resetStores();
  // A portrait phone
  setScreenSize(400, 800);
  unsubscribe = useTvConfig.subscribe(measureTurnedPage);
});

afterEach(() => {
  unsubscribe();
  Object.assign(window, { innerWidth: originalSize.width, innerHeight: originalSize.height });
});

/** The button's title once the window's been measured again after a turn */
async function expectTitle(name: string) {
  await waitFor(() => expect(button()).toHaveAccessibleName(name));
}

let videoRotation: Rotation = 0;

/** A slide's video rotation, as MediaSlide provides it */
function Slide({ children }: { children: React.ReactNode }) {
  const [rotation, set] = useState<Rotation>(0);
  videoRotation = rotation;
  return (
    <MediaItemStateContextProvider>
      <ProvideRotation videoRotation={{ rotation, set }} />
      {children}
    </MediaItemStateContextProvider>
  );
}

function ProvideRotation(values: Parameters<typeof useProvideMediaItemState>[0]) {
  useProvideMediaItemState(values);
  return null;
}

function renderButton(config: Record<string, unknown> = {}) {
  render(
    <Slide>
      <RotateActionButton config={{ id: "1", type: "button", buttonType: "rotate", pinned: false, ...config }} />
    </Slide>,
  );
  return actionButtonRoot(screen.getByRole("button"));
}

const button = () => screen.getByRole("button");

describe("RotateActionButton", () => {
  it("rotates the screen 90° anticlockwise, then back, by default", async () => {
    renderButton();
    expect(button()).toHaveAccessibleName("Rotate to landscape");

    await userEvent.click(button());
    expect(useTvConfig.getState().viewportRotation).toBe(270);
    await expectTitle("Rotate back to portrait");

    await userEvent.click(button());
    expect(useTvConfig.getState().viewportRotation).toBe(0);
  });

  it("names the orientation by the screen's own, not the rotated page's", async () => {
    // Rotated, the window measures the turned page: landscape, on a portrait screen
    act(() => useTvConfig.getState().set("viewportRotation", 90));
    renderButton();

    expect(window.innerWidth).toBe(800);
    expect(button()).toHaveAccessibleName("Rotate back to portrait");
  });

  it("rotates to portrait on a landscape screen", () => {
    setScreenSize(800, 400);
    renderButton();

    expect(button()).toHaveAccessibleName("Rotate to portrait");
  });

  it("rotates clockwise with its direction setting", async () => {
    renderButton({ direction: "clockwise" });

    await userEvent.click(button());

    expect(useTvConfig.getState().viewportRotation).toBe(90);
  });

  it("keeps rotating another 90° each tap with its mode setting", async () => {
    renderButton({ mode: "cycle", direction: "clockwise" });

    await userEvent.click(button());
    await expectTitle("Rotate upside down");
    await userEvent.click(button());
    expect(useTvConfig.getState().viewportRotation).toBe(180);
    await userEvent.click(button());
    await expectTitle("Rotate back to portrait");
    await userEvent.click(button());
    expect(useTvConfig.getState().viewportRotation).toBe(0);
  });

  it("rotates only the video, leaving the screen, with its target setting", async () => {
    renderButton({ target: "video", direction: "clockwise" });
    expect(button()).toHaveAccessibleName("Rotate video clockwise");

    await userEvent.click(button());

    expect(videoRotation).toBe(90);
    expect(useTvConfig.getState().viewportRotation).toBe(0);
    expect(button()).toHaveAccessibleName("Rotate video back");
  });

  it("shows as active while what it rotates is rotated", async () => {
    const root = renderButton();
    expect(await displayedIconState(root, buttonDefinition.icon)).toBe("inactive");

    await userEvent.click(button());

    expect(await displayedIconState(root, buttonDefinition.icon)).toBe("active");
  });

  it("falls back to rotating the screen with invalid settings", async () => {
    renderButton({ target: "everything" });

    await userEvent.click(button());

    expect(useTvConfig.getState().viewportRotation).toBe(270);
  });

  describe("held", () => {
    async function openPanel() {
      renderButton();
      await holdActionButton(button());
      return within(sidePanel());
    }

    it("opens a panel for rotating the screen or the video either way, without rotating anything", async () => {
      const panel = await openPanel();

      expect(panel.getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual([
        "Rotate screen anticlockwise",
        "Rotate screen clockwise",
        "Rotate video anticlockwise",
        "Rotate video clockwise",
      ]);
      expect(useTvConfig.getState().viewportRotation).toBe(0);
    });

    it("rotates the screen and the video from the panel, which stays open", async () => {
      const panel = await openPanel();

      await userEvent.click(panel.getByRole("button", { name: "Rotate screen clockwise" }));
      await userEvent.click(panel.getByRole("button", { name: "Rotate video anticlockwise" }));
      await userEvent.click(panel.getByRole("button", { name: "Rotate video anticlockwise" }));

      expect(useTvConfig.getState().viewportRotation).toBe(90);
      expect(videoRotation).toBe(180);
      expect(isSidePanelOpen()).toBe(true);
    });

    it("closes when pressed outside", async () => {
      await openPanel();

      await closeSidePanelByClickingOutside();

      expect(isSidePanelOpen()).toBe(false);
    });
  });

  it("is called by what it rotates in the settings", () => {
    const Title = buttonDefinition.title;
    const { container } = render(
      <>
        <Title state="inactive" />|
        <Title state="inactive" config={{ target: "video" }} />|
        <Title state="inactive" config={{}} />
      </>,
    );
    expect(container.textContent).toBe("Rotate|Rotate video|Rotate screen");
  });
});
