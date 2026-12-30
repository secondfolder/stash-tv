/**
 * Action button settings forms. Buttons with options open a settings form when added from the Settings tab, and again
 * from the button's edit control in the Settings tab's list. Forms where a tag is chosen from Stash's are covered by
 * the integration tests.
 *
 * @see docs/action-buttons.md § "Settings Integration"
 */

import { beforeEach, describe, expect, it } from "vitest";
import React from "react";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SettingsPanel from "../../../src/components/settings/SettingsPanel";
import { useTvConfig } from "../../../src/config/tvConfig";
import {
  addButton,
  editButton,
  openActionButtonSettings,
  settingsModal,
  settingsModalClosed,
  stackButtons,
} from "../../helpers/actionButtonSettings";
import { renderOnSlide } from "../support/render";
import { resetStores } from "../support/stores";

beforeEach(async () => {
  resetStores();
  renderOnSlide(<SettingsPanel />);
  await openActionButtonSettings();
});

describe("Quick tag settings", () => {
  it("won't add a quick tag button without a tag", async () => {
    const buttonCountBefore = (await stackButtons()).length;
    addButton("Add tag to scene/marker");
    const modal = await settingsModal();

    await userEvent.click(within(modal).getByRole("button", { name: "Add" }));

    await waitFor(() => expect(modal).toHaveTextContent("tagId is a required field"));
    expect(document.querySelector(".ActionButtonSettingsModal")).not.toBeNull();
    expect(await stackButtons()).toHaveLength(buttonCountBefore);
  });
});

describe("Rotate settings", () => {
  /** @see docs/action-buttons.md § "Rotate Button" */
  it("sets what it rotates, which way, and whether each tap rotates back", async () => {
    editButton("Rotate screen");
    const modal = await settingsModal();

    await userEvent.click(within(modal).getByRole("button", { name: "Just the video" }));
    await userEvent.click(within(modal).getByRole("button", { name: "Clockwise" }));
    await userEvent.click(within(modal).getByRole("button", { name: "Rotates another 90°" }));
    await userEvent.click(within(modal).getByRole("button", { name: "Save" }));

    await settingsModalClosed();
    expect((await stackButtons()).filter((button) => button.buttonType === "rotate")).toEqual([
      expect.objectContaining({ target: "video", direction: "clockwise", mode: "cycle" }),
    ]);
  });
});

describe("Buttons used by tapping or holding them", () => {
  /** @see docs/action-buttons.md § "Per-Button Behaviour" */
  it("have no settings for the volume and change channel buttons, whose taps and holds do both", () => {
    expect(() => editButton("Volume")).toThrow();
    expect(() => editButton("Change channel")).toThrow();
  });
});

describe("Create marker settings", () => {
  it("adds a create marker button without defaults unless they're switched on", async () => {
    addButton("Add/edit scene marker");
    const modal = await settingsModal();
    expect(within(modal).getByLabelText("Create with defaults")).not.toBeChecked();
    expect(within(modal).queryByLabelText("Primary Tag (required)")).not.toBeInTheDocument();

    await userEvent.click(within(modal).getByRole("button", { name: "Add" }));

    await settingsModalClosed();
    expect((await stackButtons()).filter((button) => button.buttonType === "create-marker")).toEqual([
      expect.objectContaining({ markerDefaults: null }),
    ]);
  });

  it("won't add a create marker button with defaults but no primary tag", async () => {
    const buttonCountBefore = (await stackButtons()).length;
    addButton("Add/edit scene marker");
    const modal = await settingsModal();
    await userEvent.click(within(modal).getByLabelText("Create with defaults"));

    await userEvent.click(within(modal).getByRole("button", { name: "Add" }));

    await waitFor(() => expect(within(modal).getByText(/primaryTagId is a required field/)).toBeInTheDocument());
    expect(await stackButtons()).toHaveLength(buttonCountBefore);
  });

  const plainMarkerButton = {
    id: "marker",
    type: "button" as const,
    buttonType: "create-marker" as const,
    pinned: false,
    iconId: "add-marker",
    markerDefaults: null,
  };
  it.each([
    ["at the top level", [plainMarkerButton]],
    ["in a folder", [{ id: "folder", type: "folder" as const, pinned: false, contents: [plainMarkerButton] }]],
  ])("starts a second create marker button with defaults switched on, with the first %s", async (_, stackConfig) => {
    act(() => useTvConfig.getState().set("actionButtonStackConfig", stackConfig));

    addButton("Add/edit scene marker");
    const modal = await settingsModal();

    expect(within(modal).getByLabelText("Create with defaults")).toBeChecked();
    expect(within(modal).getByLabelText("Primary Tag (required)")).toBeInTheDocument();
  });
});

describe("Button info", () => {
  /** The row in the Settings tab's list of buttons for the button with the given title */
  function listItem(title: string) {
    const item = [...document.querySelectorAll<HTMLElement>(".config-list-item")].find(
      (element) => !element.classList.contains("folder") && element.textContent === title,
    );
    if (!item) throw new Error(`No "${title}" button in the Settings tab's list`);
    return item;
  }

  /** @see docs/action-buttons.md § "Button info" */
  it("explains what isn't obvious about a button when its ⓘ is pressed, until something else is", async () => {
    await userEvent.click(within(listItem("Zoom")).getByRole("button", { name: "About this button" }));

    const popover = await screen.findByRole("tooltip");
    expect(popover).toHaveTextContent(/^Tap to change to the next zoom level this video offers\. Hold to choose/);

    fireEvent.click(document.body);
    await waitFor(() => expect(screen.queryByRole("tooltip")).not.toBeInTheDocument());
  });

  it("explains a button by its settings", async () => {
    act(() =>
      useTvConfig.getState().set("actionButtonStackConfig", [
        {
          id: "rotate",
          type: "button",
          buttonType: "rotate",
          pinned: false,
          target: "video",
          direction: "clockwise",
          mode: "cycle",
        },
      ]),
    );

    await userEvent.click(within(listItem("Rotate video")).getByRole("button", { name: "About this button" }));

    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      /^Tap to rotate just the video 90° clockwise, and again each tap/,
    );
  });

  it("has no ⓘ for buttons that do just what they say", () => {
    expect(
      within(listItem("Show scene info")).queryByRole("button", { name: "About this button" }),
    ).not.toBeInTheDocument();
  });
});

describe("Pinning", () => {
  /** @see docs/action-buttons.md § "Settings Integration" */
  it("keeps every button pinned when the last unpinned one is", async () => {
    act(() =>
      useTvConfig.getState().set("actionButtonStackConfig", [
        { id: "1", type: "button", buttonType: "ui-visibility", pinned: true },
        { id: "2", type: "button", buttonType: "settings", pinned: false },
      ]),
    );

    fireEvent.click(document.querySelector(".config-list-item .pin-button.muted")!);

    expect(useTvConfig.getState().actionButtonStackConfig.map(({ pinned }) => pinned)).toEqual([true, true]);
  });
});
