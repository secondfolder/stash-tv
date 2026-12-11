/**
 * The channel settings' "Add channel from filter": a section below the channels, kept expanded or collapsed, listing a
 * new scene and marker filter, then the filters saved in Stash that aren't channels yet, greyed out. A new filter opens
 * in the editor; clicking a saved one shows it in the temporary channel, and its button adds it as a channel.
 *
 * @see docs/channels.md § "Add channel from filter"
 */

import { describe, expect, it, onTestFinished } from "vitest";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { screen, waitFor, within } from "@testing-library/react";
import { savedTvConfig } from "./helpers/harness";
import type { ChannelConfig } from "../../src/components/channels/channel-config";
import { bootWithTvConfig, click, feedShows, tvConfig } from "./helpers/feed";
import { setupChannelSettingsTest, ALPHA_SCENE, alphaChannel } from "./helpers/channel-settings";
import {
  addFromFilterToggle,
  channelItem,
  defaultChannel,
  listedChannels,
  listedFiltersNotChannels,
  openChannelSettings,
  startNewFilter,
} from "../helpers/channelSettings";

const integration = setupChannelSettingsTest();

/** The toggle expanding and collapsing the section */
const otherFiltersToggle = addFromFilterToggle;

/** The new filters listed first in the section */
function listedNewFilters() {
  return [...document.querySelectorAll<HTMLElement>(".ChannelList .new-filter .channel-name")]
    .map((element) => element.textContent);
}

/** Every row in the section, new filters and filters that aren't channels alike, in order */
function listedRows() {
  return [...document.querySelectorAll<HTMLElement>(".ChannelList .filters-not-channels .channel-title")]
    .map((element) => element.textContent);
}

/** The editor's open, for a new channel of the type */
async function editorOpensNew(type: "Scene Filter" | "Marker Filter") {
  const header = await waitFor(() => {
    const found = document.querySelector<HTMLElement>(".ChannelFilterEditorHeader");
    if (!found) throw new Error("The filter editor isn't open");
    return found;
  });
  await waitFor(() => expect(within(header).getByRole("button", { name: type })).toHaveAttribute("aria-pressed", "true"));
}

/** A new filter's row in the section, found by its name */
function newFilterRow(name: string) {
  const row = [...document.querySelectorAll<HTMLElement>(".ChannelList .new-filter")]
    .find((element) => element.querySelector(".channel-name")?.textContent === name);
  if (!row) throw new Error(`"${name}" isn't listed`);
  return row;
}

/** A filter's row in the section (or in the temporary channel's place), found by its name */
function filterRow(name: string) {
  const row = [...document.querySelectorAll<HTMLElement>(".ChannelList .not-a-channel")]
    .find((element) => element.querySelector(".channel-name")?.textContent === name);
  if (!row) throw new Error(`"${name}" isn't listed as a filter that isn't a channel`);
  return row;
}

describe("Add channel from filter", () => {
  it("is collapsed until expanded, then lists the filters that aren't channels, by type then name, and stays expanded", async () => {
    const app = await bootWithTvConfig((config) => {
      config.set("channels", [defaultChannel, alphaChannel]);
      config.set("lastViewedChannelId", "all-scenes");
    });
    await openChannelSettings();
    // Shown once Stash's filters have loaded, as there are some that aren't channels
    await waitFor(() => expect(otherFiltersToggle()).toHaveAttribute("aria-expanded", "false"));
    expect(listedFiltersNotChannels()).toEqual([]);

    click(otherFiltersToggle());

    // Each type's new filter first. "Alpha Scenes" is already a channel. Our own "All scenes" and "All markers" are left out, as
    // Stash has filters with the same names.
    await waitFor(() => expect(listedFiltersNotChannels()).toEqual([
      "Scenes: All Scenes",
      "Markers: All Markers",
      "Markers: Beta Markers",
    ]));
    expect(listedRows()).toEqual([
      "New scene filter",
      "Scenes: All Scenes",
      "New marker filter",
      "Markers: All Markers",
      "Markers: Beta Markers",
    ]);
    expect(otherFiltersToggle()).toHaveAttribute("aria-expanded", "true");
    expect(listedChannels()).toEqual(["All scenes", "Alpha Scenes"]);
    // A setting, so it's kept
    await waitFor(() => expect(savedTvConfig(integration).otherFiltersExpanded).toBe(true));

    click(otherFiltersToggle());
    await waitFor(() => expect(listedFiltersNotChannels()).toEqual([]));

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
    const app = await bootWithTvConfig((config) => {
      config.set("channels", [alphaChannel]);
      config.set("otherFiltersExpanded", true);
    }, ALPHA_SCENE);
    await openChannelSettings();

    await waitFor(() => expect(listedFiltersNotChannels()).toEqual([
      "All scenes",
      "Scenes: Everything",
      "All markers",
      "Markers: Beta Markers",
      "Markers: Every Marker",
    ]));

    await app.unmount();
  });

  it("lists only the new filters while every filter is a channel", async () => {
    const savedFilterChannel = (id: string): ChannelConfig =>
      ({ id: `saved-${id}`, sources: [{ type: "stash-saved-filter", savedFilterId: id }] });
    const app = await bootWithTvConfig((config) => {
      config.set("channels", ["1", "2", "3"].map(savedFilterChannel));
      config.set("otherFiltersExpanded", true);
    });
    await openChannelSettings();
    // The one filter that isn't a channel
    await waitFor(() => expect(listedFiltersNotChannels()).toEqual(["Markers: Beta Markers"]));

    click(within(filterRow("Beta Markers")).getByRole("button", { name: "Add as channel" }));

    await waitFor(() => expect(listedFiltersNotChannels()).toEqual([]));
    expect(listedNewFilters()).toEqual(["New scene filter", "New marker filter"]);

    await app.unmount();
  });

  it("opens a new scene or marker filter in the editor from its row or its +", async () => {
    const app = await bootWithTvConfig((config) => {
      config.set("channels", [alphaChannel]);
    }, ALPHA_SCENE);
    await openChannelSettings();

    // Collapsed, so it's expanded first
    await startNewFilter("New marker filter");
    await editorOpensNew("Marker Filter");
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

    // Back to the channels, to start the other kind with its +
    click(document.querySelector<HTMLElement>(".ChannelFilterEditorHeader .back-to-channels")!);
    click(await waitFor(() => within(newFilterRow("New scene filter")).getByRole("button", { name: "Start new scene filter" })));
    await editorOpensNew("Scene Filter");

    await app.unmount();
  });

  it("adds a filter as a channel without switching the feed to it", async () => {
    const app = await bootWithTvConfig((config) => {
      config.set("channels", [alphaChannel]);
      config.set("otherFiltersExpanded", true);
    }, ALPHA_SCENE);
    await openChannelSettings();
    await waitFor(() => expect(listedFiltersNotChannels()).toContain("Markers: Beta Markers"));

    click(within(filterRow("Beta Markers")).getByRole("button", { name: "Add as channel" }));

    await waitFor(() => expect(listedChannels()).toEqual(["Alpha Scenes", "Beta Markers"]));
    expect(listedFiltersNotChannels()).not.toContain("Markers: Beta Markers");
    expect((await tvConfig()).channels).toEqual([
      alphaChannel,
      { id: expect.any(String), sources: [{ type: "stash-saved-filter", savedFilterId: "4" }] },
    ]);
    expect(within(channelItem("Alpha Scenes")).getByRole("button", { name: /Alpha Scenes/ }))
      .toHaveAttribute("aria-current", "true");
    await feedShows(app, ALPHA_SCENE);

    await app.unmount();
  });

  it("shows a filter clicked in the temporary channel, marked as showing in place of a temporary channel's row", async () => {
    const app = await bootWithTvConfig((config) => {
      config.set("channels", [alphaChannel]);
      config.set("lastViewedChannelId", "alpha");
      config.set("otherFiltersExpanded", true);
    }, ALPHA_SCENE);
    await openChannelSettings();
    await waitFor(() => expect(listedFiltersNotChannels()).toContain("Markers: Beta Markers"));

    click(within(filterRow("Beta Markers")).getByRole("button", { name: /Beta Markers/ }));

    // "Peak" is a marker with the beta tag
    await feedShows(app, "Peak");
    const temporaryChannel = { id: "temporary", sources: [{ type: "stash-saved-filter", savedFilterId: "4" }] };
    expect((await tvConfig()).channels).toEqual([alphaChannel, temporaryChannel]);
    await waitFor(() => expect(within(filterRow("Beta Markers")).getByRole("button", { name: /Beta Markers/ }))
      .toHaveAttribute("aria-current", "true"));
    expect(screen.queryByText("Unsaved")).not.toBeInTheDocument();
    expect(listedChannels()).toEqual(["Alpha Scenes"]);
    // Not saved, nor remembered as the channel last viewed
    expect((await tvConfig()).lastViewedChannelId).toBe("alpha");
    await waitFor(() => expect(savedTvConfig(integration).channels).toEqual([alphaChannel]));

    // Collapsed, it's shown below the channels, so what's showing is still in sight
    click(otherFiltersToggle());
    await waitFor(() => expect(listedFiltersNotChannels()).toEqual(["Markers: Beta Markers"]));
    expect(within(filterRow("Beta Markers")).getByRole("button", { name: /Beta Markers/ }))
      .toHaveAttribute("aria-current", "true");

    await app.unmount();
  });

  // @see docs/channels.md § "Temporary channel"
  it("removes the temporary channel showing a filter once a channel is chosen", async () => {
    const app = await bootWithTvConfig((config) => {
      config.set("channels", [alphaChannel]);
      config.set("lastViewedChannelId", "alpha");
      config.set("otherFiltersExpanded", true);
    }, ALPHA_SCENE);
    await openChannelSettings();
    await waitFor(() => expect(listedFiltersNotChannels()).toContain("Markers: Beta Markers"));
    click(within(filterRow("Beta Markers")).getByRole("button", { name: /Beta Markers/ }));
    await feedShows(app, "Peak");

    click(within(channelItem("Alpha Scenes")).getByRole("button", { name: /Alpha Scenes/ }));

    await feedShows(app, ALPHA_SCENE);
    expect((await tvConfig()).channels).toEqual([alphaChannel]);
    // Still there to choose again, no longer marked as showing
    expect(within(filterRow("Beta Markers")).getByRole("button", { name: /Beta Markers/ }))
      .not.toHaveAttribute("aria-current");
    // Collapsed, it isn't shown in the temporary channel's place either
    click(otherFiltersToggle());
    await waitFor(() => expect(listedFiltersNotChannels()).toEqual([]));

    await app.unmount();
  });

  it("makes the filter showing a channel in the temporary channel's place, still showing", async () => {
    const app = await bootWithTvConfig((config) => {
      config.set("channels", [alphaChannel]);
      config.set("otherFiltersExpanded", true);
    }, ALPHA_SCENE);
    await openChannelSettings();
    await waitFor(() => expect(listedFiltersNotChannels()).toContain("Markers: Beta Markers"));
    click(within(filterRow("Beta Markers")).getByRole("button", { name: /Beta Markers/ }));
    await feedShows(app, "Peak");

    click(within(filterRow("Beta Markers")).getByRole("button", { name: "Add as channel" }));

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
