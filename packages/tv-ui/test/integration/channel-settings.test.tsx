/**
 * Channel settings. The settings panel lists the user's channels: editing one opens its filter in the editor, clicking
 * one switches the feed to it, and "Channel on Startup" picks which one shows on load.
 *
 * Naming channels showing Stash's saved filters. Adding them, editing, switching and deleting them, the
 * temporary channel and the channel on startup are tested in files of their own, so they run in parallel, and what
 * doesn't need Stash's saved filters or the feed is unit tested (test/unit/components/channelSettings.test.tsx).
 *
 * @see docs/channels.md
 */

import { describe, expect, it } from "vitest";
import { waitFor } from "@testing-library/react";
import { bootWithTvConfig } from "./helpers/feed";
import { setupChannelSettingsTest, alphaChannel } from "./helpers/channel-settings";
import { defaultChannel, allMarkersChannel, openChannelSettings } from "../helpers/channelSettings";

setupChannelSettingsTest();

describe("Channel settings", () => {
  it("prefixes the names of saved filter channels with their type", async () => {
    const app = await bootWithTvConfig((config) => {
      config.set("channels", [
        defaultChannel,
        alphaChannel,
        allMarkersChannel,
        {
          id: "beta-markers",
          sources: [{ type: "stash-saved-filter", savedFilterId: "4" }],
        },
      ]);
      config.set("lastViewedChannelId", "all-scenes");
    });
    await openChannelSettings();

    await waitFor(() =>
      expect(
        [...document.querySelectorAll<HTMLElement>(".ChannelList .channel .select-channel")].map(
          (element) => element.textContent,
        ),
      ).toEqual(["All scenes", "Scenes: Alpha Scenes", "All markers", "Markers: Beta Markers"]),
    );

    await app.unmount();
  });
});
