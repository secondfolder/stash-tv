/**
 * The channel settings' "Add channel": a dialog choosing scenes or markers, then starting a new filter of that type in
 * the editor, or picking one of everything a channel of that type could show. Each can be watched for now, in the
 * temporary channel, or added as a channel, the dialog staying open; those that are channels already are greyed out,
 * and can only be removed as channels.
 *
 * @see docs/channels.md § "Adding a channel"
 */

import { describe, expect, it, onTestFinished } from "vitest";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { screen, waitFor, within } from "@testing-library/react";
import { savedTvConfig } from "./helpers/harness";
import type { ChannelConfig } from "../../src/components/channels/channel-config";
import { bootWithTvConfig, click, feedShows, tvConfig } from "./helpers/feed";
import { setupChannelSettingsTest, ALPHA_SCENE, alphaChannel } from "./helpers/channel-settings";
import {
  channelItem,
  defaultChannel,
  listedChannels,
  listedFiltersNotChannels,
  openAddChannelDialog,
  openChannelSettings,
  startNewFilter,
} from "../helpers/channelSettings";

const integration = setupChannelSettingsTest();

/** The dialog's filters, as their names, "(channel)" after those that are channels already */
function listedFilters(dialog: HTMLElement) {
  return [...dialog.querySelectorAll<HTMLElement>(".existing-filter")].map((row) =>
    row.querySelector(".existing-filter-name")!.textContent + (row.classList.contains("is-channel") ? " (channel)" : ""));
}

/** A filter's row in the dialog, found by its name */
function filterRow(dialog: HTMLElement, name: string) {
  const row = [...dialog.querySelectorAll<HTMLElement>(".existing-filter")]
    .find((element) => element.querySelector(".existing-filter-name")?.textContent === name);
  if (!row) throw new Error(`"${name}" isn't listed in the dialog`);
  return row;
}

/** Whether the "Add channel" dialog is open */
function dialogOpen() {
  return !!document.querySelector(".AddChannelDialog");
}

/** Switches the dialog to markers */
function showMarkers(dialog: HTMLElement) {
  click(within(dialog).getByRole("button", { name: "Markers" }));
}

/** The editor's open, for a new channel of the type (as its name's label says) */
async function editorOpensNew(type: "Scene" | "Marker") {
  const header = await waitFor(() => {
    const found = document.querySelector<HTMLElement>(".ChannelFilterEditorHeader");
    if (!found) throw new Error("The filter editor isn't open");
    return found;
  });
  await waitFor(() => expect(within(header).getByLabelText(`${type} filter name:`)).toBeInTheDocument());
}

describe("Add channel", () => {
  it("lists everything a channel of the type could show, by name, those that are channels already marked", async () => {
    const app = await bootWithTvConfig((config) => {
      config.set("channels", [defaultChannel, alphaChannel]);
      config.set("lastViewedChannelId", "all-scenes");
    });
    await openChannelSettings();

    const dialog = await openAddChannelDialog();

    expect(within(dialog).getByRole("button", { name: "New filter" })).toBeInTheDocument();
    // Scenes first. Our own "All scenes" and "All markers" are left out, as Stash has filters with the same names
    expect(within(dialog).getByRole("button", { name: "Scenes" })).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(listedFilters(dialog)).toEqual(["All Scenes", "Alpha Scenes (channel)"]));

    showMarkers(dialog);
    await waitFor(() => expect(listedFilters(dialog)).toEqual(["All Markers", "Beta Markers"]));

    await app.unmount();
  });

  it("lists our own \"All scenes\" and \"All markers\" while Stash has no filter of the same name", async () => {
    // The fixtures' own "All Scenes" and "All Markers" filters hide ours (see the first test)
    const { savedFilters } = integration.server.store;
    const originalFilters = new Map(savedFilters);
    savedFilters.set("1", { ...savedFilters.get("1")!, name: "Everything" });
    savedFilters.set("3", { ...savedFilters.get("3")!, name: "Every Marker" });
    onTestFinished(() => {
      savedFilters.clear();
      for (const [id, filter] of originalFilters) savedFilters.set(id, filter);
    });
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), ALPHA_SCENE);
    await openChannelSettings();

    const dialog = await openAddChannelDialog();
    await waitFor(() => expect(listedFilters(dialog)).toEqual(["All scenes", "Everything", "Alpha Scenes (channel)"]));
    showMarkers(dialog);
    await waitFor(() => expect(listedFilters(dialog)).toEqual(["All markers", "Beta Markers", "Every Marker"]));

    await app.unmount();
  });

  it("opens a new scene or marker filter in the editor, closing the dialog", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), ALPHA_SCENE);
    await openChannelSettings();

    await startNewFilter("Markers");
    await editorOpensNew("Marker");
    expect(dialogOpen()).toBe(false);
    expect((await tvConfig()).channels).toEqual([
      alphaChannel,
      {
        id: "temporary",
        sources: [expect.objectContaining({
          type: "temporary-filter",
          filter: expect.objectContaining({ mode: GQL.FilterMode.SceneMarkers }),
        })],
      },
    ]);

    click(document.querySelector<HTMLElement>(".ChannelFilterEditorHeader .back-to-channels")!);
    await startNewFilter("Scenes");
    await editorOpensNew("Scene");

    await app.unmount();
  });

  it("adds filters as channels, staying open, without switching the feed to them", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), ALPHA_SCENE);
    await openChannelSettings();
    const dialog = await openAddChannelDialog();
    showMarkers(dialog);
    await waitFor(() => expect(listedFilters(dialog)).toContain("Beta Markers"));

    click(within(filterRow(dialog, "All Markers")).getByRole("button", { name: "Add All Markers as a channel" }));
    // Below those that aren't channels yet
    await waitFor(() => expect(listedFilters(dialog)).toEqual(["Beta Markers", "All Markers (channel)"]));
    click(within(filterRow(dialog, "Beta Markers")).getByRole("button", { name: "Add Beta Markers as a channel" }));

    // Each in its place by name
    await waitFor(() => expect(listedFilters(dialog)).toEqual(["All Markers (channel)", "Beta Markers (channel)"]));
    expect(dialogOpen()).toBe(true);
    expect(listedChannels()).toEqual(["Alpha Scenes", "All Markers", "Beta Markers"]);
    expect((await tvConfig()).channels).toEqual([
      alphaChannel,
      { id: expect.any(String), sources: [{ type: "stash-saved-filter", savedFilterId: "3" }] },
      { id: expect.any(String), sources: [{ type: "stash-saved-filter", savedFilterId: "4" }] },
    ]);
    // Behind the dialog, the page is hidden from screen readers (so from role queries) until it's closed
    click(within(dialog).getByRole("button", { name: "Done" }));
    await waitFor(() => expect(dialogOpen()).toBe(false));
    expect(within(channelItem("Alpha Scenes")).getByRole("button", { name: /Alpha Scenes/ }))
      .toHaveAttribute("aria-current", "true");
    await feedShows(app, ALPHA_SCENE);

    await app.unmount();
  });

  it("removes a channel, leaving its filter in Stash, but never the only one", async () => {
    const betaChannel: ChannelConfig = { id: "beta", sources: [{ type: "stash-saved-filter", savedFilterId: "4" }] };
    const app = await bootWithTvConfig((config) => {
      config.set("channels", [alphaChannel, betaChannel]);
      config.set("lastViewedChannelId", "alpha");
    }, ALPHA_SCENE);
    await openChannelSettings();
    const dialog = await openAddChannelDialog();
    showMarkers(dialog);
    await waitFor(() => expect(listedFilters(dialog)).toContain("Beta Markers (channel)"));
    // A channel already: removing it is all it offers
    expect(within(filterRow(dialog, "Beta Markers")).getAllByRole("button").map((button) => button.getAttribute("aria-label")))
      .toEqual(["Remove Beta Markers as a channel"]);

    click(within(filterRow(dialog, "Beta Markers")).getByRole("button", { name: "Remove Beta Markers as a channel" }));

    await waitFor(() => expect(listedChannels()).toEqual(["Alpha Scenes"]));
    expect(listedFilters(dialog)).toContain("Beta Markers");
    expect(integration.server.store.savedFilters.has("4")).toBe(true);
    await waitFor(() => expect(savedTvConfig(integration).channels).toEqual([alphaChannel]));

    // There must always be a channel to show
    click(within(dialog).getByRole("button", { name: "Scenes" }));
    await waitFor(() => expect(listedFilters(dialog)).toContain("Alpha Scenes (channel)"));
    expect(within(filterRow(dialog, "Alpha Scenes")).getByRole("button", { name: "Remove Alpha Scenes as a channel" }))
      .toBeDisabled();

    await app.unmount();
  });

  it("watches a filter for now in the temporary channel, listed below the channels as the filter, until a channel's chosen", async () => {
    const app = await bootWithTvConfig((config) => {
      config.set("channels", [alphaChannel]);
      config.set("lastViewedChannelId", "alpha");
    }, ALPHA_SCENE);
    await openChannelSettings();
    const dialog = await openAddChannelDialog();
    showMarkers(dialog);
    await waitFor(() => expect(listedFilters(dialog)).toContain("Beta Markers"));

    click(within(filterRow(dialog, "Beta Markers")).getByRole("button", { name: "Watch Beta Markers for now" }));

    // "Peak" is a marker with the beta tag
    await feedShows(app, "Peak");
    expect(dialogOpen()).toBe(false);
    expect((await tvConfig()).channels).toEqual([alphaChannel, { id: "temporary", sources: [{ type: "stash-saved-filter", savedFilterId: "4" }] }]);
    await waitFor(() => expect(listedFiltersNotChannels()).toEqual(["Markers: Beta Markers"]));
    expect(listedChannels()).toEqual(["Alpha Scenes"]);
    expect(screen.queryByText("Unsaved")).not.toBeInTheDocument();
    // Not saved, nor remembered as the channel last viewed
    expect((await tvConfig()).lastViewedChannelId).toBe("alpha");
    await waitFor(() => expect(savedTvConfig(integration).channels).toEqual([alphaChannel]));

    // Marked as showing in the dialog
    const reopened = await openAddChannelDialog();
    showMarkers(reopened);
    await waitFor(() => expect(filterRow(reopened, "Beta Markers")).toHaveAttribute("aria-current", "true"));
    click(within(reopened).getByRole("button", { name: "Done" }));
    await waitFor(() => expect(dialogOpen()).toBe(false));

    // @see docs/channels.md § "Temporary channel"
    click(within(channelItem("Alpha Scenes")).getByRole("button", { name: /Alpha Scenes/ }));
    await feedShows(app, ALPHA_SCENE);
    expect((await tvConfig()).channels).toEqual([alphaChannel]);
    expect(listedFiltersNotChannels()).toEqual([]);

    await app.unmount();
  });

  it("makes the filter showing a channel in the temporary channel's place, still showing", async () => {
    const app = await bootWithTvConfig((config) => config.set("channels", [alphaChannel]), ALPHA_SCENE);
    await openChannelSettings();
    const dialog = await openAddChannelDialog();
    showMarkers(dialog);
    await waitFor(() => expect(listedFilters(dialog)).toContain("Beta Markers"));
    click(within(filterRow(dialog, "Beta Markers")).getByRole("button", { name: "Watch Beta Markers for now" }));
    await feedShows(app, "Peak");

    // Its row below the channels
    const row = await waitFor(() => document.querySelector<HTMLElement>(".ChannelList .not-a-channel")!);
    click(within(row).getByRole("button", { name: "Add as channel" }));

    await waitFor(() => expect(listedChannels()).toEqual(["Alpha Scenes", "Beta Markers"]));
    const channels = (await tvConfig()).channels;
    expect(channels).toEqual([
      alphaChannel,
      { id: expect.not.stringMatching(/^temporary$/), sources: [{ type: "stash-saved-filter", savedFilterId: "4" }] },
    ]);
    expect(within(channelItem("Beta Markers")).getByRole("button", { name: /Beta Markers/ }))
      .toHaveAttribute("aria-current", "true");
    expect((await tvConfig()).lastViewedChannelId).toBe(channels[1].id);

    await app.unmount();
  });
});
