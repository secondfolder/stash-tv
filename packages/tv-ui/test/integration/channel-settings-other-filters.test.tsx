/**
 * The channel settings' "Other filters": a section below the channels, kept expanded or collapsed, listing the filters
 * saved in Stash that aren't channels yet, greyed out. Clicking one shows it in the temporary channel, and its button
 * adds it as a channel.
 *
 * @see docs/channels.md § "Other filters"
 */

import { describe, expect, it, onTestFinished } from "vitest";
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
  openChannelSettings,
} from "../helpers/channelSettings";

const integration = setupChannelSettingsTest();

/** The toggle expanding and collapsing the section */
function otherFiltersToggle() {
  const toggle = document.querySelector<HTMLElement>(".ChannelList .other-filters-toggle");
  if (!toggle) throw new Error("No Other filters toggle");
  return toggle;
}

/** A filter's row in the section (or in the temporary channel's place), found by its name */
function filterRow(name: string) {
  const row = [...document.querySelectorAll<HTMLElement>(".ChannelList .not-a-channel")]
    .find((element) => element.querySelector(".channel-name")?.textContent === name);
  if (!row) throw new Error(`"${name}" isn't listed as a filter that isn't a channel`);
  return row;
}

describe("Other filters", () => {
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

    // "Alpha Scenes" is already a channel. Our own "All scenes" and "All markers" are left out, as Stash has filters
    // with the same names.
    await waitFor(() => expect(listedFiltersNotChannels()).toEqual([
      "Scenes: All Scenes",
      "Markers: All Markers",
      "Markers: Beta Markers",
    ]));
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

  it("isn't shown while every filter is a channel", async () => {
    const savedFilterChannel = (id: string): ChannelConfig =>
      ({ id: `saved-${id}`, sources: [{ type: "stash-saved-filter", savedFilterId: id, randomise: false }] });
    const app = await bootWithTvConfig((config) => {
      config.set("channels", ["1", "2", "3"].map(savedFilterChannel));
      config.set("otherFiltersExpanded", true);
    });
    await openChannelSettings();
    // The one filter that isn't a channel
    await waitFor(() => expect(listedFiltersNotChannels()).toEqual(["Markers: Beta Markers"]));

    click(within(filterRow("Beta Markers")).getByRole("button", { name: "Add as channel" }));

    await waitFor(() => expect(document.querySelector(".ChannelList .other-filters")).toBeNull());
    expect(screen.queryByText("Other filters")).not.toBeInTheDocument();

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
      { id: expect.any(String), sources: [{ type: "stash-saved-filter", savedFilterId: "4", randomise: false }] },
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
    const temporaryChannel = { id: "temporary", sources: [{ type: "stash-saved-filter", savedFilterId: "4", randomise: false }] };
    expect((await tvConfig()).channels).toEqual([alphaChannel, temporaryChannel]);
    await waitFor(() => expect(within(filterRow("Beta Markers")).getByRole("button", { name: /Beta Markers/ }))
      .toHaveAttribute("aria-current", "true"));
    expect(screen.queryByText("Temporary")).not.toBeInTheDocument();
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
      { id: expect.not.stringMatching(/^temporary$/), sources: [{ type: "stash-saved-filter", savedFilterId: "4", randomise: false }] },
    ]);
    expect(within(channelItem("Beta Markers")).getByRole("button", { name: /Beta Markers/ }))
      .toHaveAttribute("aria-current", "true");
    expect((await tvConfig()).lastViewedChannelId).toBe(channels[1].id);

    await app.unmount();
  });
});
