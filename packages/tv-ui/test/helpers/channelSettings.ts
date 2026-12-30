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

/** The channels listed in the settings, as their names: the saved ones, then the temporary ones */
export function listedChannels() {
  return [...document.querySelectorAll<HTMLElement>(".ChannelList .channel .channel-name")].map(
    (element) => element.textContent,
  );
}

/** The temporary channels listed in the settings, under "Temporary Channels", as their names */
export function listedTemporaryChannels() {
  return [...document.querySelectorAll<HTMLElement>(".ChannelList .temporary-channels .channel .channel-name")].map(
    (element) => element.textContent,
  );
}

export function channelItem(name: string) {
  const item = [...document.querySelectorAll<HTMLElement>(".ChannelList .channel")].find(
    (element) => element.querySelector(".channel-name")?.textContent === name,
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

/** Starts a new scene or marker filter from the "Add channel" dialog's "New scene filter" or "New marker filter", opening it first */
export async function startNewFilter(type: "Scenes" | "Markers") {
  const dialog = await openAddChannelDialog();
  act(() => within(dialog).getByRole("button", { name: type }).click());
  act(() =>
    within(dialog)
      .getByRole("button", { name: type === "Scenes" ? "New scene filter" : "New marker filter" })
      .click(),
  );
}

/**
 * The filter editor's header (the way back, the filter's name, finding a field) or footer (reverting and saving). Query
 * within these rather than the whole page, whose many fields make a query by label or role slow (see
 * docs/testing-unit-integration.md § "Gotchas")
 */
export function filterEditorPart(part: "header" | "footer") {
  const element = document.querySelector<HTMLElement>(
    part === "header" ? ".ChannelFilterEditorHeader" : ".ChannelFilterEditorFooter",
  );
  if (!element) throw new Error(`The filter editor's ${part} isn't shown`);
  return element;
}

/** The filter editor's field for the filter's name */
export function filterNameField(type: "Scene" | "Marker") {
  return within(filterEditorPart("header")).getByLabelText(`${type} filter name:`);
}
