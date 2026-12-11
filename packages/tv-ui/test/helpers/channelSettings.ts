import { act, screen, waitFor, within } from "@testing-library/react";
import type { ChannelConfig } from "../../src/components/channels/channel-config";

/**
 * Using the Settings tab's channel settings, for their unit and integration tests alike.
 *
 * @see docs/channels.md
 */

// The channel new users start with
export const defaultChannel: ChannelConfig = {
  id: "all-scenes",
  sources: [{ type: "all", entityType: "scene" }],
};
export const allMarkersChannel: ChannelConfig = {
  id: "all-markers",
  sources: [{ type: "all", entityType: "marker" }],
};

export async function openChannelSettings() {
  const { useGlobalState } = await import("../../src/store/globalState");
  await act(async () => useGlobalState.getState().set("showSettings", true));
  // The section the panel opens at
  await screen.findByText("Channel on Startup");
}

/**
 * The Settings tab's "Channel on Startup" select. Looked for within its form group: a label query over the whole booted
 * app takes seconds (see docs/testing-unit-integration.md § "Gotchas")
 */
export function startupChannelSelect() {
  const group = screen.getByText("Channel on Startup").closest<HTMLElement>(".form-group");
  if (!group) throw new Error("Channel on Startup isn't in a form group");
  return within(group).getByLabelText("Channel on Startup");
}

/** The channels listed in the settings, as their names (not the filters that aren't channels, listed after them) */
export function listedChannels() {
  return [...document.querySelectorAll<HTMLElement>(".ChannelList .channel:not(.not-a-channel, .new-filter) .channel-name")]
    .map((element) => element.textContent);
}

/**
 * The filters that aren't channels yet, listed greyed out in "Add channel from filter" (or showing, in the temporary
 * channel's place), not its new filters
 */
export function listedFiltersNotChannels() {
  return [...document.querySelectorAll<HTMLElement>(".ChannelList .channel.not-a-channel .channel-title")]
    .map((element) => element.textContent);
}

export function channelItem(name: string) {
  const item = [...document.querySelectorAll<HTMLElement>(".ChannelList .channel")].find(
    (element) => element.querySelector(".channel-name")?.textContent === name
  );
  if (!item) throw new Error(`No "${name}" channel in the settings' list`);
  return item;
}

/** The toggle expanding and collapsing "Add channel from filter" */
export function addFromFilterToggle() {
  return screen.getByRole("button", { name: "Add channel from filter" });
}

/** Clicks "New scene filter" or "New marker filter" in "Add channel from filter", expanding it first if it's collapsed */
export async function startNewFilter(name: "New scene filter" | "New marker filter") {
  const toggle = await waitFor(() => addFromFilterToggle());
  if (toggle.getAttribute("aria-expanded") !== "true") act(() => toggle.click());
  const row = await waitFor(() => screen.getByRole("button", { name }));
  act(() => row.click());
}
