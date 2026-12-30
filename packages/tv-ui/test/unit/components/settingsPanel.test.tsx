/**
 * The settings panel's sections: the open one's title, expanding a list of those shown to choose another, the open
 * one's settings the only ones rendered, chosen from the list or by `globalState.settingsSection`.
 *
 * @see docs/settings-panel.md
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import React from "react";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SettingsPanel from "../../../src/features/settings/SettingsPanel";
import SideDrawer from "../../../src/features/settings/SideDrawer";
import { useGlobalState } from "../../../src/base/globalState";
import { useTvConfig } from "../../../src/config/tvConfig";
import { useGamepadState } from "../../../src/features/input/gamepadState";
import { listedSections, openSettingsSection, sectionItem, sectionPickerToggle } from "../../helpers/settingsPanel";
import { renderOnSlide } from "../support/render";
import { resetStores } from "../support/stores";
import { useChannelsState } from "../../../src/features/channels/channelsState";

beforeEach(() => {
  resetStores();
});
afterEach(() => {
  act(() => useGamepadState.getState().setConnected(false));
});

async function renderSettings() {
  renderOnSlide(<SettingsPanel />);
  await act(async () => useGlobalState.getState().set("showSettings", true));
}

describe("Settings panel", () => {
  it("opens at Channels, showing only its settings, with its title collapsing the list of sections", async () => {
    await renderSettings();

    expect(sectionPickerToggle()).toHaveTextContent("Channels");
    expect(sectionPickerToggle()).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("Channel on Startup")).toBeInTheDocument();
    expect(screen.queryByText("Auto-hide UI")).not.toBeInTheDocument();
  });

  it("lists every section when its title is pressed", async () => {
    await renderSettings();

    await userEvent.click(sectionPickerToggle());

    expect(sectionPickerToggle()).toHaveAttribute("aria-expanded", "true");
    expect(listedSections()).toEqual(["Channels", "Media Player", "UI", "Keyboard Shortcuts", "Help / Info"]);
    expect(sectionItem("Channels")).toHaveAttribute("aria-current", "true");
  });

  it("shows the section chosen, collapsing the list and remembering it", async () => {
    await renderSettings();

    await openSettingsSection("UI");

    expect(sectionPickerToggle()).toHaveTextContent("UI");
    expect(sectionPickerToggle()).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("region", { name: "UI" })).toHaveTextContent("Auto-hide UI");
    expect(screen.queryByText("Channel on Startup")).not.toBeInTheDocument();
    expect(useGlobalState.getState().settingsSection).toBe("ui");
  });

  it("collapses the list when the open section is chosen again, by Escape, or by pressing the backdrop over the settings", async () => {
    await renderSettings();
    const toggle = sectionPickerToggle();

    await userEvent.click(toggle);
    await userEvent.click(sectionItem("Channels"));
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(toggle);
    await userEvent.keyboard("{Escape}");
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(toggle);
    const backdrop = document.querySelector<HTMLElement>(".title-picker-backdrop");
    if (!backdrop) throw new Error("No backdrop");
    await userEvent.click(backdrop);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  it("opens at the section in globalState", async () => {
    act(() => useGlobalState.getState().set("settingsSection", "help"));
    await renderSettings();

    expect(sectionPickerToggle()).toHaveTextContent("Help / Info");
    expect(screen.getByText("Show Guide")).toBeInTheDocument();
  });

  it("only lists the game controller's section while one's connected, showing Channels in its place once it's gone", async () => {
    await renderSettings();
    expect(listedSections()).not.toContain("Game Controller");

    act(() => useGamepadState.getState().setConnected(true));
    await openSettingsSection("Game Controller");
    expect(sectionPickerToggle()).toHaveTextContent("Game Controller");

    act(() => useGamepadState.getState().setConnected(false));
    await waitFor(() => expect(listedSections()).not.toContain("Game Controller"));
    expect(sectionPickerToggle()).toHaveTextContent("Channels");
  });

  it("only lists the developer options once they're turned on", async () => {
    await renderSettings();
    expect(listedSections()).not.toContain("Developer Options");

    act(() => useTvConfig.getState().set("showDevOptions", true));

    expect(listedSections().at(-1)).toBe("Developer Options");
  });
});

describe("Showing the developer options", () => {
  const tapTitle = async (times: number) => {
    for (let i = 0; i < times; i++) await userEvent.click(screen.getByText("Settings"));
  };

  /** @see docs/settings-panel.md § "Layout" */
  it("takes five taps of the title, including after a channel's editor has been open", async () => {
    await renderSettings();
    act(() => useChannelsState.getState().set("channelFilterEditor", { channelId: "all-scenes", isNew: false }));
    act(() => useChannelsState.getState().set("channelFilterEditor", null));

    await tapTitle(4);
    expect(useTvConfig.getState().showDevOptions).toBe(false);
    await tapTitle(1);

    expect(useTvConfig.getState().showDevOptions).toBe(true);
  });
});

describe("SideDrawer", () => {
  it("closes from its backdrop once it can be closed, though it couldn't when it opened", async () => {
    const { rerender } = renderOnSlide(<SideDrawer closeDisabled />);
    await act(async () => useGlobalState.getState().set("showSettings", true));
    await waitFor(() => expect(screen.getByTestId("SideDrawer").style.transform).toBe("translateX(0%)"));
    rerender(<SideDrawer closeDisabled={false} />);

    await userEvent.click(document.querySelector(".settings-overlay")!);

    await waitFor(() => expect(useGlobalState.getState().showSettings).toBe(false));
  });
});

describe("Drawer that can't be closed", () => {
  /** @see docs/settings-panel.md § "Layout" */
  it("stays open, and counts as open, when something tries to close it", async () => {
    renderOnSlide(<SideDrawer closeDisabled>Settings</SideDrawer>);
    act(() => useGlobalState.getState().set("showSettings", true));

    act(() => useGlobalState.getState().set("showSettings", false));

    await waitFor(() => expect(useGlobalState.getState().showSettings).toBe(true));
    expect(screen.getByTestId("SideDrawer")).toHaveStyle({ transform: "translateX(0%)" });
  });
});
