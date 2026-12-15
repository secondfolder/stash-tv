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

/** The channels listed in the settings, as their names (not a filter the temporary channel shows, listed after them) */
export function listedChannels() {
  return [...document.querySelectorAll<HTMLElement>(".ChannelList .channel:not(.not-a-channel) .channel-name")]
    .map((element) => element.textContent);
}

/**
 * A filter that isn't a channel yet listed below the channels, greyed out, as the temporary channel's showing it: as
 * its title, prefix and all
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

/** Opens the channel settings' "Add channel" dialog, giving it once it's open */
export async function openAddChannelDialog() {
  act(() => screen.getByRole("button", { name: "Add channel" }).click());
  return await waitFor(() => {
    const dialog = document.querySelector<HTMLElement>(".AddChannelDialog");
    if (!dialog) throw new Error("The Add channel dialog isn't open");
    return dialog;
  });
}

/** Starts a new scene or marker filter from the "Add channel" dialog's "New filter", opening it first */
export async function startNewFilter(type: "Scenes" | "Markers") {
  const dialog = await openAddChannelDialog();
  act(() => within(dialog).getByRole("button", { name: type }).click());
  act(() => within(dialog).getByRole("button", { name: "New filter" }).click());
}
